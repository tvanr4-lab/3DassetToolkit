import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Download } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import type { LoadedImage } from '../types';
import {
  canvasToBlob,
  downloadBlob,
  loadImageFile,
  resizeCanvas,
  revokeUrlSafe,
} from '../utils/image';
import { blurGrayscale } from '../utils/pbr';
import { getBaseName } from '../utils/textureTypes';

interface Params {
  heightContrast: number;
  heightBrightness: number;
  heightInvert: boolean;
  heightBlur: number;
  normalStrength: number;
  normalInvertX: boolean;
  normalInvertY: boolean;
  normalFormat: 'GL' | 'DX';
  roughMin: number;
  roughMax: number;
  roughContrast: number;
  roughInvert: boolean;
  metalThreshold: number;
  metalSoftness: number;
  metalInvert: boolean;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function generateMapsFromCanvas(source: HTMLCanvasElement, p: Params) {
  const w = source.width;
  const h = source.height;
  const srcData = source.getContext('2d')!.getImageData(0, 0, w, h).data;
  const total = w * h;

  // 1. Height (raw grayscale -> contrast/brightness/invert -> blur)
  let heightArr = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    let g = (0.299 * srcData[idx] + 0.587 * srcData[idx + 1] + 0.114 * srcData[idx + 2]) / 255;
    g = (g - 0.5) * p.heightContrast + 0.5 + p.heightBrightness;
    g = clamp01(g);
    if (p.heightInvert) g = 1 - g;
    heightArr[i] = g;
  }
  if (p.heightBlur > 0) {
    heightArr = blurGrayscale(heightArr, w, h, p.heightBlur);
  }

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = w;
  heightCanvas.height = h;
  const hImg = heightCanvas.getContext('2d')!.createImageData(w, h);
  for (let i = 0; i < total; i++) {
    const v = Math.round(clamp01(heightArr[i]) * 255);
    const idx = i * 4;
    hImg.data[idx] = v;
    hImg.data[idx + 1] = v;
    hImg.data[idx + 2] = v;
    hImg.data[idx + 3] = 255;
  }
  heightCanvas.getContext('2d')!.putImageData(hImg, 0, 0);

  // 2. Normal (3x3 Sobel operator)
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nImg = normalCanvas.getContext('2d')!.createImageData(w, h);
  const sampleH = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heightArr[wy * w + wx];
  };
  const flipX = p.normalInvertX ? -1 : 1;
  const flipY = (p.normalFormat === 'DX' ? -1 : 1) * (p.normalInvertY ? -1 : 1);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * p.normalStrength * flipX;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * p.normalStrength * flipY;
      const dz = 1.0;

      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  normalCanvas.getContext('2d')!.putImageData(nImg, 0, 0);

  // 3. Roughness
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rImg = roughCanvas.getContext('2d')!.createImageData(w, h);
  for (let i = 0; i < total; i++) {
    let v = (heightArr[i] - 0.5) * p.roughContrast + 0.5;
    v = clamp01(v);
    if (p.roughInvert) v = 1 - v;
    const mapped = p.roughMin + v * (p.roughMax - p.roughMin);
    const byte = Math.round(clamp01(mapped) * 255);
    const idx = i * 4;
    rImg.data[idx] = byte;
    rImg.data[idx + 1] = byte;
    rImg.data[idx + 2] = byte;
    rImg.data[idx + 3] = 255;
  }
  roughCanvas.getContext('2d')!.putImageData(rImg, 0, 0);

  // 4. Metallic (based on luminance + saturation)
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = w;
  metalCanvas.height = h;
  const mImg = metalCanvas.getContext('2d')!.createImageData(w, h);
  const soft = Math.max(0.01, p.metalSoftness);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = srcData[idx] / 255;
    const g = srcData[idx + 1] / 255;
    const b = srcData[idx + 2] / 255;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Higher luminance & lower saturation tend to indicate bare metal
    const score = lum * (1 - sat * 0.6);
    let m = clamp01((score - (p.metalThreshold - soft)) / (2 * soft));
    if (p.metalInvert) m = 1 - m;
    const byte = Math.round(m * 255);
    mImg.data[idx] = byte;
    mImg.data[idx + 1] = byte;
    mImg.data[idx + 2] = byte;
    mImg.data[idx + 3] = 255;
  }
  metalCanvas.getContext('2d')!.putImageData(mImg, 0, 0);

  return { heightCanvas, normalCanvas, roughCanvas, metalCanvas };
}

