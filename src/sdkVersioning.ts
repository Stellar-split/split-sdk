export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: readonly (string | number)[];
  build: readonly string[];
}

export type SdkCompatibilityLevel =
  | 'exact'
  | 'patch'
  | 'minor'
  | 'major_breaking'
  | 'prerelease_mismatch'
  | 'sunset_removed';

export interface SdkVersionRelease {
  version: string;
  releasedAt?: number;
  minProtocolVersion?: string;
  breakingChanges?: readonly string[];
  notes?: string;
}

export interface SdkDeprecationNotice {
  targetType: 'version' | 'feature';
  target: string;
  deprecatedIn: string;
  removeIn?: string;
  sunsetAt?: number;
  replacement?: string;
  reason: string;
}

export interface SdkDeprecationEvent {
  notice: SdkDeprecationNotice;
  activeVersion: string;
  timestamp: number;
}

export type SdkDeprecationListener = (event: SdkDeprecationEvent) => void;

export interface SdkCompatibilityReport {
  clientVersion: string;
  targetVersion: string;
  compatible: boolean;
  level: SdkCompatibilityLevel;
  deprecated: boolean;
  deprecationNotice?: SdkDeprecationNotice;
  breakingChanges: string[];
  recommendedVersion: string;
  reasons: string[];
}

export interface SdkMigrationStep<TState = Record<string, unknown>> {
  from: string;
  to: string;
  description?: string;
  up: (state: TState) => TState | Promise<TState>;
  down?: (state: TState) => TState | Promise<TState>;
}

export interface SdkMigrationResult<TState = Record<string, unknown>> {
  fromVersion: string;
  toVersion: string;
  direction: 'up' | 'down' | 'noop';
  appliedSteps: Array<{ from: string; to: string; description?: string }>;
  state: TState;
  dryRun: boolean;
}

export interface SdkVersionManagerOptions {
  currentVersion?: string;
  deduplicateWarnings?: boolean;
  onDeprecation?: SdkDeprecationListener;
  now?: () => number;
}

export class SdkVersionSunsetError extends Error {
  public readonly notice: SdkDeprecationNotice;

  constructor(notice: SdkDeprecationNotice, message: string) {
    super(message);
    this.name = 'SdkVersionSunsetError';
    this.notice = notice;
  }
}

export class SdkVersionMigrationError extends Error {
  public readonly failedStep?: { from: string; to: string };
  public readonly rolledBack: boolean;

  constructor(message: string, failedStep?: { from: string; to: string }, rolledBack = false) {
    super(message);
    this.name = 'SdkVersionMigrationError';
    this.failedStep = failedStep;
    this.rolledBack = rolledBack;
  }
}

const SEMVER_REGEX =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function parseSemVer(input: string | SemVer): SemVer {
  if (typeof input !== 'string') {
    return {
      major: input.major,
      minor: input.minor,
      patch: input.patch,
      prerelease: [...input.prerelease],
      build: [...input.build],
    };
  }
  const match = SEMVER_REGEX.exec(input.trim());
  if (!match) {
    throw new Error(`Invalid semantic version: '${input}'`);
  }
  const [, maj, min, pat, pre, bld] = match;
  const prerelease = pre
    ? pre.split('.').map((part) => (/^(0|[1-9]\d*)$/.test(part) ? Number(part) : part))
    : [];
  const build = bld ? bld.split('.') : [];
  return {
    major: Number(maj),
    minor: Number(min),
    patch: Number(pat),
    prerelease,
    build,
  };
}

export function formatSemVer(input: string | SemVer, includeBuild = true): string {
  const v = parseSemVer(input);
  const base = `${v.major}.${v.minor}.${v.patch}`;
  const pre = v.prerelease.length > 0 ? `-${v.prerelease.join('.')}` : '';
  const bld = includeBuild && v.build.length > 0 ? `+${v.build.join('.')}` : '';
  return `${base}${pre}${bld}`;
}

