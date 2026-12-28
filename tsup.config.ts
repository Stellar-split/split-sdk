import { defineConfig } from "tsup";

export default defineConfig({
  // Keys are the output paths under dist/, matching "exports" and "bin" in package.json.
  entry: {
    index: "src/index.ts",
    "ui/index": "src/ui/index.ts",
    "testing/index": "src/testing/index.ts",
    utils: "src/utils.ts",
    // #882 – mock client entry point
    "mock/index": "src/mock/index.ts",
    // #884 – React hooks entry point
    "react/index": "src/react/index.tsx",
    // #885 – telemetry module entry point
    telemetryModule: "src/telemetryModule.ts",
    "lazy/index": "src/lazy/index.ts",
    "security/index": "src/security/index.ts",
    "cli/index": "src/cli/bin.ts",
    "cli/migrate": "src/cli/migrate.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: true,
  treeshake: true,
  external: ["react", "react-dom"],
  esbuildOptions(options) {
    options.jsx = "transform";
    options.jsxFactory = "React.createElement";
    options.jsxFragment = "React.Fragment";
  },
});
