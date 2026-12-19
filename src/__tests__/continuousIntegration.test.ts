import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("continuous integration configuration (Issue #1445)", () => {
  it("runs unit and integration suites in GitHub Actions", () => {
    const workflow = readFileSync(
      resolve(process.cwd(), ".github/workflows/integration-test.yml"),
      "utf8",
    );

    expect(workflow).toContain("npm run test:integration");
    expect(workflow).toContain("npm run test:coverage");
  });

  it("uploads the generated coverage report even after a failed job", () => {
    const workflow = readFileSync(
      resolve(process.cwd(), ".github/workflows/integration-test.yml"),
      "utf8",
    );

    expect(workflow).toMatch(/if:\s*always\(\)/);
    expect(workflow).toContain("uses: actions/upload-artifact@v4");
    expect(workflow).toContain("coverage/lcov.info");
  });

  it("provides deterministic unit and coverage commands", () => {
    const pkg = JSON.parse(
      readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };

    expect(pkg.scripts.test).toContain("vitest run");
    expect(pkg.scripts["test:coverage"]).toContain("vitest run --coverage");
  });
});
