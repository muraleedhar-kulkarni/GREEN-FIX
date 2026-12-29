import { estimateDataUrlBytes, LF_LIMITS } from './lostFound';

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image.'));
    };
    img.src = objectUrl;
  });
}

export async function compressPhotoUnder200KB(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const img = await loadImage(file);
  const maxDimensions = [1024, 800, 640, 480, 360];
  const qualities = [0.82, 0.7, 0.56, 0.42, 0.3];
  const targetBytes = LF_LIMITS.photoMaxBytes - 4 * 1024; // strict margin under 200 KB

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }

  for (const maxDim of maxDimensions) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (
        estimateDataUrlBytes(dataUrl) < targetBytes &&
        dataUrl.length <= LF_LIMITS.photoMaxChars
      ) {
        return dataUrl;
      }
    }
  }

  throw new Error('Could not compress this photo under 200 KB. Try a smaller image.');
}
