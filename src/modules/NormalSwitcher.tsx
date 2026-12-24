import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Download, Trash2, ArrowLeftRight } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import {
  canvasToBlob,
  downloadBlob,
  loadImageFile,
  revokeUrlSafe,
} from '../utils/image';
import { invertNormalGreenChannel } from '../utils/pbr';
import { getBaseName } from '../utils/textureTypes';

interface NormalItem {
  id: string;
  originalName: string;
  beforeUrl: string;
  afterUrl: string;
  afterCanvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export const NormalSwitcher: React.FC = () => {
  const [items, setItems] = useState<NormalItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [suffix, setSuffix] = useState('_DX');
  const [keepOriginalName, setKeepOriginalName] = useState(false);
  const [sliderPos, setSliderPos] = useState(50);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      items.forEach((it) => {
        revokeUrlSafe(it.beforeUrl);
        revokeUrlSafe(it.afterUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    setBusy(true);
    try {
      const added: NormalItem[] = [];
      for (const file of files) {
        const loaded = await loadImageFile(file);
        const afterCanvas = invertNormalGreenChannel(loaded.canvas);
        const afterBlob = await canvasToBlob(afterCanvas, 'image/png');
        const afterUrl = URL.createObjectURL(afterBlob);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          originalName: file.name,
          beforeUrl: loaded.url,
          afterUrl,
          afterCanvas,
          width: loaded.width,
          height: loaded.height,
        });
      }
      setItems((prev) => [...prev, ...added]);
      if (!selectedId && added.length > 0) {
        setSelectedId(added[0].id);
      }
    } finally {
      setBusy(false);
    }
  };

  const getOutputName = (originalName: string) => {
    const base = getBaseName(originalName);
    if (keepOriginalName) return `${base}.png`;
    return `${base}${suffix}.png`;
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const item = prev.find((i) => i.id === id);
      if (item) {
        revokeUrlSafe(item.beforeUrl);
        revokeUrlSafe(item.afterUrl);
      }
      const next = prev.filter((i) => i.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
  };

  const downloadOne = async (item: NormalItem) => {
    const blob = await canvasToBlob(item.afterCanvas, 'image/png');
    downloadBlob(blob, getOutputName(item.originalName));
  };

  const downloadAllZip = async () => {
    if (items.length === 0) return;
    setBusy(true);
    try {
      const zip = new JSZip();
      for (const item of items) {
        const blob = await canvasToBlob(item.afterCanvas, 'image/png');
        zip.file(getOutputName(item.originalName), blob);
      }
      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, 'normals_converted.zip');
    } finally {
      setBusy(false);
    }
  };

  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Инверсия зелёного канала (G = 255 - G)
            </h3>
            {items.length > 0 && (
              <span className="text-xs text-zinc-500">Загружено: {items.length}</span>
            )}
          </div>
          <DropZone
            accept=".png,.jpg,.jpeg,.webp,.tga"
            multiple
            onFiles={handleFiles}
            title="Перетащите одну или несколько Normal Map"
            subtitle="Инвертируется только зелёный канал (OpenGL ↔ DirectX)"
            compact={items.length > 0}
          />

          {selected && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Сравнение: До (слева) / После (справа)</span>
                <span>
                  {selected.width} × {selected.height}
                </span>
              </div>
              <div className="relative w-full aspect-video bg-[#1a1a1e] border border-[#35353d] rounded-md overflow-hidden select-none">
                <img
                  src={selected.afterUrl}
                  alt="After"
                  className="absolute inset-0 w-full h-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <img
                    src={selected.beforeUrl}
                    alt="Before"
                    className="absolute inset-0 w-full h-full object-contain"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-orange-500 pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[11px] text-zinc-200">
                  До
                </span>
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-orange-500/80 text-[11px] text-white">
                  После
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Настройки вывода
            </h3>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={keepOriginalName}
                onChange={(e) => setKeepOriginalName(e.target.checked)}
                className="accent-orange-500"
              />
              <span className="text-xs text-zinc-300">Сохранить исходное имя</span>
            </label>

            {!keepOriginalName && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <button
                    onClick={() => setSuffix('_DX')}
                    className={`flex-1 px-2 py-1.5 rounded text-xs border transition-colors ${
                      suffix === '_DX'
                        ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                        : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-400'
                    }`}
                  >
                    _DX
                  </button>
                  <button
                    onClick={() => setSuffix('_GL')}
                    className={`flex-1 px-2 py-1.5 rounded text-xs border transition-colors ${
                      suffix === '_GL'
                        ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                        : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-400'
                    }`}
                  >
                    _GL
                  </button>
                </div>
                <input
                  value={suffix}
                  onChange={(e) => setSuffix(e.target.value)}
                  placeholder="Свой суффикс"
                  className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                />
              </div>
            )}

            <button
              onClick={downloadAllZip}
              disabled={busy || items.length === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
            >
              <Download className="h-4 w-4" />
              Скачать все ZIP ({items.length})
            </button>
          </div>

          {items.length > 0 && (
            <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-2 max-h-80 overflow-y-auto">
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`flex items-center gap-2.5 p-2 rounded-md cursor-pointer border transition-colors ${
                    selected?.id === item.id
                      ? 'bg-orange-500/10 border-orange-500/40'
                      : 'bg-[#1e1e23] border-[#32323a] hover:border-[#454550]'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-zinc-200 truncate">
                      {getOutputName(item.originalName)}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {item.width}×{item.height}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadOne(item);
                    }}
                    className="p-1 text-zinc-400 hover:text-orange-400"
                    title="Скачать PNG"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeItem(item.id);
                    }}
                    className="p-1 text-zinc-500 hover:text-red-400"
                    title="Удалить"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
