import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { Download, Plus, Trash2, Grid } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import type { LoadedImage } from '../types';
import {
  canvasToBlob,
  downloadBlob,
  loadImageFile,
  revokeUrlSafe,
} from '../utils/image';
import { drawTileWithBleed } from '../utils/pbr';
import { getBaseName, getExtension } from '../utils/textureTypes';

type ChannelKey = 'Albedo' | 'Normal' | 'Roughness' | 'Metallic' | 'AO';

const CHANNELS: ChannelKey[] = ['Albedo', 'Normal', 'Roughness', 'Metallic', 'AO'];

const NEUTRAL_FILL: Record<ChannelKey, string> = {
  Albedo: '#808080',
  Normal: 'rgb(128,128,255)',
  Roughness: '#808080',
  Metallic: '#000000',
  AO: '#ffffff',
};

interface AssetSlot {
  id: string;
  name: string;
  modelFile: File | null;
  textures: Partial<Record<ChannelKey, LoadedImage>>;
}

interface PackedRect {
  x: number; // px
  y: number; // px
  w: number; // px
  h: number; // px
  nx: number; // normalized [0,1]
  ny: number;
  nw: number;
  nh: number;
}

async function parseModelFile(file: File): Promise<THREE.Object3D> {
  const ext = getExtension(file.name);
  const buffer = await file.arrayBuffer();

  if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    return new OBJLoader().parse(text);
  }
  if (ext === 'fbx') {
    return new FBXLoader().parse(buffer, '');
  }
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    return new Promise<THREE.Object3D>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err)
      );
    });
  }
  throw new Error(`Неподдерживаемый формат модели: .${ext}`);
}

function remapModelUVs(root: THREE.Object3D, rect: PackedRect, materialName: string): void {
  const sharedMat = new THREE.MeshStandardMaterial({ name: materialName });
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const geom = mesh.geometry;
      const uvAttr = geom.getAttribute('uv');
      if (uvAttr) {
        const cloned = uvAttr.clone();
        for (let i = 0; i < cloned.count; i++) {
          let u = cloned.getX(i);
          let v = cloned.getY(i);
          // Wrap into [0, 1]
          u = ((u % 1) + 1) % 1;
          v = ((v % 1) + 1) % 1;
          // Remap with Y inversion between Canvas (top-down) and UV (bottom-up)
          const uNew = rect.nx + u * rect.nw;
          const vNew = 1 - rect.ny - rect.nh + v * rect.nh;
          cloned.setXY(i, uNew, vNew);
        }
        geom.setAttribute('uv', cloned);
      }
      mesh.material = sharedMat;
    }
  });
}

