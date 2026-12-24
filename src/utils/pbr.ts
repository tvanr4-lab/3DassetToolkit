/**
 * Invert the Green channel of a normal map (OpenGL <-> DirectX).
 * Strictly modifies only G = 255 - G; R, B, A remain untouched.
 */
export function invertNormalGreenChannel(source: HTMLCanvasElement): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 1] = 255 - d[i + 1];
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Extract a single RGBA channel ('r'|'g'|'b'|'a') as a grayscale preview canvas.
 */
export function extractChannelPreview(
  source: HTMLCanvasElement,
  channel: 'rgba' | 'r' | 'g' | 'b' | 'a'
): HTMLCanvasElement {
  if (channel === 'rgba') return source;
  const w = source.width;
  const h = source.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const srcCtx = source.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h);
  const outData = ctx.createImageData(w, h);
  const s = srcData.data;
  const o = outData.data;
  const idx = channel === 'r' ? 0 : channel === 'g' ? 1 : channel === 'b' ? 2 : 3;

  for (let i = 0; i < s.length; i += 4) {
    const v = s[i + idx];
    o[i] = v;
    o[i + 1] = v;
    o[i + 2] = v;
    o[i + 3] = 255;
  }
  ctx.putImageData(outData, 0, 0);
  return out;
}

/**
 * Fast box-blur (multiple passes approximate Gaussian blur) for grayscale float array.
 */
export function blurGrayscale(
  src: Float32Array,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return src;

  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const win = r * 2 + 1;

  // Horizontal pass (wrapping for tileable friendly results)
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const x = (k + w) % w;
      sum += src[row + x];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      const outX = (x - r + w) % w;
      const inX = (x + r + 1) % w;
      sum += src[row + inX] - src[row + outX];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const y = (k + h) % h;
      sum += tmp[y * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / win;
      const outY = (y - r + h) % h;
      const inY = (y + r + 1) % h;
      sum += tmp[inY * w + x] - tmp[outY * w + x];
    }
  }

  return dst;
}

/**
 * Draw a tile into an atlas canvas with edge dilation/bleeding padding
 * to prevent mipmap seams.
 */
export function drawTileWithBleed(
  ctx: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  padding: number
): void {
  const p = Math.max(0, Math.round(padding));
  const sw = tile.width;
  const sh = tile.height;

  // Draw center tile
  ctx.drawImage(tile, 0, 0, sw, sh, dx, dy, dw, dh);

  if (p === 0) return;

  // Top & Bottom edges
  ctx.drawImage(tile, 0, 0, sw, 1, dx, dy - p, dw, p);
  ctx.drawImage(tile, 0, sh - 1, sw, 1, dx, dy + dh, dw, p);

  // Left & Right edges
  ctx.drawImage(tile, 0, 0, 1, sh, dx - p, dy, p, dh);
  ctx.drawImage(tile, sw - 1, 0, 1, sh, dx + dw, dy, p, dh);

  // 4 Corners
  ctx.drawImage(tile, 0, 0, 1, 1, dx - p, dy - p, p, p);
  ctx.drawImage(tile, sw - 1, 0, 1, 1, dx + dw, dy - p, p, p);
  ctx.drawImage(tile, 0, sh - 1, 1, 1, dx - p, dy + dh, p, p);
  ctx.drawImage(tile, sw - 1, sh - 1, 1, 1, dx + dw, dy + dh, p, p);
}