export const AlbedoToPbr: React.FC = () => {
  const [source, setSource] = useState<LoadedImage | null>(null);
  const [previewSrc, setPreviewSrc] = useState<HTMLCanvasElement | null>(null);
  const [params, setParams] = useState<Params>({
    heightContrast: 1.1,
    heightBrightness: 0,
    heightInvert: false,
    heightBlur: 0,
    normalStrength: 2.5,
    normalInvertX: false,
    normalInvertY: false,
    normalFormat: 'GL',
    roughMin: 0.2,
    roughMax: 0.85,
    roughContrast: 1.0,
    roughInvert: false,
    metalThreshold: 0.6,
    metalSoftness: 0.15,
    metalInvert: false,
  });
  const [busy, setBusy] = useState(false);

  const heightRef = useRef<HTMLCanvasElement>(null);
  const normalRef = useRef<HTMLCanvasElement>(null);
  const roughRef = useRef<HTMLCanvasElement>(null);
  const metalRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (source) revokeUrlSafe(source.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const loaded = await loadImageFile(file);
    if (source) revokeUrlSafe(source.url);
    setSource(loaded);
    const maxPreview = 512;
    if (loaded.width > maxPreview || loaded.height > maxPreview) {
      const ratio = Math.min(maxPreview / loaded.width, maxPreview / loaded.height);
      setPreviewSrc(
        resizeCanvas(
          loaded.canvas,
          Math.max(1, Math.round(loaded.width * ratio)),
          Math.max(1, Math.round(loaded.height * ratio)),
          true
        )
      );
    } else {
      setPreviewSrc(loaded.canvas);
    }
  };

  useEffect(() => {
    if (!previewSrc) return;
    const { heightCanvas, normalCanvas, roughCanvas, metalCanvas } = generateMapsFromCanvas(
      previewSrc,
      params
    );
    const draw = (target: HTMLCanvasElement | null, src: HTMLCanvasElement) => {
      if (!target) return;
      target.width = src.width;
      target.height = src.height;
      target.getContext('2d')!.drawImage(src, 0, 0);
    };
    draw(heightRef.current, heightCanvas);
    draw(normalRef.current, normalCanvas);
    draw(roughRef.current, roughCanvas);
    draw(metalRef.current, metalCanvas);
  }, [previewSrc, params]);

  const exportOne = async (kind: 'height' | 'normal' | 'roughness' | 'metallic') => {
    if (!source) return;
    setBusy(true);
    try {
      const maps = generateMapsFromCanvas(source.canvas, params);
      const canvas =
        kind === 'height'
          ? maps.heightCanvas
          : kind === 'normal'
            ? maps.normalCanvas
            : kind === 'roughness'
              ? maps.roughCanvas
              : maps.metalCanvas;
      const blob = await canvasToBlob(canvas, 'image/png');
      downloadBlob(blob, `${getBaseName(source.file.name)}_${kind}.png`);
    } finally {
      setBusy(false);
    }
  };

  const exportAllZip = async () => {
    if (!source) return;
    setBusy(true);
    try {
      const maps = generateMapsFromCanvas(source.canvas, params);
      const base = getBaseName(source.file.name);
      const zip = new JSZip();
      zip.file(`${base}_height.png`, await canvasToBlob(maps.heightCanvas, 'image/png'));
      zip.file(
        `${base}_normal_${params.normalFormat}.png`,
        await canvasToBlob(maps.normalCanvas, 'image/png')
      );
      zip.file(`${base}_roughness.png`, await canvasToBlob(maps.roughCanvas, 'image/png'));
      zip.file(`${base}_metallic.png`, await canvasToBlob(maps.metalCanvas, 'image/png'));
      downloadBlob(await zip.generateAsync({ type: 'blob' }), `${base}_pbr_maps.zip`);
    } finally {
      setBusy(false);
    }
  };

  const update = <K extends keyof Params>(key: K, val: Params[K]) => {
    setParams((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4">
          <DropZone
            accept=".png,.jpg,.jpeg,.webp,.tga"
            onFiles={handleFiles}
            title={source ? `${source.file.name} (${source.width}×${source.height})` : 'Перетащите Albedo текстуру'}
            subtitle="Превью считается в реальном времени, экспорт — в полном разрешении"
            compact={!!source}
          />
        </div>

        {source && (
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Height (Displacement)', ref: heightRef, kind: 'height' as const },
              { label: `Normal (${params.normalFormat})`, ref: normalRef, kind: 'normal' as const },
              { label: 'Roughness', ref: roughRef, kind: 'roughness' as const },
              { label: 'Metallic', ref: metalRef, kind: 'metallic' as const },
            ].map((card) => (
              <div
                key={card.kind}
                className="bg-[#242429] border border-[#35353d] rounded-lg p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-200">{card.label}</span>
                  <button
                    onClick={() => exportOne(card.kind)}
                    disabled={busy}
                    className="p-1 text-zinc-400 hover:text-orange-400"
                    title="Скачать PNG в полном разрешении"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="aspect-square bg-[#1a1a1e] border border-[#32323a] rounded overflow-hidden flex items-center justify-center">
                  <canvas ref={card.ref} className="max-w-full max-h-full object-contain" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-4 h-fit">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Параметры карт
          </h3>
          <button
            onClick={exportAllZip}
            disabled={!source || busy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" />
            ZIP
          </button>
        </div>

        {/* Height */}
        <div className="space-y-2 pt-1 border-t border-[#32323a]">
          <div className="text-xs font-semibold text-orange-300">Height</div>
          <label className="block text-[11px] text-zinc-400">
            Контраст: {params.heightContrast.toFixed(2)}
            <input type="range" min={0.2} max={3} step={0.05} value={params.heightContrast} onChange={(e) => update('heightContrast', Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Яркость: {params.heightBrightness.toFixed(2)}
            <input type="range" min={-0.5} max={0.5} step={0.02} value={params.heightBrightness} onChange={(e) => update('heightBrightness', Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Размытие (Blur): {params.heightBlur} px
            <input type="range" min={0} max={8} step={1} value={params.heightBlur} onChange={(e) => update('heightBlur', Number(e.target.value))} className="w-full" />
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input type="checkbox" checked={params.heightInvert} onChange={(e) => update('heightInvert', e.target.checked)} className="accent-orange-500" />
            Инверсия
          </label>
        </div>

        {/* Normal */}
        <div className="space-y-2 pt-2 border-t border-[#32323a]">
          <div className="text-xs font-semibold text-orange-300">Normal</div>
          <label className="block text-[11px] text-zinc-400">
            Сила (Strength): {params.normalStrength.toFixed(1)}
            <input type="range" min={0.2} max={10} step={0.1} value={params.normalStrength} onChange={(e) => update('normalStrength', Number(e.target.value))} className="w-full" />
          </label>
          <div className="flex gap-2">
            {(['GL', 'DX'] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => update('normalFormat', fmt)}
                className={`flex-1 py-1 rounded text-xs border ${
                  params.normalFormat === fmt
                    ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                    : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-400'
                }`}
              >
                {fmt === 'GL' ? 'OpenGL' : 'DirectX'}
              </button>
            ))}
          </div>
          <div className="flex gap-4 text-xs text-zinc-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={params.normalInvertX} onChange={(e) => update('normalInvertX', e.target.checked)} className="accent-orange-500" />
              Inv X
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={params.normalInvertY} onChange={(e) => update('normalInvertY', e.target.checked)} className="accent-orange-500" />
              Inv Y
            </label>
          </div>
        </div>

        {/* Roughness */}
        <div className="space-y-2 pt-2 border-t border-[#32323a]">
          <div className="text-xs font-semibold text-orange-300">Roughness</div>
          <label className="block text-[11px] text-zinc-400">
            Min: {params.roughMin.toFixed(2)}
            <input type="range" min={0} max={1} step={0.02} value={params.roughMin} onChange={(e) => update('roughMin', Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Max: {params.roughMax.toFixed(2)}
            <input type="range" min={0} max={1} step={0.02} value={params.roughMax} onChange={(e) => update('roughMax', Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Контраст: {params.roughContrast.toFixed(2)}
            <input type="range" min={0.2} max={3} step={0.05} value={params.roughContrast} onChange={(e) => update('roughContrast', Number(e.target.value))} className="w-full" />
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input type="checkbox" checked={params.roughInvert} onChange={(e) => update('roughInvert', e.target.checked)} className="accent-orange-500" />
            Инверсия
          </label>
        </div>

        {/* Metallic */}
        <div className="space-y-2 pt-2 border-t border-[#32323a]">
          <div className="text-xs font-semibold text-orange-300">Metallic</div>
          <label className="block text-[11px] text-zinc-400">
            Порог (Threshold): {params.metalThreshold.toFixed(2)}
            <input type="range" min={0} max={1} step={0.02} value={params.metalThreshold} onChange={(e) => update('metalThreshold', Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Мягкость: {params.metalSoftness.toFixed(2)}
            <input type="range" min={0.01} max={0.5} step={0.01} value={params.metalSoftness} onChange={(e) => update('metalSoftness', Number(e.target.value))} className="w-full" />
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input type="checkbox" checked={params.metalInvert} onChange={(e) => update('metalInvert', e.target.checked)} className="accent-orange-500" />
            Инверсия
          </label>
        </div>
      </div>
    </div>
  );
};
