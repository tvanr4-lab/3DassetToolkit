import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Download, Layers, X } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import type { LoadedImage } from '../types';
import {
  canvasToBlob,
  downloadBlob,
  loadImageFile,
  resizeCanvas,
  revokeUrlSafe,
} from '../utils/image';
import { extractChannelPreview } from '../utils/pbr';

type InputSlot =
  | 'BaseColor'
  | 'Metallic'
  | 'Roughness'
  | 'Smoothness'
  | 'Specular'
  | 'Normal'
  | 'AO'
  | 'Opacity'
  | 'DetailMask';

const INPUT_SLOTS: Array<{ id: InputSlot; label: string }> = [
  { id: 'BaseColor', label: 'BaseColor / Albedo' },
  { id: 'Metallic', label: 'Metallic' },
  { id: 'Roughness', label: 'Roughness' },
  { id: 'Smoothness', label: 'Smoothness / Gloss' },
  { id: 'Specular', label: 'Specular' },
  { id: 'Normal', label: 'Normal (OpenGL)' },
  { id: 'AO', label: 'AO' },
  { id: 'Opacity', label: 'Opacity / Alpha' },
  { id: 'DetailMask', label: 'DetailMask' },
];

type PresetId =
  | 'metal-rough'
  | 'spec-gloss'
  | 'unity-builtin'
  | 'unity-urp'
  | 'unity-hdrp';

const PRESETS: Array<{ id: PresetId; label: string; desc: string }> = [
  {
    id: 'metal-rough',
    label: 'PBR Metallic / Roughness',
    desc: 'BaseColor, Metallic, Roughness, Normal_GL, AO',
  },
  {
    id: 'spec-gloss',
    label: 'PBR Specular / Glossiness',
    desc: 'Diffuse, Specular, Glossiness, Normal_GL',
  },
  {
    id: 'unity-builtin',
    label: 'Unity Built-in (Standard)',
    desc: 'Albedo (RGBA), MetallicSmoothness (RGB=M, A=S), Normal, AO',
  },
  {
    id: 'unity-urp',
    label: 'Unity URP (Lit - Metallic)',
    desc: 'BaseMap (RGBA), MetallicMap (RGB=M, A=S), Normal, Occlusion',
  },
  {
    id: 'unity-hdrp',
    label: 'Unity HDRP (Lit)',
    desc: 'BaseMap (RGBA), MaskMap (R=M, G=AO, B=Detail, A=S), Normal',
  },
];

interface GeneratedMap {
  name: string;
  canvas: HTMLCanvasElement;
  previewUrl: string;
  hasChannels?: boolean;
}

function getResizedPixels(
  img: LoadedImage | undefined,
  w: number,
  h: number
): Uint8ClampedArray | null {
  if (!img) return null;
  const c =
    img.width === w && img.height === h ? img.canvas : resizeCanvas(img.canvas, w, h, true);
  return c.getContext('2d')!.getImageData(0, 0, w, h).data;
}

