import { NextResponse } from "next/server";
import { executeAi, type AiProvider } from "@/lib/ai-provider";
import { loadAiSource } from "@/lib/admin-ai-source";
import { submitWorkbenchTemplate } from "@/lib/workbench";
import { WORKBENCH_TEMPLATES } from "@/lib/workbench-templates";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { provider } = body;

    if (!provider) {
      return NextResponse.json(
        { success: false, error: "provider는 필수입니다" },
        { status: 400 }
      );
    }

    // 편집 중인 한국어 글을 보냈으면 그것을, 아니면 저장된 파일을 읽는다.
    const loaded = loadAiSource(body);
    if (!loaded.ok) {
      return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
    }
    const { data: frontmatter, content } = loaded.source;

    if (provider === "workbench") {
      const jobUuid = await submitWorkbenchTemplate(WORKBENCH_TEMPLATES.translate.name, {
        title: String(frontmatter.title || ""),
        description: String(frontmatter.description || ""),
        categories: Array.isArray(frontmatter.categories) ? frontmatter.categories.join(", ") : "",
        tags: Array.isArray(frontmatter.tags) ? frontmatter.tags.join(", ") : "",
        content,
      });
      // 원문은 작업 결과와 합쳐 화면에 돌아간다(readAiResult).
      return NextResponse.json({ success: true, originalContent: content, workbench: { jobUuid, feature: "translate" } });
    }

    // Construct translation prompt
    const prompt = `You are a professional technical translator. Translate the following Korean blog post to English.

IMPORTANT INSTRUCTIONS:
1. Translate the frontmatter fields (title, description, categories, tags) and the markdown content
2. Keep ALL code blocks, URLs, image links, and technical terms UNCHANGED
3. Preserve ALL markdown formatting (headings, lists, links, emphasis, etc.)
4. Tags should be lowercase English words (e.g., "동시성" → "concurrency")
5. Categories should be proper English (e.g., "백엔드" → "Backend")
6. Return ONLY valid JSON in this exact format:

{
  "title": "Translated title",
  "description": "Translated description",
  "categories": ["Category1", "Category2"],
  "tags": ["tag1", "tag2"],
  "content": "Translated markdown content with preserved formatting"
}

ORIGINAL FRONTMATTER:
Title: ${frontmatter.title || ""}
Description: ${frontmatter.description || ""}
Categories: ${(frontmatter.categories as string[] || []).join(", ")}
Tags: ${(frontmatter.tags as string[] || []).join(", ")}

ORIGINAL CONTENT:
${content}

Translate to English and return JSON only.`;

    // Execute AI translation
    const response = await executeAi({
      provider: provider as AiProvider,
      prompt,
    });

    if (!response.success) {
      return NextResponse.json({
        success: false,
        error: response.error || "번역 실패",
      });
    }

    let translation = response.result;

    // result가 문자열인 경우 JSON 파싱 시도
    if (typeof translation === "string") {
      try {
        const jsonMatch = translation.match(/\{[\s\S]*\}/);
        if (jsonMatch) translation = JSON.parse(jsonMatch[0]);
      } catch {
        return NextResponse.json({
          success: false,
          error: "번역 응답을 파싱할 수 없습니다. 다시 시도해주세요.",
        });
      }
    }

    // JSON 을 찾지 못한 글을 그대로 두면 아래의 원문 대체 때문에 한국어 원문이 "번역" 으로 성공 처리된다.
    if (!translation || typeof translation !== "object") {
      return NextResponse.json({
        success: false,
        error: "번역 응답에서 JSON 을 찾지 못했습니다. 다시 시도해주세요.",
      });
    }

    return NextResponse.json({
      success: true,
      provider: response.provider,
      originalContent: content,
      translation: {
        title: translation.title || frontmatter.title,
        description: translation.description || frontmatter.description,
        categories: translation.categories || frontmatter.categories || [],
        tags: translation.tags || frontmatter.tags || [],
        content: translation.content || content,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
