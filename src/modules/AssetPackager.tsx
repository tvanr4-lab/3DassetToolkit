import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Download, FolderTree, FileBox, Trash2, Image as ImageIcon } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import {
  DEFAULT_TYPE_SUFFIXES,
  TEXTURE_MAP_TYPES,
  type TextureMapType,
} from '../types';
import { detectTextureType, getBaseName, getExtension } from '../utils/textureTypes';
import { downloadBlob, formatBytes, revokeUrlSafe } from '../utils/image';

interface TextureEntry {
  id: string;
  file: File;
  previewUrl: string;
  type: TextureMapType;
  customSuffix: string;
}

export const AssetPackager: React.FC = () => {
  const [modelFile, setModelFile] = useState<File | null>(null);
  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [assetName, setAssetName] = useState('twohandsword');
  const [modelPattern, setModelPattern] = useState('{name}_model.{ext}');
  const [texturePattern, setTexturePattern] = useState('{name}_{type}.{ext}');
  const [useFolders, setUseFolders] = useState(true);
  const [suffixes, setSuffixes] = useState<Record<TextureMapType, string>>({
    ...DEFAULT_TYPE_SUFFIXES,
  });
  const [busy, setBusy] = useState(false);

  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      urlsRef.current.forEach(revokeUrlSafe);
    };
  }, []);

  const handleModelFiles = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setModelFile(file);
    if (!assetName || assetName === 'twohandsword') {
      const cleaned = getBaseName(file.name).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (cleaned) setAssetName(cleaned);
    }
  };

  const handleTextureFiles = (files: File[]) => {
    const next: TextureEntry[] = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urlsRef.current.push(previewUrl);
      const detected = detectTextureType(file.name);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        type: detected,
        customSuffix: detected === 'Custom' ? getBaseName(file.name) : '',
      };
    });
    setTextures((prev) => [...prev, ...next]);
  };

  const removeTexture = (id: string) => {
    setTextures((prev) => {
      const item = prev.find((t) => t.id === id);
      if (item) revokeUrlSafe(item.previewUrl);
      return prev.filter((t) => t.id !== id);
    });
  };

  const updateTexture = (id: string, patch: Partial<TextureEntry>) => {
    setTextures((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const resolvedModelPath = useMemo(() => {
    if (!modelFile) return null;
    const ext = getExtension(modelFile.name) || 'fbx';
    const name = assetName.trim() || 'asset';
    const fileName = modelPattern.replace(/\{name\}/g, name).replace(/\{ext\}/g, ext);
    return useFolders ? `Meshes/${fileName}` : fileName;
  }, [modelFile, assetName, modelPattern, useFolders]);

  const resolvedTextures = useMemo(() => {
    const name = assetName.trim() || 'asset';
    const used = new Map<string, number>();

    return textures.map((t) => {
      const ext = getExtension(t.file.name) || 'png';
      const typeLabel =
        t.type === 'Custom'
          ? t.customSuffix.trim() || suffixes.Custom
          : suffixes[t.type] || t.type.toLowerCase();

      let fileName = texturePattern
        .replace(/\{name\}/g, name)
        .replace(/\{type\}/g, typeLabel)
        .replace(/\{ext\}/g, ext);

      const count = used.get(fileName.toLowerCase()) ?? 0;
      used.set(fileName.toLowerCase(), count + 1);
      if (count > 0) {
        const base = getBaseName(fileName);
        fileName = `${base}_${count + 1}.${ext}`;
      }

      const path = useFolders ? `Textures/${fileName}` : fileName;
      return { entry: t, fileName, path };
    });
  }, [textures, assetName, texturePattern, suffixes, useFolders]);

  const handleDownloadZip = async () => {
    if (!modelFile && textures.length === 0) return;
    setBusy(true);
    try {
      const zip = new JSZip();
      if (modelFile && resolvedModelPath) {
        zip.file(resolvedModelPath, await modelFile.arrayBuffer());
      }
      for (const item of resolvedTextures) {
        zip.file(item.path, await item.entry.file.arrayBuffer());
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `${assetName.trim() || 'asset'}_pack.zip`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-5">
        {/* Upload zones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                3D Модель
              </h3>
              {modelFile && (
                <button
                  onClick={() => setModelFile(null)}
                  className="text-xs text-zinc-500 hover:text-red-400"
                >
                  Убрать
                </button>
              )}
            </div>
            <DropZone
              accept=".fbx,.obj,.gltf,.glb"
              onFiles={handleModelFiles}
              title={modelFile ? modelFile.name : 'Перетащите 3D-модель'}
              subtitle={modelFile ? formatBytes(modelFile.size) : '.fbx, .obj, .gltf, .glb'}
              compact={!!modelFile}
            />
          </div>

          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Текстуры ({textures.length})
              </h3>
              {textures.length > 0 && (
                <button
                  onClick={() => {
                    textures.forEach((t) => revokeUrlSafe(t.previewUrl));
                    setTextures([]);
                  }}
                  className="text-xs text-zinc-500 hover:text-red-400"
                >
                  Очистить
                </button>
              )}
            </div>
            <DropZone
              accept=".png,.jpg,.jpeg,.webp,.tga"
              multiple
              onFiles={handleTextureFiles}
              title="Добавьте текстуры (можно пачкой)"
              subtitle=".png, .jpg, .jpeg, .webp, .tga"
              compact={textures.length > 0}
            />
          </div>
        </div>

        {/* Texture list */}
        {textures.length > 0 && (
          <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Типы карт и автоопределение
            </h3>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {textures.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-2.5 rounded-md bg-[#1e1e23] border border-[#32323a]"
                >
                  <img
                    src={t.previewUrl}
                    alt={t.file.name}
                    className="h-10 w-10 rounded object-cover border border-[#3a3a44] bg-checker shrink-0"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.opacity = '0.2';
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-zinc-200 truncate">{t.file.name}</div>
                    <div className="text-[11px] text-zinc-500">{formatBytes(t.file.size)}</div>
                  </div>
                  <select
                    value={t.type}
                    onChange={(e) =>
                      updateTexture(t.id, { type: e.target.value as TextureMapType })
                    }
                    className="bg-[#2a2a32] border border-[#3a3a44] rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                  >
                    {TEXTURE_MAP_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                  {t.type === 'Custom' && (
                    <input
                      value={t.customSuffix}
                      onChange={(e) => updateTexture(t.id, { customSuffix: e.target.value })}
                      placeholder="суффикс"
                      className="w-24 bg-[#2a2a32] border border-[#3a3a44] rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                    />
                  )}
                  <button
                    onClick={() => removeTexture(t.id)}
                    className="p-1.5 text-zinc-500 hover:text-red-400 transition-colors"
                    title="Удалить"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Suffix editor */}
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Суффиксы типов текстур
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {TEXTURE_MAP_TYPES.map((type) => (
              <label key={type} className="block space-y-1">
                <span className="text-[11px] text-zinc-500">{type}</span>
                <input
                  value={suffixes[type]}
                  onChange={(e) =>
                    setSuffixes((prev) => ({ ...prev, [type]: e.target.value }))
                  }
                  className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel: Settings & Tree preview */}
      <div className="space-y-4">
        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Паттерн имён
          </h3>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Базовое имя ассета</span>
            <input
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Шаблон модели</span>
            <input
              value={modelPattern}
              onChange={(e) => setModelPattern(e.target.value)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 font-mono focus:outline-none focus:border-orange-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-400">Шаблон текстур</span>
            <input
              value={texturePattern}
              onChange={(e) => setTexturePattern(e.target.value)}
              className="w-full bg-[#1e1e23] border border-[#3a3a44] rounded px-2.5 py-1.5 text-xs text-zinc-100 font-mono focus:outline-none focus:border-orange-500"
            />
          </label>

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={useFolders}
              onChange={(e) => setUseFolders(e.target.checked)}
              className="accent-orange-500"
            />
            <span className="text-xs text-zinc-300">
              Разложить по папкам (Meshes/ и Textures/)
            </span>
          </label>
        </div>

        <div className="bg-[#242429] border border-[#35353d] rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2">
            <FolderTree className="h-4 w-4 text-orange-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Превью архива
            </h3>
          </div>

          <div className="bg-[#1a1a1e] border border-[#32323a] rounded p-3 font-mono text-xs space-y-1 max-h-64 overflow-y-auto">
            {!resolvedModelPath && resolvedTextures.length === 0 ? (
              <p className="text-zinc-600 font-sans">Загрузите модель или текстуры...</p>
            ) : (
              <>
                {resolvedModelPath && (
                  <div className="flex items-center gap-2 text-orange-300">
                    <FileBox className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{resolvedModelPath}</span>
                  </div>
                )}
                {resolvedTextures.map(({ entry, path }) => (
                  <div key={entry.id} className="flex items-center gap-2 text-zinc-300">
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    <span className="truncate">{path}</span>
                  </div>
                ))}
              </>
            )}
          </div>

          <button
            onClick={handleDownloadZip}
            disabled={busy || (!modelFile && textures.length === 0)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Сборка архива...' : 'Скачать ZIP'}
          </button>
        </div>
      </div>
    </div>
  );
};
