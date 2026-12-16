/**
 * Reads an image file, scales it down to fit 256x256 and returns a PNG data URL (< ~300 KB).
 * Stored inline in the database so it survives hosts with ephemeral disks.
 */
export async function fileToLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error("Use a PNG, JPEG or WebP image.");
  }
  if (file.size > 5 * 1024 * 1024) throw new Error("Image is too large (max 5 MB).");

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser cannot process images.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const url = canvas.toDataURL("image/png");
  if (url.length > 300_000)
    throw new Error("Image is still too large after resizing. Try a simpler logo.");
  return url;
}
