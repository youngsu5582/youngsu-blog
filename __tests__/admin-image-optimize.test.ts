import fs from "fs";
import path from "path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_IMAGE_WIDTH, optimizeUploadImage } from "@/lib/admin-image-optimize";

/** 스크린샷처럼 내용이 있는 이미지 (단색이면 PNG 가 너무 작아 비교가 안 된다) */
async function noisyImage(width: number, height: number, format: "png" | "jpeg" | "webp") {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 7919) % 251;
  return sharp(raw, { raw: { width, height, channels: 3 } })[format]().toBuffer();
}

describe("optimizeUploadImage", () => {
  it("실제 썸네일 PNG 를 더 작은 WebP 로 바꾸고 최대 폭으로 줄인다", async () => {
    const dir = path.join(process.cwd(), "public/assets/img/thumbnail");
    const file = fs.readdirSync(dir).find((name) => name.endsWith(".png"))!;
    const input = fs.readFileSync(path.join(dir, file));
    const result = await optimizeUploadImage(input, "image/png");
    const metadata = await sharp(result.buffer).metadata();

    expect(result).toMatchObject({ contentType: "image/webp", converted: true });
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBeLessThanOrEqual(MAX_UPLOAD_IMAGE_WIDTH);
    expect(result.buffer.length).toBeLessThan(input.length);
  });

  it("어떤 경우에도 원본보다 큰 결과를 쓰지 않는다", async () => {
    const input = await noisyImage(2400, 600, "png");
    const result = await optimizeUploadImage(input, "image/png");

    expect(result.buffer.length).toBeLessThanOrEqual(input.length);
  });

  it("작은 이미지는 키우지 않는다", async () => {
    const input = await noisyImage(400, 200, "jpeg");
    const result = await optimizeUploadImage(input, "image/jpeg");

    expect((await sharp(result.buffer).metadata()).width).toBe(400);
  });

  it("최대 폭보다 넓은 JPEG 사진은 줄인다", async () => {
    const input = await noisyImage(3000, 2000, "jpeg");
    const result = await optimizeUploadImage(input, "image/jpeg");

    expect(result.converted).toBe(true);
    expect((await sharp(result.buffer).metadata()).width).toBe(MAX_UPLOAD_IMAGE_WIDTH);
  });

  it("변환해도 이득이 없는 작은 이미지는 원본을 그대로 쓴다", async () => {
    const input = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    const result = await optimizeUploadImage(input, "image/png");

    if (!result.converted) {
      expect(result).toEqual({ buffer: input, contentType: "image/png", converted: false });
    } else {
      expect(result.buffer.length).toBeLessThan(input.length);
    }
  });

  it("GIF 는 애니메이션 보존을 위해 그대로 둔다", async () => {
    const input = Buffer.from("GIF89a-fake-animation");
    const result = await optimizeUploadImage(input, "image/gif");

    expect(result).toEqual({ buffer: input, contentType: "image/gif", converted: false });
  });
});
