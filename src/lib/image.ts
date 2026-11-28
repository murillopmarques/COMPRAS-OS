import sharp from "sharp";

/** Reduz a imagem (prints de iPhone chegam com 2-4 MB) para JPEG ~1600px. */
export async function normalizeImage(input: Buffer) {
  const data = await sharp(input)
    .rotate()
    .resize({ width: 1600, height: 3200, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  return { data, mime: "image/jpeg" as const };
}
