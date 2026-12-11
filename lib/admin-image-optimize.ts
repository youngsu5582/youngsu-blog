import sharp from "sharp";

/** 본문 이미지 최대 폭. 본문 영역(약 800px)의 2배라 레티나에서도 선명하다. */
export const MAX_UPLOAD_IMAGE_WIDTH = 1600;
/** 스크린샷 글자가 뭉개지지 않는 선에서 용량을 줄이는 품질값. */
export const UPLOAD_WEBP_QUALITY = 82;

export type OptimizedUploadImage = {
  buffer: Buffer;
  contentType: string;
  converted: boolean;
};

/**
 * 본문 업로드 이미지를 WebP 로 바꾸고 너무 넓으면 줄인다.
 * 본문 외부 이미지는 Vercel 이미지 최적화를 거치지 않으므로(unoptimized), 올릴 때 한 번 가볍게 만든다.
 * - 손실 WebP · 무손실 WebP(PNG 일 때) · 원본 중 가장 작은 것을 쓴다.
 *   단색 위주 UI 스크린샷은 PNG 가 손실 WebP 보다 작은 경우가 있다.
 * - GIF 는 애니메이션이 깨질 수 있어 그대로 둔다.
 */
export async function optimizeUploadImage(
  buffer: Buffer,
  contentType: string,
): Promise<OptimizedUploadImage> {
  if (contentType === "image/gif") {
    return { buffer, contentType, converted: false };
  }

  // 휴대폰 사진의 EXIF 회전값을 픽셀에 반영한다. (메타데이터는 sharp 기본값대로 버려진다: GPS 등 제거)
  const resized = () =>
    sharp(buffer).rotate().resize({ width: MAX_UPLOAD_IMAGE_WIDTH, withoutEnlargement: true });

  const candidates = [await resized().webp({ quality: UPLOAD_WEBP_QUALITY }).toBuffer()];
  if (contentType === "image/png") {
    candidates.push(await resized().webp({ lossless: true }).toBuffer());
  }

  const smallest = candidates.reduce((best, candidate) =>
    candidate.length < best.length ? candidate : best,
  );
  if (smallest.length >= buffer.length) {
    return { buffer, contentType, converted: false };
  }

  return { buffer: smallest, contentType: "image/webp", converted: true };
}