export function compareSemVer(a: string | SemVer, b: string | SemVer): number {
  const va = parseSemVer(a);
  const vb = parseSemVer(b);
  if (va.major !== vb.major) return va.major > vb.major ? 1 : -1;
  if (va.minor !== vb.minor) return va.minor > vb.minor ? 1 : -1;
  if (va.patch !== vb.patch) return va.patch > vb.patch ? 1 : -1;

  if (va.prerelease.length === 0 && vb.prerelease.length === 0) return 0;
  if (va.prerelease.length === 0) return 1;
  if (vb.prerelease.length === 0) return -1;

  const len = Math.max(va.prerelease.length, vb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const pa = va.prerelease[i];
    const pb = vb.prerelease[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    if (pa === pb) continue;
    if (typeof pa === 'number' && typeof pb === 'number') return pa > pb ? 1 : -1;
    if (typeof pa === 'number') return -1;
    if (typeof pb === 'number') return 1;
    return pa > pb ? 1 : -1;
  }
  return 0;
}

function matchSingleComparator(version: SemVer, expr: string): boolean {
  const token = expr.trim();
  if (!token || token === '*' || token === 'x' || token === 'X') return true;

  if (/^v?\d+\.(x|X|\*)(?:\.(x|X|\*))?$/.test(token)) {
    const maj = Number(token.replace(/^v/, '').split('.')[0]);
    return version.major === maj && version.prerelease.length === 0;
  }
  if (/^v?\d+\.\d+\.(x|X|\*)$/.test(token)) {
    const parts = token.replace(/^v/, '').split('.');
    return version.major === Number(parts[0]) && version.minor === Number(parts[1]) && version.prerelease.length === 0;
  }
  if (token.startsWith('^')) {
    const base = parseSemVer(token.slice(1));
    if (compareSemVer(version, base) < 0) return false;
    if (base.major > 0) return version.major === base.major;
    if (base.minor > 0) return version.major === 0 && version.minor === base.minor;
    return version.major === 0 && version.minor === 0 && version.patch === base.patch;
  }
  if (token.startsWith('~')) {
    const base = parseSemVer(token.slice(1));
    return compareSemVer(version, base) >= 0 && version.major === base.major && version.minor === base.minor;
  }
  const opMatch = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(token);
  if (!opMatch || !opMatch[2]) return false;
  const op = opMatch[1] ?? '=';
  const target = parseSemVer(opMatch[2]);
  const cmp = compareSemVer(version, target);
  if (op === '>=') return cmp >= 0;
  if (op === '<=') return cmp <= 0;
  if (op === '>') return cmp > 0;
  if (op === '<') return cmp < 0;
  return cmp === 0;
}

export function satisfiesRange(version: string | SemVer, range: string): boolean {
  const parsed = parseSemVer(version);
  const branches = range.split('||').map((s) => s.trim()).filter(Boolean);
  if (branches.length === 0) return true;
  return branches.some((branch) => {
    const expanded = branch.replace(/(\S+)\s+-\s+(\S+)/g, '>=$1 <=$2');
    const tokens = expanded.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => matchSingleComparator(parsed, tok));
  });
}

export class SdkVersionManager {
  private currentVersion: string;
  private readonly deduplicateWarnings: boolean;
  private readonly now: () => number;
  private readonly releases = new Map<string, SdkVersionRelease>();
  private readonly migrations: Array<SdkMigrationStep<unknown>> = [];
  private readonly versionDeprecations = new Map<string, SdkDeprecationNotice>();
  private readonly featureDeprecations = new Map<string, SdkDeprecationNotice>();
  private readonly listeners = new Set<SdkDeprecationListener>();
  private readonly emittedWarningKeys = new Set<string>();

  constructor(options: SdkVersionManagerOptions = {}) {
    this.currentVersion = formatSemVer(options.currentVersion ?? '0.1.0');
    this.deduplicateWarnings = options.deduplicateWarnings ?? true;
    this.now = options.now ?? Date.now;
    this.releases.set(this.currentVersion, { version: this.currentVersion });
    if (options.onDeprecation) {
      this.listeners.add(options.onDeprecation);
    }
  }

  public getCurrentVersion(): string {
    return this.currentVersion;
  }

  public setCurrentVersion(version: string): void {
    const normalized = formatSemVer(version);
    if (!this.releases.has(normalized)) {
      this.releases.set(normalized, { version: normalized });
    }
    this.currentVersion = normalized;
  }

