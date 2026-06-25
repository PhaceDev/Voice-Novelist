/**
 * Resize an image File to a square thumbnail and return a base64 data URL.
 * Centre-crops to square, then scales to `size` × `size` px.
 */
export function resizeAvatarToDataUrl(file: File, size = 72): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) { reject(new Error("canvas unavailable")); return; }
      // Centre-crop: take the largest square from the centre
      const min = Math.min(img.width, img.height);
      const sx = (img.width - min) / 2;
      const sy = (img.height - min) / 2;
      ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
      URL.revokeObjectURL(blobUrl);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(blobUrl); reject(new Error("image load failed")); };
    img.src = blobUrl;
  });
}
