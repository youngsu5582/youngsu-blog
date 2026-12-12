import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { createHash } from "crypto";
import { serializeFrontmatter } from "@/lib/frontmatter";
import { isAllowedCollection, isValidSlug, resolveRepoFilePath } from "@/lib/admin-content-paths";
import { validateSeriesAssignment } from "@/lib/admin-series";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";

const EDITABLE_PREFIXES = ["content/"];
const DELETABLE_PREFIXES = ["content/", "public/assets/img/"];
const revisionOf = (raw: string) => createHash("sha256").update(raw).digest("hex");

// GET: 파일의 frontmatter + body 읽기
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const filePath = searchParams.get("file");

  if (!filePath) return NextResponse.json({ error: "file required" }, { status: 400 });

  const resolved = resolveRepoFilePath(filePath, EDITABLE_PREFIXES);
  if (!resolved) return NextResponse.json({ error: "허용되지 않는 경로" }, { status: 400 });
  if (!fs.existsSync(resolved.absPath))
    return NextResponse.json({ error: "not found" }, { status: 404 });

  try {
    const raw = fs.readFileSync(resolved.absPath, "utf-8");
    const { data, content } = matter(raw);
    return NextResponse.json({ frontmatter: data, body: content.trim(), revision: revisionOf(raw) });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// POST: frontmatter + body 저장 (newSlug로 파일명 변경 가능)
export async function POST(req: Request) {
  try {
    const { file, frontmatter, body, newSlug, revision } = await req.json();
    const resolved = resolveRepoFilePath(file, EDITABLE_PREFIXES);
    if (!resolved) return NextResponse.json({ error: "허용되지 않는 경로" }, { status: 400 });
    const absPath = resolved.absPath;
    if (!fs.existsSync(absPath)) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (revision && revision !== revisionOf(fs.readFileSync(absPath, "utf-8"))) {
      return NextResponse.json({ error: "다른 곳에서 글이 변경되었습니다. 내용을 복사한 뒤 다시 열어 확인하세요." }, { status: 409 });
    }

    const hasSeriesInput = [
      frontmatter?.series,
      frontmatter?.seriesOrder,
      frontmatter?.seriesDescription,
      frontmatter?.seriesStatus,
    ].some((value) => value !== undefined && value !== "");
    const isPost = file.startsWith("content/posts/");
    const existingFrontmatter = matter(fs.readFileSync(absPath, "utf-8")).data;
    const seriesFields = ["series", "seriesOrder", "seriesDescription", "seriesStatus"];
    const seriesUnchanged = seriesFields.every((field) => frontmatter?.[field] === existingFrontmatter[field]);
    if (!isPost && hasSeriesInput && !seriesUnchanged) {
      return NextResponse.json(
        { error: "시리즈는 현재 포스트에서만 사용할 수 있습니다" },
        { status: 400 },
      );
    }

    const seriesError = isPost ? validateSeriesAssignment({
      series: frontmatter?.series,
      seriesOrder: frontmatter?.seriesOrder,
      filePath: file,
      requireOrder:
        isPost && typeof frontmatter?.series === "string" && frontmatter.series.trim().length > 0,
    }) : null;
    if (seriesError) return NextResponse.json({ error: seriesError }, { status: 400 });

    const frontmatterYaml = serializeFrontmatter(frontmatter);
    const content = frontmatterYaml + "\n\n" + (body || "").trim() + "\n";

    // slug 변경 시 파일명 rename
    const currentSlug = path.basename(file, path.extname(file));
    if (newSlug && newSlug !== currentSlug) {
      if (!isValidSlug(newSlug))
        return NextResponse.json({ error: "허용되지 않는 slug" }, { status: 400 });
      const dir = path.dirname(absPath);
      const ext = path.extname(file);
      const newAbsPath = path.join(dir, `${newSlug}${ext}`);
      if (fs.existsSync(newAbsPath))
        return NextResponse.json({ error: "같은 이름의 파일이 이미 존재합니다" }, { status: 400 });
      fs.writeFileSync(absPath, content, "utf-8");
      fs.renameSync(absPath, newAbsPath);
      const newFile = file.replace(`${currentSlug}${ext}`, `${newSlug}${ext}`);
      return NextResponse.json({ success: true, renamed: true, newFile, revision: revisionOf(content) });
    }

    fs.writeFileSync(absPath, content, "utf-8");
    return NextResponse.json({ success: true, revision: revisionOf(content) });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// DELETE: 콘텐츠 파일 삭제 (files 배열로 여러 파일 삭제 가능)
export async function DELETE(req: Request) {
  try {
    const { files } = (await req.json()) as { files: string[] };
    const deleted: string[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const resolved = resolveRepoFilePath(file, DELETABLE_PREFIXES);
      if (!resolved) {
        errors.push(`${file}: 허용되지 않는 경로`);
        continue;
      }
      if (!fs.existsSync(resolved.absPath)) {
        errors.push(`${file}: 파일 없음`);
        continue;
      }
      fs.unlinkSync(resolved.absPath);
      deleted.push(resolved.repoPath);
    }

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: errors.join(", ") || "삭제할 파일이 없습니다" },
        { status: 400 },
      );
    }

    return NextResponse.json({
      success: true,
      deleted,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// PUT: 컬렉션 간 파일 이동
export async function PUT(req: Request) {
  try {
    const { fromFile, toCollection, revision } = await req.json();
    const fromResolved = resolveRepoFilePath(fromFile, EDITABLE_PREFIXES);
    if (!fromResolved) return NextResponse.json({ error: "허용되지 않는 경로" }, { status: 400 });
    if (!isAllowedCollection(toCollection))
      return NextResponse.json({ error: "허용되지 않는 collection" }, { status: 400 });
    if (!fs.existsSync(fromResolved.absPath))
      return NextResponse.json({ error: "source not found" }, { status: 404 });
    if (revision && revision !== revisionOf(fs.readFileSync(fromResolved.absPath, "utf-8"))) {
      return NextResponse.json({ error: "다른 곳에서 글이 변경되었습니다. 다시 열어 확인하세요." }, { status: 409 });
    }

    const filename = path.basename(fromFile);
    const sourceCollection = fromResolved.repoPath.split("/")[1];
    const relativeFile = fromResolved.repoPath.slice(`content/${sourceCollection}/`.length);
    if (relativeFile.includes("/")) {
      return NextResponse.json({ error: "하위 폴더의 글은 현재 컬렉션 이동을 지원하지 않습니다" }, { status: 400 });
    }
    const relativeSlug = relativeFile.replace(/\.mdx?$/, "");
    if (!relativeSlug.split("/").every(isValidSlug)) {
      return NextResponse.json({ error: "이동 전에 파일 이름을 영문·숫자·한글·하이픈으로 바꿔주세요" }, { status: 400 });
    }
    if (!isAllowedCollection(sourceCollection) || sourceCollection === toCollection || /-en\.mdx?$/.test(filename)) {
      return NextResponse.json({ error: "한국어 원본에서 이동할 컬렉션을 선택하세요" }, { status: 400 });
    }
    const toDir = path.join(BLOG_REPO_ROOT, "content", toCollection, path.dirname(relativeFile));
    const toAbs = path.join(toDir, filename);

    if (fs.existsSync(toAbs))
      return NextResponse.json({ error: "target already exists" }, { status: 400 });

    const enSource = fromResolved.absPath.replace(/\.mdx?$/, "-en.mdx");
    const enTarget = path.join(toDir, path.basename(enSource));
    if (fs.existsSync(enSource) && fs.existsSync(enTarget)) {
      return NextResponse.json({ error: "이동할 위치에 영어 번역 파일이 이미 있습니다" }, { status: 409 });
    }
    const files = [{ source: fromResolved.absPath, target: toAbs, repoPath: fromResolved.repoPath }];
    if (fs.existsSync(enSource)) {
      files.push({ source: enSource, target: enTarget, repoPath: fromResolved.repoPath.replace(/\.mdx?$/, "-en.mdx") });
    }
    fs.mkdirSync(toDir, { recursive: true });
    const written: string[] = [];
    const originals = new Map(files.map((file) => [file.source, fs.readFileSync(file.source, "utf-8")]));
    try {
      for (const file of files) {
        const raw = originals.get(file.source)!;
        const parsed = matter(raw);
        const data = { ...parsed.data };
        data.adminMovedFrom = data.adminMovedFrom || file.repoPath;
        fs.writeFileSync(file.target, matter.stringify(parsed.content, data), { encoding: "utf-8", flag: "wx" });
        written.push(file.target);
      }
      for (const file of files) fs.unlinkSync(file.source);
    } catch (error) {
      // 이동 도중 실패한 경우 원본이 아직 있는 대상만 되돌린다.
      for (const file of files) {
        if (!written.includes(file.target)) continue;
        if (!fs.existsSync(file.source)) fs.writeFileSync(file.source, originals.get(file.source)!, "utf-8");
        fs.unlinkSync(file.target);
      }
      throw error;
    }
    return NextResponse.json({ success: true, newPath: `content/${toCollection}/${relativeFile}`, movedEnglish: files.length > 1 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