  public registerVersion(release: SdkVersionRelease): SdkVersionRelease {
    const normalized = formatSemVer(release.version);
    if (release.minProtocolVersion !== undefined) {
      parseSemVer(release.minProtocolVersion);
    }
    const stored: SdkVersionRelease = {
      ...release,
      version: normalized,
      breakingChanges: release.breakingChanges ? [...release.breakingChanges] : undefined,
    };
    this.releases.set(normalized, stored);
    return { ...stored };
  }

  public getVersionRecord(version: string): SdkVersionRelease | undefined {
    const rec = this.releases.get(formatSemVer(version));
    return rec ? { ...rec } : undefined;
  }

  public getVersionHistory(): SdkVersionRelease[] {
    return Array.from(this.releases.values())
      .sort((a, b) => compareSemVer(a.version, b.version))
      .map((r) => ({ ...r }));
  }

  public getLatestVersion(includePrerelease = false): string {
    const candidates = this.getVersionHistory().filter(
      (r) => includePrerelease || parseSemVer(r.version).prerelease.length === 0,
    );
    const latest = candidates[candidates.length - 1];
    return latest ? latest.version : this.currentVersion;
  }

  public subscribeDeprecations(listener: SdkDeprecationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public deprecateVersion(params: {
    version: string;
    deprecatedIn: string;
    removeIn?: string;
    sunsetAt?: number;
    replacement?: string;
    reason: string;
  }): SdkDeprecationNotice {
    const normalized = formatSemVer(params.version);
    const notice: SdkDeprecationNotice = {
      targetType: 'version',
      target: normalized,
      deprecatedIn: formatSemVer(params.deprecatedIn),
      removeIn: params.removeIn ? formatSemVer(params.removeIn) : undefined,
      sunsetAt: params.sunsetAt,
      replacement: params.replacement ? formatSemVer(params.replacement) : undefined,
      reason: params.reason,
    };
    this.versionDeprecations.set(normalized, notice);
    return { ...notice };
  }

  public deprecateFeature(params: {
    feature: string;
    deprecatedIn: string;
    removeIn?: string;
    sunsetAt?: number;
    replacement?: string;
    reason: string;
  }): SdkDeprecationNotice {
    if (!params.feature.trim()) {
      throw new Error('Feature name must not be empty');
    }
    const notice: SdkDeprecationNotice = {
      targetType: 'feature',
      target: params.feature.trim(),
      deprecatedIn: formatSemVer(params.deprecatedIn),
      removeIn: params.removeIn ? formatSemVer(params.removeIn) : undefined,
      sunsetAt: params.sunsetAt,
      replacement: params.replacement,
      reason: params.reason,
    };
    this.featureDeprecations.set(notice.target, notice);
    return { ...notice };
  }

  public isVersionDeprecated(version: string): boolean {
    const notice = this.versionDeprecations.get(formatSemVer(version));
    if (!notice) return false;
    return compareSemVer(this.currentVersion, notice.deprecatedIn) >= 0;
  }

  public assertVersionSupported(version: string): void {
    const normalized = formatSemVer(version);
    const notice = this.versionDeprecations.get(normalized);
    if (!notice) return;
    if (this.isNoticeSunset(notice)) {
      throw new SdkVersionSunsetError(
        notice,
        `SDK version '${normalized}' has reached sunset (${notice.reason})`,
      );
    }
    if (compareSemVer(this.currentVersion, notice.deprecatedIn) >= 0) {
      this.emitDeprecation(notice);
    }
  }

  public recordFeatureUsage(feature: string): void {
    const notice = this.featureDeprecations.get(feature.trim());
    if (!notice) return;
    if (this.isNoticeSunset(notice)) {
      throw new SdkVersionSunsetError(
        notice,
        `SDK feature '${notice.target}' has been removed (${notice.reason})`,
      );
    }
    if (compareSemVer(this.currentVersion, notice.deprecatedIn) >= 0) {
      this.emitDeprecation(notice);
    }
  }

  public checkCompatibility(
    clientVersion: string,
    targetVersion = this.currentVersion,
  ): SdkCompatibilityReport {
    const clientNorm = formatSemVer(clientVersion);
    const targetNorm = formatSemVer(targetVersion);
    const clientParsed = parseSemVer(clientNorm);
    const targetParsed = parseSemVer(targetNorm);
    const notice = this.versionDeprecations.get(clientNorm);
    const deprecated = this.isVersionDeprecated(clientNorm);
    const breakingChanges = this.collectBreakingChanges(clientNorm, targetNorm);
    const reasons: string[] = [];

    if (notice && this.isNoticeSunset(notice)) {
      reasons.push(`Version ${clientNorm} is past sunset: ${notice.reason}`);
      return {
        clientVersion: clientNorm,
        targetVersion: targetNorm,
        compatible: false,
        level: 'sunset_removed',
        deprecated: true,
        deprecationNotice: { ...notice },
        breakingChanges,
        recommendedVersion: notice.replacement ?? this.getLatestVersion(),
        reasons,
      };
    }

    if (deprecated && notice) {
      this.emitDeprecation(notice);
      reasons.push(`Version ${clientNorm} is deprecated: ${notice.reason}`);
    }

    let compatible = false;
    let level: SdkCompatibilityLevel = 'major_breaking';
    if (compareSemVer(clientParsed, targetParsed) === 0) {
      compatible = true;
      level = 'exact';
    } else if (clientParsed.prerelease.length > 0 || targetParsed.prerelease.length > 0) {
      compatible =
        clientParsed.major === targetParsed.major &&
        clientParsed.minor === targetParsed.minor &&
        clientParsed.patch === targetParsed.patch;
      level = compatible ? 'patch' : 'prerelease_mismatch';
      if (!compatible) reasons.push('Prerelease versions require exact major.minor.patch alignment');
    } else if (clientParsed.major !== targetParsed.major) {
      compatible = false;
      level = 'major_breaking';
      reasons.push(`Major version mismatch between ${clientNorm} and ${targetNorm}`);
    } else if (targetParsed.major === 0 && clientParsed.minor !== targetParsed.minor) {
      compatible = false;
      level = 'major_breaking';
      reasons.push(`0.x minor version mismatch between ${clientNorm} and ${targetNorm}`);
    } else if (clientParsed.minor !== targetParsed.minor) {
      compatible = clientParsed.minor <= targetParsed.minor;
      level = 'minor';
      if (!compatible) reasons.push(`Client minor version ${clientNorm} exceeds target ${targetNorm}`);
    } else {
      compatible = true;
      level = 'patch';
    }

    return {
      clientVersion: clientNorm,
      targetVersion: targetNorm,
      compatible,
      level,
      deprecated,
      deprecationNotice: notice ? { ...notice } : undefined,
      breakingChanges,
      recommendedVersion: this.getLatestVersion(),
      reasons,
    };
  }

  public registerMigration<TState = Record<string, unknown>>(step: SdkMigrationStep<TState>): void {
    const from = formatSemVer(step.from);
    const to = formatSemVer(step.to);
    if (compareSemVer(from, to) >= 0) {
      throw new Error(`Migration step 'from' (${from}) must precede 'to' (${to})`);
    }
    if (this.migrations.some((m) => m.from === from && m.to === to)) {
      throw new Error(`Duplicate migration step registered for ${from} -> ${to}`);
    }
    this.migrations.push({
      ...step,
      from,
      to,
    } as SdkMigrationStep<unknown>);
  }

  public async migrate<TState = Record<string, unknown>>(
    initialState: TState,
    fromVersion: string,
    toVersion = this.currentVersion,
    options: { dryRun?: boolean; rollbackOnError?: boolean } = {},
  ): Promise<SdkMigrationResult<TState>> {
    const from = formatSemVer(fromVersion);
    const to = formatSemVer(toVersion);
    const dryRun = options.dryRun ?? false;
    const rollbackOnError = options.rollbackOnError ?? true;

    const cmp = compareSemVer(from, to);
    if (cmp === 0) {
      return {
        fromVersion: from,
        toVersion: to,
        direction: 'noop',
        appliedSteps: [],
        state: structuredClone(initialState),
        dryRun,
      };
    }

    const direction: 'up' | 'down' = cmp < 0 ? 'up' : 'down';
    const path = this.resolveMigrationPath(from, to, direction);
    const appliedMeta = path.map((edge) => ({
      from: direction === 'up' ? edge.from : edge.to,
      to: direction === 'up' ? edge.to : edge.from,
      description: edge.description,
    }));

    if (dryRun) {
      return {
        fromVersion: from,
        toVersion: to,
        direction,
        appliedSteps: appliedMeta,
        state: structuredClone(initialState),
        dryRun: true,
      };
    }

    let working = structuredClone(initialState);
    const completedEdges: Array<SdkMigrationStep<TState>> = [];
    for (const rawEdge of path) {
      const edge = rawEdge as SdkMigrationStep<TState>;
      const activeFrom = direction === 'up' ? edge.from : edge.to;
      const activeTo = direction === 'up' ? edge.to : edge.from;
      try {
        if (direction === 'up') {
          working = await edge.up(structuredClone(working));
        } else {
          if (!edge.down) {
            throw new SdkVersionMigrationError(`Step ${edge.from} -> ${edge.to} lacks a down() handler`);
          }
          working = await edge.down(structuredClone(working));
        }
        completedEdges.push(edge);
      } catch (err) {
        let rolledBack = false;
        if (rollbackOnError && completedEdges.length > 0) {
          rolledBack = await this.attemptRollback(working, completedEdges, direction);
        }
        const msg = err instanceof Error ? err.message : String(err);
        throw new SdkVersionMigrationError(
          `Migration failed at ${activeFrom} -> ${activeTo}: ${msg}`,
          { from: activeFrom, to: activeTo },
          rolledBack,
        );
      }
    }

    return {
      fromVersion: from,
      toVersion: to,
      direction,
      appliedSteps: appliedMeta,
      state: working,
      dryRun: false,
    };
  }

  private resolveMigrationPath(
    start: string,
    goal: string,
    direction: 'up' | 'down',
  ): Array<SdkMigrationStep<unknown>> {
    const queue: Array<{ version: string; steps: Array<SdkMigrationStep<unknown>> }> = [
      { version: start, steps: [] },
    ];
    const visited = new Set<string>([start]);

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      if (current.version === goal) {
        return current.steps;
      }
      const neighbors = this.migrations.filter((m) =>
        direction === 'up' ? m.from === current.version : m.to === current.version && Boolean(m.down),
      );
      for (const edge of neighbors) {
        const nextVersion = direction === 'up' ? edge.to : edge.from;
        if (!visited.has(nextVersion)) {
          visited.add(nextVersion);
          queue.push({ version: nextVersion, steps: [...current.steps, edge] });
        }
      }
    }

    throw new SdkVersionMigrationError(`No ${direction} migration path found from ${start} to ${goal}`);
  }

