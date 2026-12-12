import fs from "fs";
import { describe, expect, it } from "vitest";

const routes = [
  "app/api/admin/ai/suggest/route.ts",
  "app/api/admin/ai/review/route.ts",
  "app/api/admin/translate/route.ts",
  "app/api/admin/thumbnail/route.ts",
];

describe("admin AI route content path safety", () => {
  it.each(routes)("%s reads posts only through the shared loader", (route) => {
    const source = fs.readFileSync(route, "utf-8");

    expect(source).toContain("loadAiSource(body)");
    expect(source).not.toContain("path.join(process.cwd(), filePath)");
    expect(source).not.toContain("import path from \"path\"");
    expect(source).not.toContain("readFileSync");
  });

  it("the shared loader resolves content files through repo path validation", () => {
    const source = fs.readFileSync("lib/admin-ai-source.ts", "utf-8");

    expect(source).toContain("resolveRepoFilePath");
    expect(source).toContain("[\"content/\"]");
    expect(source).not.toContain("import path from \"path\"");
  });
});