function exportModelToBlob(root: THREE.Object3D, format: 'glb' | 'obj'): Promise<Blob> {
  if (format === 'obj') {
    const exporter = new OBJExporter();
    const text = exporter.parse(root);
    return Promise.resolve(new Blob([text], { type: 'text/plain' }));
  }
  const exporter = new GLTFExporter();
  return new Promise<Blob>((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export const TextureAtlas: React.FC = () => {
  const [slots, setSlots] = useState<AssetSlot[]>([
    { id: 'slot-1', name: 'asset_1', modelFile: null, textures: {} },
    { id: 'slot-2', name: 'asset_2', modelFile: null, textures: {} },
  ]);
  const [atlasSize, setAtlasSize] = useState(2048);
  const [padding, setPadding] = useState(8);
  const [atlasName, setAtlasName] = useState('props_atlas');
  const [exportFormat, setExportFormat] = useState<'glb' | 'obj'>('glb');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      revokeUrlSafe(previewUrl);
      slots.forEach((s) =>
        Object.values(s.textures).forEach((t) => t && revokeUrlSafe(t.url))
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addSlot = () => {
    const idx = slots.length + 1;
    setSlots((prev) => [
      ...prev,
      { id: `slot-${Date.now()}-${idx}`, name: `asset_${idx}`, modelFile: null, textures: {} },
    ]);
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) {
        Object.values(target.textures).forEach((t) => t && revokeUrlSafe(t.url));
      }
      return prev.filter((s) => s.id !== id);
    });
  };

  const setSlotModel = (id: string, files: File[]) => {
    const file = files[0];
    if (!file) return;
    setSlots((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, modelFile: file, name: getBaseName(file.name) || s.name } : s
      )
    );
  };

  const setSlotTexture = async (id: string, ch: ChannelKey, files: File[]) => {
    const file = files[0];
    if (!file) return;
    const loaded = await loadImageFile(file);
    setSlots((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (s.textures[ch]) revokeUrlSafe(s.textures[ch]!.url);
        return { ...s, textures: { ...s.textures, [ch]: loaded } };
      })
    );
  };

  const buildAtlasAndExport = async (download: boolean) => {
    setError(null);
    const activeSlots = slots.filter((s) => s.textures.Albedo);
    if (activeSlots.length === 0) {
      setError('Добавьте хотя бы один слот с Albedo текстурой.');
      return;
    }

    setBusy(true);
    try {
      const n = activeSlots.length;
      const cols = Math.ceil(Math.sqrt(n));
      const rows = Math.ceil(n / cols);
      const cellW = Math.floor(atlasSize / cols);
      const cellH = Math.floor(atlasSize / rows);
      const p = Math.min(Math.max(0, padding), Math.floor(Math.min(cellW, cellH) / 4));

      const rects: PackedRect[] = activeSlots.map((_, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = col * cellW + p;
        const y = row * cellH + p;
        const w = Math.max(1, cellW - p * 2);
        const h = Math.max(1, cellH - p * 2);
        return {
          x,
          y,
          w,
          h,
          nx: x / atlasSize,
          ny: y / atlasSize,
          nw: w / atlasSize,
          nh: h / atlasSize,
        };
      });

      const usedChannels = CHANNELS.filter((ch) =>
        activeSlots.some((s) => Boolean(s.textures[ch]))
      );

      const channelCanvases: Partial<Record<ChannelKey, HTMLCanvasElement>> = {};

      for (const ch of usedChannels) {
        const canvas = document.createElement('canvas');
        canvas.width = atlasSize;
        canvas.height = atlasSize;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = NEUTRAL_FILL[ch];
        ctx.fillRect(0, 0, atlasSize, atlasSize);

        activeSlots.forEach((slot, idx) => {
          const r = rects[idx];
          const tex = slot.textures[ch];
          if (tex) {
            drawTileWithBleed(ctx, tex.canvas, r.x, r.y, r.w, r.h, p);
          } else {
            ctx.fillStyle = NEUTRAL_FILL[ch];
            ctx.fillRect(r.x - p, r.y - p, r.w + p * 2, r.h + p * 2);
          }
        });

        channelCanvases[ch] = canvas;
      }

      // Draw preview with tile grid overlay
      const albedoCanvas = channelCanvases.Albedo!;
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = Math.min(1024, atlasSize);
      previewCanvas.height = Math.min(1024, atlasSize);
      const pCtx = previewCanvas.getContext('2d')!;
      pCtx.drawImage(albedoCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
      const scale = previewCanvas.width / atlasSize;
      pCtx.strokeStyle = '#f97316';
      pCtx.lineWidth = 2;
      rects.forEach((r, idx) => {
        pCtx.strokeRect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
        pCtx.fillStyle = 'rgba(0,0,0,0.65)';
        pCtx.fillRect(r.x * scale + 4, r.y * scale + 4, 120, 20);
        pCtx.fillStyle = '#fff';
        pCtx.font = '12px sans-serif';
        pCtx.fillText(activeSlots[idx].name, r.x * scale + 8, r.y * scale + 18);
      });

      const prevBlob = await canvasToBlob(previewCanvas, 'image/png');
      revokeUrlSafe(previewUrl);
      setPreviewUrl(URL.createObjectURL(prevBlob));

      if (!download) return;

      const zip = new JSZip();
      for (const ch of usedChannels) {
        const c = channelCanvases[ch]!;
        const blob = await canvasToBlob(c, 'image/png');
        zip.file(`Textures/${atlasName}_${ch}.png`, blob);
      }

      const matName = `${atlasName}_Mat`;
      for (let i = 0; i < activeSlots.length; i++) {
        const slot = activeSlots[i];
        if (!slot.modelFile) continue;
        const root = await parseModelFile(slot.modelFile);
        remapModelUVs(root, rects[i], matName);
        const modelBlob = await exportModelToBlob(root, exportFormat);
        zip.file(`Meshes/${slot.name}.${exportFormat}`, modelBlob);
      }

      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, `${atlasName}_pack.zip`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка при сборке атласа');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Слоты ассетов ({slots.length})
          </h3>
          <button
            onClick={addSlot}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2a2a32] hover:bg-[#35353f] border border-[#3a3a44] text-xs text-zinc-200"
          >
            <Plus className="h-3.5 w-3.5 text-orange-400" />
            Добавить слот
          </button>
        </div>

        <div className="space-y-3">
          {slots.map((slot, idx) => (
            <div
              key={slot.id}
              className="bg-[#242429] border border-[#35353d] rounded-lg p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  value={slot.name}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((s) => (s.id === slot.id ? { ...s, name: e.target.value } : s))
                    )
                  }
                  className="bg-[#1e1e23] border border-[#3a3a44] rounded px-2 py-1 text-xs font-medium text-zinc-100 focus:outline-none focus:border-orange-500"
                />
                <span className="text-[11px] text-zinc-500">Тайл #{idx + 1}</span>
                <button
                  onClick={() => removeSlot(slot.id)}
                  className="p-1 text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <DropZone
                  accept=".obj,.glb,.gltf,.fbx"
                  onFiles={(f) => setSlotModel(slot.id, f)}
                  title={slot.modelFile ? slot.modelFile.name : '3D Модель'}
                  compact
                  className="col-span-2 sm:col-span-1 h-16"
                />
                {CHANNELS.map((ch) => {
                  const tex = slot.textures[ch];
                  return tex ? (
                    <div
                      key={ch}
                      className="relative h-16 rounded overflow-hidden border border-[#3a3a44] bg-checker"
                    >
                      <img src={tex.url} alt={ch} className="w-full h-full object-cover" />
                      <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[10px] text-center text-zinc-200">
                        {ch}
                      </span>
                    </div>
                  ) : (
                    <DropZone
                      key={ch}
                      accept=".png,.jpg,.jpeg,.webp,.tga"
                      onFiles={(f) => setSlotTexture(slot.id, ch, f)}
                      title={ch === 'Albedo' ? 'Albedo *' : ch}
                      compact
                      className="h-16"
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Grid className="h-4 w-4 text-orange-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Настройки атласа
            </h3>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Префикс / имя материала</span>
            <input
              value={atlasName}
              onChange={(e) => setAtlasName(e.target.value)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Размер атласа</span>
            <select
              value={atlasSize}
              onChange={(e) => setAtlasSize(Number(e.target.value))}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            >
              <option value={1024}>1024 × 1024</option>
              <option value={2048}>2048 × 2048</option>
              <option value={4096}>4096 × 4096</option>
            </select>
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Padding (Edge Bleed)</span>
              <span>{padding} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={32}
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Формат экспорта моделей</span>
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as 'glb' | 'obj')}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            >
              <option value="glb">.glb (GLTF Binary)</option>
              <option value="obj">.obj (Wavefront OBJ)</option>
            </select>
          </label>

          {error && (
            <div className="p-2 rounded bg-red-500/10 border border-red-500/40 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => buildAtlasAndExport(false)}
              disabled={busy}
              className="py-2 rounded bg-[#2a2a32] hover:bg-[#35353f] border border-[#3a3a44] text-xs font-medium text-zinc-200 disabled:opacity-40"
            >
              Превью
            </button>
            <button
              onClick={() => buildAtlasAndExport(true)}
              disabled={busy}
              className="flex items-center justify-center gap-1.5 py-2 rounded bg-orange-500 hover:bg-orange-600 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              {busy ? '...' : 'ZIP'}
            </button>
          </div>
        </div>

        {previewUrl && (
          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-3 space-y-2">
            <div className="text-xs text-zinc-400">Превью Albedo-атласа</div>
            <img
              src={previewUrl}
              alt="Atlas preview"
              className="w-full rounded border border-[#3a3a44] bg-checker"
            />
          </div>
        )}
      </div>
    </div>
  );
};
