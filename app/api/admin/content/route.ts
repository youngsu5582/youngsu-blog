import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { serializeFrontmatter } from "@/lib/frontmatter";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";

const CONTENT_DIR = path.join(BLOG_REPO_ROOT, "content");

// GET: 파일의 frontmatter 읽기 또는 전체 컨텐츠 목록
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const filePath = searchParams.get("file");

  // Special: return all existing categories and tags
  if (filePath === "_taxonomies") {
    const { getAllCategories, getAllTags } = require("@/lib/content");
    const categories = getAllCategories().map((c: { name: string }) => c.name);
    const tags = getAllTags().map((t: { name: string }) => t.name);
    return NextResponse.json({ categories, tags });
  }

  // Special: return all posts with metadata for bulk-edit
  if (filePath === "_posts") {
    try {
      const postsDir = path.join(CONTENT_DIR, "posts");
      let files: string[] = [];
      try {
        files = fs.readdirSync(postsDir).filter((f) => f.endsWith(".mdx") || f.endsWith(".md"));
      } catch {}

      const posts = files.map((filename) => {
        const absPath = path.join(postsDir, filename);
        const relPath = `content/posts/${filename}`;
        let frontmatter: Record<string, unknown> = {};
        try {
          const raw = fs.readFileSync(absPath, "utf-8");
          frontmatter = matter(raw).data;
        } catch {}

        return {
          filePath: relPath,
          filename: filename.replace(/\.mdx?$/, ""),
          title: (frontmatter.title as string) || filename,
          categories: (frontmatter.categories as string[]) || [],
          tags: (frontmatter.tags as string[]) || [],
        };
      });

      const { getAllCategories, getAllTags } = require("@/lib/content");
      const categories = getAllCategories().map((c: { name: string }) => c.name);
      const tags = getAllTags().map((t: { name: string }) => t.name);

      return NextResponse.json({ posts, categories, tags });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  // 편집 대상은 배포 시 생성된 색인보다 현재 작업 폴더를 기준으로 한다.
  if (!filePath) {
    try {
      const items: Array<{ slug: string; title: string; collection: string; date: string; filePath: string }> = [];
      for (const collection of ["posts", "articles", "notes", "library"]) {
        const root = path.join(CONTENT_DIR, collection);
        if (!fs.existsSync(root)) continue;
        const visit = (dir: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const absolute = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              visit(absolute);
              continue;
            }
            if (!entry.isFile() || !/\.mdx?$/.test(entry.name)) continue;
            const relative = path.relative(root, absolute).split(path.sep).join("/");
            const slug = relative.replace(/\.mdx?$/, "");
            try {
              const { data } = matter(fs.readFileSync(absolute, "utf-8"));
              items.push({
                slug,
                title: typeof data.title === "string" && data.title ? data.title : slug,
                collection,
                date: data.date instanceof Date ? data.date.toISOString() : String(data.date || ""),
                filePath: `content/${collection}/${relative}`,
              });
            } catch (error) {
              console.error(`콘텐츠를 읽지 못했습니다: ${relative}`, error);
            }
          }
        };
        visit(root);
      }
      return NextResponse.json({ items });
    } catch (error) {
      return NextResponse.json({ error: String(error) }, { status: 500 });
    }
  }

  const absPath = path.join(BLOG_REPO_ROOT, filePath);
  if (!fs.existsSync(absPath)) {
    return NextResponse.json({ error: "file not found" }, { status: 404 });
  }

  try {
    const raw = fs.readFileSync(absPath, "utf-8");
    const { data } = matter(raw);
    return NextResponse.json({ frontmatter: data });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// POST: frontmatter 업데이트
export async function POST(req: Request) {
  try {
    const { file, frontmatter } = await req.json();
    const absPath = path.join(BLOG_REPO_ROOT, file);

    if (!fs.existsSync(absPath)) {
      return NextResponse.json({ error: "file not found" }, { status: 404 });
    }

    const raw = fs.readFileSync(absPath, "utf-8");
    const { content } = matter(raw);

    // Rebuild frontmatter
    const frontmatterYaml = serializeFrontmatter(frontmatter);
    const output = frontmatterYaml + "\n\n" + content.trim() + "\n";
    fs.writeFileSync(absPath, output, "utf-8");

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
