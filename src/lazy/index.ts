/** `@stellar-split/sdk/lazy`: lazy values (#1326) and on-demand module loading (#1175). */
export * from "../lazy.js";
export { LazyModuleRegistry, LazyModuleLoadError } from "../abiCache.js";
export type { LazyModuleEntry, LazyModuleMetrics } from "../abiCache.js";
export { ModuleRegistry, sdkModules } from "../sdkFeatures.js";
export type {
  ModuleDefinition,
  ModuleMetrics,
  ModuleRegistryOptions,
} from "../sdkFeatures.js";
