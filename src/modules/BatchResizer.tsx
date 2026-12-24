import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Download, Trash2 } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import type { LoadedImage } from '../types';
import {
  canvasToBlob,
  downloadBlob,
  loadImageFile,
  resizeCanvas,
  revokeUrlSafe,
} from '../utils/image';
import { getBaseName } from '../utils/textureTypes';

const PRESETS = [512, 1024, 2048, 4096];

type OutputFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export const BatchResizer: React.FC = () => {
  const [images, setImages] = useState<LoadedImage[]>([]);
  const [targetW, setTargetW] = useState(1024);
  const [targetH, setTargetH] = useState(1024);
  const [keepAspect, setKeepAspect] = useState(true);
  const [smoothing, setSmoothing] = useState(true);
  const [format, setFormat] = useState<OutputFormat>('image/png');
  const [quality, setQuality] = useState(0.92);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      images.forEach((img) => revokeUrlSafe(img.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    setBusy(true);
    try {
      const loaded: LoadedImage[] = [];
      for (const file of files) {
        loaded.push(await loadImageFile(file));
      }
      setImages((prev) => [...prev, ...loaded]);
    } finally {
      setBusy(false);
    }
  };

  const removeImage = (idx: number) => {
    setImages((prev) => {
      const img = prev[idx];
      if (img) revokeUrlSafe(img.url);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const computeDims = (origW: number, origH: number) => {
    if (!keepAspect) return { w: Math.max(1, targetW), h: Math.max(1, targetH) };
    const ratio = origW / origH;
    if (ratio >= 1) {
      return { w: Math.max(1, targetW), h: Math.max(1, Math.round(targetW / ratio)) };
    }
    return { w: Math.max(1, Math.round(targetH * ratio)), h: Math.max(1, targetH) };
  };

  const extFromFormat = (fmt: OutputFormat) =>
    fmt === 'image/jpeg' ? 'jpg' : fmt === 'image/webp' ? 'webp' : 'png';

  const processOne = async (img: LoadedImage) => {
    const { w, h } = computeDims(img.width, img.height);
    const resized = resizeCanvas(img.canvas, w, h, smoothing);
    const blob = await canvasToBlob(
      resized,
      format,
      format === 'image/png' ? undefined : quality
    );
    const filename = `${getBaseName(img.file.name)}_${w}x${h}.${extFromFormat(format)}`;
    return { blob, filename };
  };

  const handleDownloadOne = async (img: LoadedImage) => {
    setBusy(true);
    try {
      const { blob, filename } = await processOne(img);
      downloadBlob(blob, filename);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadZip = async () => {
    if (images.length === 0) return;
    setBusy(true);
    try {
      const zip = new JSZip();
      for (const img of images) {
        const { blob, filename } = await processOne(img);
        zip.file(filename, blob);
      }
      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, `resized_textures_${targetW}x${targetH}.zip`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <DropZone
            accept=".png,.jpg,.jpeg,.webp,.tga"
            multiple
            onFiles={handleFiles}
            title="Перетащите текстуры для ресайза"
            subtitle="Например, весь 4K PBR-сет"
            compact={images.length > 0}
          />
        </div>

        {images.length > 0 && (
          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Список файлов ({images.length})
            </h3>
            <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
              {images.map((img, i) => {
                const { w, h } = computeDims(img.width, img.height);
                return (
                  <div
                    key={`${img.file.name}-${i}`}
                    className="flex items-center gap-3 p-2.5 rounded-md bg-[#1e1e23] border border-[#32323a]"
                  >
                    <img
                      src={img.url}
                      alt={img.file.name}
                      className="h-10 w-10 rounded object-cover border border-[#3a3a44] bg-checker shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-200 truncate">
                        {img.file.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {img.width}×{img.height} →{' '}
                        <span className="text-orange-400 font-medium">
                          {w}×{h}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDownloadOne(img)}
                      disabled={busy}
                      className="p-1.5 text-zinc-400 hover:text-orange-400"
                      title="Скачать"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => removeImage(i)}
                      className="p-1.5 text-zinc-500 hover:text-red-400"
                      title="Удалить"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-4 h-fit">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Параметры ресайза
        </h3>

        <div className="space-y-1.5">
          <span className="text-xs text-zinc-400">Пресеты</span>
          <div className="grid grid-cols-4 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => {
                  setTargetW(p);
                  setTargetH(p);
                }}
                className={`py-1.5 rounded text-xs border transition-colors ${
                  targetW === p && targetH === p
                    ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                    : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-xs text-zinc-400">Ширина (px)</span>
            <input
              type="number"
              min={1}
              max={8192}
              value={targetW}
              onChange={(e) => setTargetW(Number(e.target.value) || 1)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-zinc-400">Высота (px)</span>
            <input
              type="number"
              min={1}
              max={8192}
              value={targetH}
              onChange={(e) => setTargetH(Number(e.target.value) || 1)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={keepAspect}
            onChange={(e) => setKeepAspect(e.target.checked)}
            className="accent-orange-500"
          />
          <span className="text-xs text-zinc-300">Сохранять пропорции</span>
        </label>

        <div className="space-y-1.5">
          <span className="text-xs text-zinc-400">Сглаживание</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => setSmoothing(true)}
              className={`py-1.5 rounded text-xs border ${
                smoothing
                  ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                  : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-400'
              }`}
            >
              Высокое
            </button>
            <button
              onClick={() => setSmoothing(false)}
              className={`py-1.5 rounded text-xs border ${
                !smoothing
                  ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                  : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-400'
              }`}
            >
              Пиксель-арт
            </button>
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-xs text-zinc-400">Формат</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as OutputFormat)}
            className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
          >
            <option value="image/png">PNG</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/webp">WebP</option>
          </select>
        </label>

        {format !== 'image/png' && (
          <label className="block space-y-1">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Качество</span>
              <span>{Math.round(quality * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.01}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full"
            />
          </label>
        )}

        <button
          onClick={handleDownloadZip}
          disabled={busy || images.length === 0}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
        >
          <Download className="h-4 w-4" />
          {busy ? 'Обработка...' : `Скачать ZIP (${images.length})`}
        </button>
      </div>
    </div>
  );
};
