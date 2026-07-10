/**
 * Process an image File: preserve original dimensions and create a small thumbnail.
 * Original: Preserved at native dimensions (e.g., 943x567)
 * Small: 72x72 (for block headers)
 */
export function resizeAvatarToDataUrl(file: File): Promise<{ small: string; full: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        // Centre-crop to square for small thumbnail
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2;
        const sy = (img.height - min) / 2;

        // Small thumbnail (72px square)
        const smallCanvas = document.createElement("canvas");
        smallCanvas.width = 72;
        smallCanvas.height = 72;
        const smallCtx = smallCanvas.getContext("2d");
        if (!smallCtx) throw new Error("canvas unavailable");
        smallCtx.drawImage(img, sx, sy, min, min, 0, 0, 72, 72);
        const small = smallCanvas.toDataURL("image/jpeg", 0.82);

        // Full image: preserve original aspect ratio and dimensions
        const fullCanvas = document.createElement("canvas");
        fullCanvas.width = img.width;
        fullCanvas.height = img.height;
        const fullCtx = fullCanvas.getContext("2d");
        if (!fullCtx) throw new Error("canvas unavailable");
        fullCtx.drawImage(img, 0, 0);
        const full = fullCanvas.toDataURL("image/jpeg", 0.9);

        URL.revokeObjectURL(blobUrl);
        resolve({ small, full });
      } catch (err) {
        URL.revokeObjectURL(blobUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(blobUrl);
      reject(new Error("image load failed"));
    };
    img.src = blobUrl;
  });
}