  private async attemptRollback<TState>(
    state: TState,
    completed: Array<SdkMigrationStep<TState>>,
    direction: 'up' | 'down',
  ): Promise<boolean> {
    let cursor = state;
    for (let i = completed.length - 1; i >= 0; i--) {
      const step = completed[i];
      if (!step) continue;
      if (direction === 'up') {
        if (!step.down) return false;
        cursor = await step.down(structuredClone(cursor));
      } else {
        cursor = await step.up(structuredClone(cursor));
      }
    }
    return true;
  }

  private collectBreakingChanges(fromVersion: string, toVersion: string): string[] {
    const low = compareSemVer(fromVersion, toVersion) <= 0 ? fromVersion : toVersion;
    const high = compareSemVer(fromVersion, toVersion) <= 0 ? toVersion : fromVersion;
    const collected: string[] = [];
    for (const rel of this.getVersionHistory()) {
      if (compareSemVer(rel.version, low) > 0 && compareSemVer(rel.version, high) <= 0 && rel.breakingChanges) {
        collected.push(...rel.breakingChanges);
      }
    }
    return collected;
  }

  private isNoticeSunset(notice: SdkDeprecationNotice): boolean {
    if (notice.removeIn && compareSemVer(this.currentVersion, notice.removeIn) >= 0) {
      return true;
    }
    if (notice.sunsetAt !== undefined && this.now() >= notice.sunsetAt) {
      return true;
    }
    return false;
  }

  private emitDeprecation(notice: SdkDeprecationNotice): void {
    const key = `${notice.targetType}:${notice.target}:${this.currentVersion}`;
    if (this.deduplicateWarnings && this.emittedWarningKeys.has(key)) {
      return;
    }
    this.emittedWarningKeys.add(key);
    const event: SdkDeprecationEvent = {
      notice: { ...notice },
      activeVersion: this.currentVersion,
      timestamp: this.now(),
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors so SDK version checks never crash callers
      }
    }
  }
}
