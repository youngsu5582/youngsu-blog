import { NextResponse } from "next/server";
import { executeAi, getAvailableProviders, type AiProvider } from "@/lib/ai-provider";
import { loadAiSource } from "@/lib/admin-ai-source";
import { buildAiReviewPrompt } from "@/lib/admin-ai-review-prompt";
import { submitWorkbenchTemplate } from "@/lib/workbench";
import { WORKBENCH_TEMPLATES } from "@/lib/workbench-templates";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { provider } = body;

    const availableProviders = getAvailableProviders();
    let selectedProvider: AiProvider;

    if (provider) {
      const p = availableProviders.find((p) => p.id === provider && p.available);
      if (!p) {
        return NextResponse.json({ error: `프로바이더(${provider})를 사용할 수 없습니다` }, { status: 400 });
      }
      selectedProvider = provider;
    } else {
      const first = availableProviders.find((p) => p.available);
      if (!first) {
        return NextResponse.json({ error: "사용 가능한 AI가 없습니다" }, { status: 400 });
      }
      selectedProvider = first.id;
    }

    // 편집 중인 내용을 보냈으면 그것을, 아니면 저장된 파일을 읽는다.
    const loaded = loadAiSource(body);
    if (!loaded.ok) {
      return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    }
    const { data, content } = loaded.source;

    if (selectedProvider === "workbench") {
      const jobUuid = await submitWorkbenchTemplate(WORKBENCH_TEMPLATES.review.name, {
        title: String(data.title || ""),
        description: String(data.description || ""),
        categories: Array.isArray(data.categories) ? data.categories.join(", ") : "",
        tags: Array.isArray(data.tags) ? data.tags.join(", ") : "",
        draft: String(data.draft ?? ""),
        content,
      });
      return NextResponse.json({ success: true, workbench: { jobUuid, feature: "review" } });
    }

    const prompt = buildAiReviewPrompt(data, content);

    const response = await executeAi({ provider: selectedProvider, prompt });

    if (!response.success) {
      return NextResponse.json({ error: response.error }, { status: 500 });
    }

    // result could be JSON or plain text (markdown)
    let reviewContent: string;
    if (typeof response.result === "string") {
      reviewContent = response.result;
    } else if (response.result?.review) {
      reviewContent = response.result.review;
    } else {
      // Try to extract text from the result
      reviewContent = JSON.stringify(response.result, null, 2);
    }

    return NextResponse.json({
      success: true,
      provider: response.provider,
      review: reviewContent,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `리뷰 실패: ${message}` }, { status: 500 });
  }
}
