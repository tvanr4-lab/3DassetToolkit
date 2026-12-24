import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import type { LoadedImage } from '../types';
import { loadImageFile, revokeUrlSafe } from '../utils/image';

export const SeamlessChecker: React.FC = () => {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [tiling, setTiling] = useState<1 | 2 | 3 | 4>(2);
  const [offsetHalf, setOffsetHalf] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (image) revokeUrlSafe(image.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const loaded = await loadImageFile(file);
    if (image) revokeUrlSafe(image.url);
    setImage(loaded);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));

    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#141418';
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Prepare possibly offset source tile
    let tileCanvas = image.canvas;
    if (offsetHalf) {
      tileCanvas = document.createElement('canvas');
      tileCanvas.width = image.width;
      tileCanvas.height = image.height;
      const tCtx = tileCanvas.getContext('2d')!;
      const hw = Math.floor(image.width / 2);
      const hh = Math.floor(image.height / 2);
      tCtx.drawImage(image.canvas, hw, hh);
      tCtx.drawImage(image.canvas, hw - image.width, hh);
      tCtx.drawImage(image.canvas, hw, hh - image.height);
      tCtx.drawImage(image.canvas, hw - image.width, hh - image.height);
    }

    const baseSize = Math.min(rect.width, rect.height) * 0.9 * zoom;
    const tileSize = baseSize / tiling;
    const startX = rect.width / 2 - baseSize / 2 + pan.x;
    const startY = rect.height / 2 - baseSize / 2 + pan.y;

    for (let y = 0; y < tiling; y++) {
      for (let x = 0; x < tiling; x++) {
        ctx.drawImage(
          tileCanvas,
          startX + x * tileSize,
          startY + y * tileSize,
          tileSize,
          tileSize
        );
      }
    }

    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      for (let i = 0; i <= tiling; i++) {
        const px = startX + i * tileSize;
        const py = startY + i * tileSize;
        ctx.beginPath();
        ctx.moveTo(px, startY);
        ctx.lineTo(px, startY + baseSize);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(startX, py);
        ctx.lineTo(startX + baseSize, py);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [image, tiling, offsetHalf, showGrid, zoom, pan]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.min(10, Math.max(0.25, z * factor)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-4 h-full">
      <div className="bg-[#242429] border border-[#35353d] rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px]">
          <DropZone
            accept=".png,.jpg,.jpeg,.webp,.tga"
            onFiles={handleFiles}
            title={image ? `${image.file.name} (${image.width}×${image.height})` : 'Загрузите текстуру для проверки тайлинга'}
            compact
          />
        </div>

        <div className="flex items-center gap-1">
          {([1, 2, 3, 4] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTiling(t)}
              className={`px-2.5 py-1.5 rounded text-xs border transition-colors ${
                tiling === t
                  ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                  : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {t}×{t}
            </button>
          ))}
        </div>

        <button
          onClick={() => setOffsetHalf((v) => !v)}
          className={`px-3 py-1.5 rounded text-xs border transition-colors ${
            offsetHalf
              ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
              : 'bg-[#1e1e23] border-[#3a3a44] text-zinc-300 hover:border-zinc-500'
          }`}
        >
          Offset 50%
        </button>

        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={showGrid}
            onChange={(e) => setShowGrid(e.target.checked)}
            className="accent-orange-500"
          />
          Сетка стыков
        </label>

        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1.5 rounded bg-[#1e1e23] border border-[#3a3a44] text-zinc-300 hover:text-orange-400"
          title="Сбросить вид"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 min-h-[420px] bg-[#141418] border border-[#35353d] rounded-lg overflow-hidden relative">
        {!image ? (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">
            Загрузите текстуру, чтобы проверить бесшовность (зум колёсиком, перемещение ЛКМ)
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="w-full h-full cursor-grab active:cursor-grabbing block"
          />
        )}
      </div>
    </div>
  );
};