function makeCanvas(w: number, h: number, data: Uint8ClampedArray): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
  return c;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export const PbrConverter: React.FC = () => {
  const [slots, setSlots] = useState<Partial<Record<InputSlot, LoadedImage>>>({});
  const [preset, setPreset] = useState<PresetId>('unity-hdrp');
  const [baseName, setBaseName] = useState('material');
  const [outputs, setOutputs] = useState<GeneratedMap[]>([]);
  const [channelView, setChannelView] = useState<Record<string, 'rgba' | 'r' | 'g' | 'b' | 'a'>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      Object.values(slots).forEach((s) => s && revokeUrlSafe(s.url));
      outputs.forEach((o) => revokeUrlSafe(o.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSlotFile = async (slot: InputSlot, files: File[]) => {
    const file = files[0];
    if (!file) return;
    const loaded = await loadImageFile(file);
    setSlots((prev) => {
      if (prev[slot]) revokeUrlSafe(prev[slot]!.url);
      return { ...prev, [slot]: loaded };
    });
  };

  const clearSlot = (slot: InputSlot) => {
    setSlots((prev) => {
      if (prev[slot]) revokeUrlSafe(prev[slot]!.url);
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const generate = async () => {
    const loadedList = Object.values(slots).filter(Boolean) as LoadedImage[];
    if (loadedList.length === 0) return;

    setBusy(true);
    try {
      // Determine target resolution (largest loaded map)
      let w = 1;
      let h = 1;
      for (const img of loadedList) {
        if (img.width * img.height > w * h) {
          w = img.width;
          h = img.height;
        }
      }

      const len = w * h * 4;
      const base = getResizedPixels(slots.BaseColor, w, h);
      const met = getResizedPixels(slots.Metallic, w, h);
      const rough = getResizedPixels(slots.Roughness, w, h);
      const smooth = getResizedPixels(slots.Smoothness, w, h);
      const spec = getResizedPixels(slots.Specular, w, h);
      const norm = getResizedPixels(slots.Normal, w, h);
      const ao = getResizedPixels(slots.AO, w, h);
      const opac = getResizedPixels(slots.Opacity, w, h);
      const detail = getResizedPixels(slots.DetailMask, w, h);

      // Derived Metallic / Roughness / Smoothness
      const getMetal = (i: number) => {
        if (met) return met[i];
        if (spec) {
          const avg = (spec[i] + spec[i + 1] + spec[i + 2]) / 3;
          return avg > 60 ? clamp255(((avg - 60) / (255 - 60)) * 255) : 0;
        }
        return 0;
      };
      const getRough = (i: number) => {
        if (rough) return rough[i];
        if (smooth) return 255 - smooth[i];
        return 128;
      };
      const getSmooth = (i: number) => 255 - getRough(i);
      const getAO = (i: number) => (ao ? ao[i] : 255);
      const getDetail = (i: number) => (detail ? detail[i] : 0);
      const getAlpha = (i: number) => (opac ? opac[i] : base ? base[i + 3] : 255);

      const newMaps: Array<{ name: string; canvas: HTMLCanvasElement; hasChannels?: boolean }> = [];

      const buildBaseWithAlpha = (suffix: string) => {
        const out = new Uint8ClampedArray(len);
        for (let i = 0; i < len; i += 4) {
          out[i] = base ? base[i] : 180;
          out[i + 1] = base ? base[i + 1] : 180;
          out[i + 2] = base ? base[i + 2] : 180;
          out[i + 3] = getAlpha(i);
        }
        newMaps.push({ name: `${baseName}_${suffix}.png`, canvas: makeCanvas(w, h, out) });
      };

      const buildNormal = (suffix: string) => {
        const out = new Uint8ClampedArray(len);
        for (let i = 0; i < len; i += 4) {
          out[i] = norm ? norm[i] : 128;
          out[i + 1] = norm ? norm[i + 1] : 128;
          out[i + 2] = norm ? norm[i + 2] : 255;
          out[i + 3] = 255;
        }
        newMaps.push({ name: `${baseName}_${suffix}.png`, canvas: makeCanvas(w, h, out) });
      };

      const buildGray = (suffix: string, fn: (i: number) => number) => {
        const out = new Uint8ClampedArray(len);
        for (let i = 0; i < len; i += 4) {
          const v = fn(i);
          out[i] = v;
          out[i + 1] = v;
          out[i + 2] = v;
          out[i + 3] = 255;
        }
        newMaps.push({ name: `${baseName}_${suffix}.png`, canvas: makeCanvas(w, h, out) });
      };

      if (preset === 'metal-rough') {
        buildBaseWithAlpha('BaseColor');
        buildGray('Metallic', getMetal);
        buildGray('Roughness', getRough);
        buildNormal('Normal_GL');
        buildGray('AO', getAO);
      } else if (preset === 'spec-gloss') {
        const diffOut = new Uint8ClampedArray(len);
        const specOut = new Uint8ClampedArray(len);
        const F0 = 10;
        for (let i = 0; i < len; i += 4) {
          const m = getMetal(i) / 255;
          const r = base ? base[i] : 180;
          const g = base ? base[i + 1] : 180;
          const b = base ? base[i + 2] : 180;
          diffOut[i] = clamp255(r * (1 - m));
          diffOut[i + 1] = clamp255(g * (1 - m));
          diffOut[i + 2] = clamp255(b * (1 - m));
          diffOut[i + 3] = getAlpha(i);

          specOut[i] = clamp255(F0 + (r - F0) * m);
          specOut[i + 1] = clamp255(F0 + (g - F0) * m);
          specOut[i + 2] = clamp255(F0 + (b - F0) * m);
          specOut[i + 3] = 255;
        }
        newMaps.push({ name: `${baseName}_Diffuse.png`, canvas: makeCanvas(w, h, diffOut) });
        newMaps.push({ name: `${baseName}_Specular.png`, canvas: makeCanvas(w, h, specOut) });
        buildGray('Glossiness', getSmooth);
        buildNormal('Normal_GL');
      } else if (preset === 'unity-builtin' || preset === 'unity-urp') {
        buildBaseWithAlpha(preset === 'unity-builtin' ? 'Albedo' : 'BaseMap');
        const msOut = new Uint8ClampedArray(len);
        for (let i = 0; i < len; i += 4) {
          const m = getMetal(i);
          msOut[i] = m;
          msOut[i + 1] = m;
          msOut[i + 2] = m;
          msOut[i + 3] = getSmooth(i);
        }
        newMaps.push({
          name: `${baseName}_${preset === 'unity-builtin' ? 'MetallicSmoothness' : 'MetallicMap'}.png`,
          canvas: makeCanvas(w, h, msOut),
          hasChannels: true,
        });
        buildNormal('Normal');
        buildGray(preset === 'unity-builtin' ? 'AO' : 'Occlusion', getAO);
      } else if (preset === 'unity-hdrp') {
        buildBaseWithAlpha('BaseMap');
        const maskOut = new Uint8ClampedArray(len);
        for (let i = 0; i < len; i += 4) {
          maskOut[i] = getMetal(i);
          maskOut[i + 1] = getAO(i);
          maskOut[i + 2] = getDetail(i);
          maskOut[i + 3] = getSmooth(i);
        }
        newMaps.push({
          name: `${baseName}_MaskMap.png`,
          canvas: makeCanvas(w, h, maskOut),
          hasChannels: true,
        });
        buildNormal('Normal');
      }

      // Revoke old previews
      outputs.forEach((o) => revokeUrlSafe(o.previewUrl));

      const built: GeneratedMap[] = [];
      for (const m of newMaps) {
        const blob = await canvasToBlob(m.canvas, 'image/png');
        built.push({
          name: m.name,
          canvas: m.canvas,
          previewUrl: URL.createObjectURL(blob),
          hasChannels: m.hasChannels,
        });
      }
      setOutputs(built);
      setChannelView({});
    } finally {
      setBusy(false);
    }
  };

  const downloadZip = async () => {
    if (outputs.length === 0) return;
    setBusy(true);
    try {
      const zip = new JSZip();
      for (const out of outputs) {
        const blob = await canvasToBlob(out.canvas, 'image/png');
        zip.file(out.name, blob);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `${baseName || 'material'}_${preset}.zip`);
    } finally {
      setBusy(false);
    }
  };

  const getPreviewDataUrl = (out: GeneratedMap): string => {
    const ch = channelView[out.name] ?? 'rgba';
    if (ch === 'rgba') return out.previewUrl;
    return extractChannelPreview(out.canvas, ch).toDataURL('image/png');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-orange-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Входные слоты текстур
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={baseName}
              onChange={(e) => setBaseName(e.target.value)}
              placeholder="Базовое имя"
              className="w-36 bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            />
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as PresetId)}
              className="bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              onClick={generate}
              disabled={busy || Object.keys(slots).length === 0}
              className="px-4 py-1.5 rounded bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
            >
              {busy ? 'Конвертация...' : 'Сгенерировать'}
            </button>
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          {PRESETS.find((p) => p.id === preset)?.desc}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
          {INPUT_SLOTS.map(({ id, label }) => {
            const loaded = slots[id];
            return (
              <div
                key={id}
                className="bg-[#1e1e23] border border-[#32323a] rounded-md p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-zinc-300 truncate">{label}</span>
                  {loaded && (
                    <button
                      onClick={() => clearSlot(id)}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                {loaded ? (
                  <div className="relative h-20 rounded overflow-hidden bg-checker border border-[#3a3a44]">
                    <img
                      src={loaded.url}
                      alt={label}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute bottom-1 right-1 px-1 rounded bg-black/75 text-[10px] text-zinc-300">
                      {loaded.width}×{loaded.height}
                    </span>
                  </div>
                ) : (
                  <DropZone
                    accept=".png,.jpg,.jpeg,.webp,.tga"
                    onFiles={(files) => handleSlotFile(id, files)}
                    title="Загрузить"
                    compact
                    className="h-20"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {outputs.length > 0 && (
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Сгенерированные карты ({outputs.length})
            </h3>
            <button
              onClick={downloadZip}
              disabled={busy}
              className="flex items-center gap-2 px-3 py-1.5 rounded bg-orange-500 hover:bg-orange-600 text-xs font-semibold text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Скачать ZIP
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {outputs.map((out) => (
              <div
                key={out.name}
                className="bg-[#1e1e23] border border-[#32323a] rounded-md p-2.5 space-y-2"
              >
                <div className="text-xs font-medium text-zinc-200 truncate">{out.name}</div>
                <div className="aspect-square rounded overflow-hidden bg-checker border border-[#3a3a44]">
                  <img
                    src={getPreviewDataUrl(out)}
                    alt={out.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                {out.hasChannels && (
                  <div className="flex gap-1">
                    {(['rgba', 'r', 'g', 'b', 'a'] as const).map((ch) => (
                      <button
                        key={ch}
                        onClick={() =>
                          setChannelView((prev) => ({ ...prev, [out.name]: ch }))
                        }
                        className={`flex-1 py-0.5 rounded text-[10px] uppercase border ${
                          (channelView[out.name] ?? 'rgba') === ch
                            ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                            : 'bg-[#25252c] border-[#3a3a44] text-zinc-400'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
