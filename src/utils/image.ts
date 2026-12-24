import type { LoadedImage } from '../types';
import { getExtension } from './textureTypes';

/**
 * Simple TGA decoder (supports uncompressed & RLE true-color 24/32-bit and grayscale 8-bit).
 */
function decodeTga(buffer: ArrayBuffer): HTMLCanvasElement {
  const data = new Uint8Array(buffer);
  if (data.length < 18) throw new Error('Invalid TGA file');

  const idLength = data[0];
  const colorMapType = data[1];
  const imageType = data[2];
  const width = data[12] | (data[13] << 8);
  const height = data[14] | (data[15] << 8);
  const bpp = data[16];
  const descriptor = data[17];
  const originTop = (descriptor & 0x20) !== 0;

  if (colorMapType !== 0) {
    throw new Error('Color-mapped TGA files are not supported');
  }
  if (![2, 3, 10, 11].includes(imageType)) {
    throw new Error(`Unsupported TGA image type: ${imageType}`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const out = imgData.data;

  const bytesPerPixel = bpp / 8;
  const isRle = imageType === 10 || imageType === 11;
  const isGray = imageType === 3 || imageType === 11;
  let offset = 18 + idLength;

  const totalPixels = width * height;
  let pixelIndex = 0;

  const writePixel = (idx: number, src: Uint8Array, pos: number) => {
    const x = idx % width;
    const yRaw = Math.floor(idx / width);
    const y = originTop ? yRaw : height - 1 - yRaw;
    const dst = (y * width + x) * 4;
    if (isGray) {
      const v = src[pos];
      out[dst] = v;
      out[dst + 1] = v;
      out[dst + 2] = v;
      out[dst + 3] = bytesPerPixel === 2 ? src[pos + 1] : 255;
    } else {
      out[dst] = src[pos + 2];
      out[dst + 1] = src[pos + 1];
      out[dst + 2] = src[pos];
      out[dst + 3] = bytesPerPixel === 4 ? src[pos + 3] : 255;
    }
  };

  if (!isRle) {
    for (let i = 0; i < totalPixels; i++) {
      writePixel(i, data, offset);
      offset += bytesPerPixel;
    }
  } else {
    while (pixelIndex < totalPixels && offset < data.length) {
      const header = data[offset++];
      const count = (header & 0x7f) + 1;
      if (header & 0x80) {
        for (let i = 0; i < count && pixelIndex < totalPixels; i++) {
          writePixel(pixelIndex++, data, offset);
        }
        offset += bytesPerPixel;
      } else {
        for (let i = 0; i < count && pixelIndex < totalPixels; i++) {
          writePixel(pixelIndex++, data, offset);
          offset += bytesPerPixel;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function loadImageFile(file: File): Promise<LoadedImage> {
  const ext = getExtension(file.name);
  if (ext === 'tga') {
    const buffer = await file.arrayBuffer();
    const canvas = decodeTga(buffer);
    const blob = await canvasToBlob(canvas, 'image/png');
    const url = URL.createObjectURL(blob);
    return { file, url, width: canvas.width, height: canvas.height, canvas };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${file.name}`));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return { file, url, width: img.naturalWidth, height: img.naturalHeight, canvas };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/png',
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось экспортировать изображение из Canvas'));
      },
      mimeType,
      quality
    );
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function resizeCanvas(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  smoothing = true
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = smoothing;
  if (smoothing) {
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function revokeUrlSafe(url?: string | null): void {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}
