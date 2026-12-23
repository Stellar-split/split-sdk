/**
 * AccountHierarchyManager — parent/child account hierarchies with
 * permission inheritance.
 *
 * A hierarchy is a forest of Stellar account addresses. Each node may have at
 * most one parent, and permissions granted to a node are inherited by all of
 * its descendants unless explicitly revoked on the descendant.
 *
 * Issue #1499
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type HierarchyPermission = string;

export interface HierarchyNode {
  /** The Stellar account G… address. */
  accountId: string;
  /** Parent account id, or null for a root account. */
  parentId: string | null;
  /** Permissions granted directly on this node. */
  permissions: HierarchyPermission[];
  /** Permissions explicitly revoked on this node (override inheritance). */
  revokedPermissions: HierarchyPermission[];
}

export interface HierarchyEvent {
  accountId: string;
  event: "hierarchy:created" | "hierarchy:parent-set" | "hierarchy:removed" | "permission:granted" | "permission:revoked";
  parentId?: string | null;
  permission?: HierarchyPermission;
}

export class HierarchyCycleError extends Error {
  constructor(accountId: string, parentId: string) {
    super(`Cannot set parent of ${accountId} to ${parentId}: would create a cycle`);
    this.name = "HierarchyCycleError";
  }
}

export class HierarchyNotFoundError extends Error {
  constructor(accountId: string) {
    super(`Account ${accountId} is not part of any hierarchy`);
    this.name = "HierarchyNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// AccountHierarchyManager
// ---------------------------------------------------------------------------

export class AccountHierarchyManager {
  private readonly nodes = new Map<string, HierarchyNode>();
  private readonly listeners: Array<(event: HierarchyEvent) => void> = [];

  /** Subscribe to hierarchy mutation events. Returns an unsubscribe function. */
  onHierarchyEvent(listener: (event: HierarchyEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    };
  }

  private emit(event: HierarchyEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  /** Create a root node for an account if it does not already exist. */
  createHierarchy(accountId: string): HierarchyNode {
    const existing = this.nodes.get(accountId);
    if (existing) return existing;
    const node: HierarchyNode = {
      accountId,
      parentId: null,
      permissions: [],
      revokedPermissions: [],
    };
    this.nodes.set(accountId, node);
    this.emit({ accountId, event: "hierarchy:created", parentId: null });
    return node;
  }

  /** Whether the account is known to the hierarchy manager. */
  has(accountId: string): boolean {
    return this.nodes.has(accountId);
  }

  /** Return the node for an account, throwing when unknown. */
  getNode(accountId: string): HierarchyNode {
    const node = this.nodes.get(accountId);
    if (!node) throw new HierarchyNotFoundError(accountId);
    return node;
  }

  /**
   * Attach `childId` under `parentId`, creating either node when missing.
   * Rejects cycles (including self-parenting).
   */
  setParent(childId: string, parentId: string): HierarchyNode {
    if (childId === parentId) throw new HierarchyCycleError(childId, parentId);
    this.createHierarchy(parentId);
    const child = this.createHierarchy(childId);
    if (this.isDescendant(parentId, childId)) {
      throw new HierarchyCycleError(childId, parentId);
    }
    child.parentId = parentId;
    this.emit({ accountId: childId, event: "hierarchy:parent-set", parentId });
    return child;
  }

  /** Detach a node from its parent, making it a root. */
  clearParent(accountId: string): HierarchyNode {
    const node = this.getNode(accountId);
    node.parentId = null;
    this.emit({ accountId, event: "hierarchy:parent-set", parentId: null });
    return node;
  }

  /** Remove a node and re-parent its children to the removed node's parent. */
  remove(accountId: string): void {
    const node = this.getNode(accountId);
    for (const other of this.nodes.values()) {
      if (other.parentId === accountId) other.parentId = node.parentId;
    }
    this.nodes.delete(accountId);
    this.emit({ accountId, event: "hierarchy:removed", parentId: node.parentId });
  }

  /** Direct children of an account. */
  getChildren(accountId: string): string[] {
    const children: string[] = [];
    for (const node of this.nodes.values()) {
      if (node.parentId === accountId) children.push(node.accountId);
    }
    return children;
  }

  /** Ancestor chain from the immediate parent up to the root. */
  getAncestors(accountId: string): string[] {
    const ancestors: string[] = [];
    let current = this.nodes.get(accountId);
    const seen = new Set<string>([accountId]);
    while (current?.parentId) {
      if (seen.has(current.parentId)) break;
      seen.add(current.parentId);
      ancestors.push(current.parentId);
      current = this.nodes.get(current.parentId);
    }
    return ancestors;
  }

  /** All descendants of an account, breadth-first. */
  getDescendants(accountId: string): string[] {
    const descendants: string[] = [];
    const queue = this.getChildren(accountId);
    const seen = new Set<string>([accountId]);
    while (queue.length > 0) {
      const next = queue.shift() as string;
      if (seen.has(next)) continue;
      seen.add(next);
      descendants.push(next);
      queue.push(...this.getChildren(next));
    }
    return descendants;
  }

  /** Depth of a node: 0 for roots, 1 for direct children, etc. */
  getDepth(accountId: string): number {
    return this.getAncestors(accountId).length;
  }

  /** Whether `candidateId` is a descendant of `accountId`. */
  isDescendant(candidateId: string, accountId: string): boolean {
    return this.getAncestors(candidateId).includes(accountId);
  }

  /** Grant a permission directly on a node. */
  grantPermission(accountId: string, permission: HierarchyPermission): HierarchyNode {
    const node = this.createHierarchy(accountId);
    if (!node.permissions.includes(permission)) node.permissions.push(permission);
    node.revokedPermissions = node.revokedPermissions.filter((p) => p !== permission);
    this.emit({ accountId, event: "permission:granted", permission });
    return node;
  }

  /** Revoke a permission on a node, overriding any inherited grant. */
  revokePermission(accountId: string, permission: HierarchyPermission): HierarchyNode {
    const node = this.createHierarchy(accountId);
    node.permissions = node.permissions.filter((p) => p !== permission);
    if (!node.revokedPermissions.includes(permission)) node.revokedPermissions.push(permission);
    this.emit({ accountId, event: "permission:revoked", permission });
    return node;
  }

  /**
   * Effective permissions for an account: its own grants plus every grant
   * inherited from ancestors, minus anything explicitly revoked on the node
   * itself or on any ancestor between the grant and the node.
   */
  getEffectivePermissions(accountId: string): HierarchyPermission[] {
    const node = this.nodes.get(accountId);
    if (!node) return [];
    const effective = new Set<HierarchyPermission>(node.permissions);
    const revoked = new Set<HierarchyPermission>(node.revokedPermissions);
    for (const ancestorId of this.getAncestors(accountId)) {
      const ancestor = this.nodes.get(ancestorId);
      if (!ancestor) continue;
      for (const permission of ancestor.permissions) {
        if (!revoked.has(permission)) effective.add(permission);
      }
      for (const permission of ancestor.revokedPermissions) revoked.add(permission);
    }
    for (const permission of revoked) effective.delete(permission);
    return [...effective];
  }

  /** Whether an account effectively holds a permission (own or inherited). */
  hasPermission(accountId: string, permission: HierarchyPermission): boolean {
    return this.getEffectivePermissions(accountId).includes(permission);
  }
}
