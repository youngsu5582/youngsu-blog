import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThumbnailField } from "@/components/admin/thumbnail-field";

function chooseFile() {
  const file = new File(["png"], "cover.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText("썸네일 파일"), { target: { files: [file] } });
}

describe("ThumbnailField", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("파일을 고르면 업로드하고 돌려받은 주소로 칸을 채운다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, files: [{ path: "/assets/img/uploads/cover.webp" }] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();

    render(<ThumbnailField value="" onChange={onChange} />);
    chooseFile();

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("/assets/img/uploads/cover.webp"));
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/upload", expect.objectContaining({ method: "POST" }));
  });

  it("서버가 파일을 거절하면 사유를 보여 주고 기존 주소를 그대로 둔다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "이미지 파일이 없습니다",
            rejectedFiles: [{ name: "cover.png", error: "이미지는 10MB 이하만 업로드할 수 있습니다" }],
          }),
          { status: 400 },
        ),
      ),
    );
    const onChange = vi.fn();

    render(<ThumbnailField value="/assets/img/old.png" onChange={onChange} />);
    chooseFile();

    expect(await screen.findByText("이미지는 10MB 이하만 업로드할 수 있습니다")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("썸네일 URL")).toHaveProperty("value", "/assets/img/old.png");
  });

  it("업로드 중에는 주소 칸과 버튼을 잠근다", async () => {
    let respond: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; })));

    render(<ThumbnailField value="" onChange={vi.fn()} />);
    chooseFile();

    expect(screen.getByLabelText("썸네일 URL")).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: /업로드 중/ })).toHaveProperty("disabled", true);

    respond(new Response(JSON.stringify({ success: true, files: [{ path: "/a.webp" }] }), { status: 200 }));
    await waitFor(() => expect(screen.getByLabelText("썸네일 URL")).toHaveProperty("disabled", false));
  });
});
