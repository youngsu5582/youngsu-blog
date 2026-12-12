import { describe, expect, it } from "vitest";
import matter from "gray-matter";
import { serializeFrontmatter } from "@/lib/frontmatter";

describe("관리자 메타데이터 저장", () => {
  it("참고문헌과 YAML 특수 문자열의 값을 보존한다", () => {
    const frontmatter = {
      title: "글",
      tags: ["true", "a: b", "C#"],
      references: [{ title: "문서", url: "https://example.com" }],
    };

    expect(matter(serializeFrontmatter(frontmatter)).data).toEqual(frontmatter);
  });
});
