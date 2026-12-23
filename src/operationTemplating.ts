/**
 * Operation templating — creation, selection, customization, and validation of
 * reusable Stellar operation templates.
 *
 * Issue #1492
 */

import { Asset, Operation, xdr } from "@stellar/stellar-sdk";
import { StellarSplitError } from "./errors.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type OperationTemplateKind =
  | "payment"
  | "createAccount"
  | "changeTrust"
  | "manageData"
  | "bumpSequence"
  | "setOptions";

export interface OperationTemplateField {
  /** Placeholder name used in the template body, e.g. `{{destination}}`. */
  name: string;
  required?: boolean;
  description?: string;
  /** Optional default value applied when the caller omits the field. */
  defaultValue?: string;
}

export interface OperationTemplate {
  id: string;
  name: string;
  kind: OperationTemplateKind;
  description?: string;
  /** Raw template body; string values may contain `{{placeholder}}` tokens. */
  body: Record<string, unknown>;
  fields: OperationTemplateField[];
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CreateOperationTemplateParams {
  id?: string;
  name: string;
  kind: OperationTemplateKind;
  description?: string;
  body: Record<string, unknown>;
  fields?: OperationTemplateField[];
  tags?: string[];
}

export interface CustomizeOperationTemplateParams {
  name?: string;
  description?: string;
  body?: Record<string, unknown>;
  fields?: OperationTemplateField[];
  tags?: string[];
}

export interface SelectOperationTemplateQuery {
  kind?: OperationTemplateKind;
  tag?: string;
  name?: string;
}

export interface TemplateValidationResult {
  valid: boolean;
  errors: string[];
}

export class OperationTemplateError extends StellarSplitError {
  constructor(message: string, code = "OPERATION_TEMPLATE_ERROR", details?: Record<string, unknown>) {
    super(message, code, details);
    this.name = "OperationTemplateError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Placeholder interpolation
// ---------------------------------------------------------------------------

const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function interpolateValue(value: unknown, params: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    return value.replace(PLACEHOLDER_RE, (_match, key: string) => {
      const resolved = params[key];
      return resolved === undefined || resolved === null ? "" : String(resolved);
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateValue(item, params));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = interpolateValue(v, params);
    }
    return out;
  }
  return value;
}

function collectPlaceholders(value: unknown, acc: Set<string>): void {
  if (typeof value === "string") {
    for (const match of value.matchAll(PLACEHOLDER_RE)) {
      acc.add(match[1]);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectPlaceholders(item, acc);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) collectPlaceholders(v, acc);
  }
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const templates = new Map<string, OperationTemplate>();
let nextId = 1;

function cloneTemplate(t: OperationTemplate): OperationTemplate {
  return {
    ...t,
    body: JSON.parse(JSON.stringify(t.body)) as Record<string, unknown>,
    fields: t.fields.map((f) => ({ ...f })),
    tags: t.tags ? [...t.tags] : undefined,
  };
}

/** Creates and registers a new operation template. */
export function createOperationTemplate(params: CreateOperationTemplateParams): OperationTemplate {
  if (!params.name || !params.name.trim()) {
    throw new OperationTemplateError("Template name is required", "TEMPLATE_INVALID");
  }
  const id = params.id ?? `op-tpl-${nextId++}`;
  if (templates.has(id)) {
    throw new OperationTemplateError(`Template already exists: ${id}`, "TEMPLATE_EXISTS", { id });
  }
  const now = Date.now();
  const template: OperationTemplate = {
    id,
    name: params.name,
    kind: params.kind,
    description: params.description,
    body: JSON.parse(JSON.stringify(params.body)) as Record<string, unknown>,
    fields: (params.fields ?? []).map((f) => ({ ...f })),
    tags: params.tags ? [...params.tags] : undefined,
    createdAt: now,
    updatedAt: now,
  };
  templates.set(id, template);
  return cloneTemplate(template);
}

/** Returns a template by id, or null when it does not exist. */
export function getOperationTemplate(id: string): OperationTemplate | null {
  const t = templates.get(id);
  return t ? cloneTemplate(t) : null;
}

/** Lists all registered templates, optionally filtered. */
export function listOperationTemplates(query: SelectOperationTemplateQuery = {}): OperationTemplate[] {
  return [...templates.values()]
    .filter((t) => {
      if (query.kind && t.kind !== query.kind) return false;
      if (query.tag && !(t.tags ?? []).includes(query.tag)) return false;
      if (query.name && t.name !== query.name) return false;
      return true;
    })
    .map(cloneTemplate);
}

/** Selects the first template matching the query, or null. */
export function selectOperationTemplate(query: SelectOperationTemplateQuery): OperationTemplate | null {
  const matches = listOperationTemplates(query);
  return matches.length > 0 ? matches[0] : null;
}

/** Applies a customization patch to an existing template. */
export function customizeOperationTemplate(
  id: string,
  patch: CustomizeOperationTemplateParams,
): OperationTemplate {
  const existing = templates.get(id);
  if (!existing) {
    throw new OperationTemplateError(`Template not found: ${id}`, "TEMPLATE_NOT_FOUND", { id });
  }
  const updated: OperationTemplate = {
    ...existing,
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    body: patch.body
      ? (JSON.parse(JSON.stringify(patch.body)) as Record<string, unknown>)
      : existing.body,
    fields: patch.fields ? patch.fields.map((f) => ({ ...f })) : existing.fields,
    tags: patch.tags ? [...patch.tags] : existing.tags,
    updatedAt: Date.now(),
  };
  templates.set(id, updated);
  return cloneTemplate(updated);
}

/** Removes a template. Returns true when a template was deleted. */
export function deleteOperationTemplate(id: string): boolean {
  return templates.delete(id);
}

/** Clears all registered templates (useful for tests). */
export function clearOperationTemplates(): void {
  templates.clear();
  nextId = 1;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** Validates a template's structure and required fields. */
export function validateOperationTemplate(template: OperationTemplate): TemplateValidationResult {
  const errors: string[] = [];
  if (!template.name || !template.name.trim()) errors.push("name is required");
  if (!template.kind) errors.push("kind is required");
  if (!template.body || typeof template.body !== "object") errors.push("body must be an object");

  const placeholders = new Set<string>();
  collectPlaceholders(template.body, placeholders);
  const declared = new Set(template.fields.map((f) => f.name));
  for (const ph of placeholders) {
    if (!declared.has(ph)) {
      errors.push(`placeholder "{{${ph}}}" is not declared in fields`);
    }
  }
  for (const field of template.fields) {
    if (!field.name || !field.name.trim()) errors.push("field name is required");
  }
  return { valid: errors.length === 0, errors };
}

/** Validates the params supplied for a template against its declared fields. */
export function validateTemplateParams(
  template: OperationTemplate,
  params: Record<string, unknown>,
): TemplateValidationResult {
  const errors: string[] = [];
  for (const field of template.fields) {
    const value = params[field.name];
    const missing = value === undefined || value === null || value === "";
    if (field.required && missing && field.defaultValue === undefined) {
      errors.push(`missing required field: ${field.name}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** Renders a template body with the supplied params, applying field defaults. */
export function renderOperationTemplate(
  template: OperationTemplate,
  params: Record<string, unknown> = {},
): Record<string, unknown> {
  const validation = validateTemplateParams(template, params);
  if (!validation.valid) {
    throw new OperationTemplateError(
      `Invalid template params: ${validation.errors.join("; ")}`,
      "TEMPLATE_PARAMS_INVALID",
      { errors: validation.errors },
    );
  }
  const merged: Record<string, unknown> = { ...params };
  for (const field of template.fields) {
    if (merged[field.name] === undefined && field.defaultValue !== undefined) {
      merged[field.name] = field.defaultValue;
    }
  }
  return interpolateValue(template.body, merged) as Record<string, unknown>;
}

/** Builds a Stellar SDK Operation from a template and params. */
export function buildOperationFromTemplate(
  template: OperationTemplate,
  params: Record<string, unknown> = {},
): xdr.Operation {
  const rendered = renderOperationTemplate(template, params);
  switch (template.kind) {
    case "payment": {
      const destination = String(rendered.destination ?? "");
      const amount = String(rendered.amount ?? "");
      const assetCode = rendered.assetCode ? String(rendered.assetCode) : undefined;
      const assetIssuer = rendered.assetIssuer ? String(rendered.assetIssuer) : undefined;
      const asset = assetCode && assetIssuer ? new Asset(assetCode, assetIssuer) : Asset.native();
      return Operation.payment({
        destination,
        asset,
        amount,
        source: rendered.source ? String(rendered.source) : undefined,
      }) as unknown as xdr.Operation;
    }
    case "createAccount": {
      return Operation.createAccount({
        destination: String(rendered.destination ?? ""),
        startingBalance: String(rendered.startingBalance ?? ""),
        source: rendered.source ? String(rendered.source) : undefined,
      }) as unknown as xdr.Operation;
    }
    case "changeTrust": {
      const asset = new Asset(String(rendered.assetCode ?? ""), String(rendered.assetIssuer ?? ""));
      return Operation.changeTrust({
        asset,
        limit: rendered.limit ? String(rendered.limit) : undefined,
        source: rendered.source ? String(rendered.source) : undefined,
      }) as unknown as xdr.Operation;
    }
    case "manageData": {
      return Operation.manageData({
        name: String(rendered.name ?? ""),
        value: rendered.value !== undefined ? String(rendered.value) : null,
        source: rendered.source ? String(rendered.source) : undefined,
      }) as unknown as xdr.Operation;
    }
    case "bumpSequence": {
      return Operation.bumpSequence({
        bumpTo: String(rendered.bumpTo ?? ""),
        source: rendered.source ? String(rendered.source) : undefined,
      }) as unknown as xdr.Operation;
    }
    case "setOptions": {
      return Operation.setOptions({
        ...(rendered as Record<string, never>),
      }) as unknown as xdr.Operation;
    }
    default:
      throw new OperationTemplateError(
        `Unsupported template kind: ${String(template.kind)}`,
        "TEMPLATE_KIND_UNSUPPORTED",
      );
  }
}
