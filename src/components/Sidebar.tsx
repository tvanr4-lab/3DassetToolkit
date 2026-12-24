import React from 'react';
import {
  Archive,
  ArrowLeftRight,
  Maximize2,
  Layers,
  Grid,
  Sparkles,
  Scan,
  Box,
} from 'lucide-react';
import type { ToolId } from '../types';

export interface ToolItem {
  id: ToolId;
  label: string;
  sublabel: string;
  icon: React.FC<{ className?: string }>;
}

export const TOOLS: ToolItem[] = [
  { id: 'packager', label: 'Asset Packager', sublabel: 'Архивация и ренеймер', icon: Archive },
  { id: 'normal', label: 'Normal Switcher', sublabel: 'OpenGL ↔ DirectX', icon: ArrowLeftRight },
  { id: 'resizer', label: 'Batch Resizer', sublabel: 'Массовый ресайз', icon: Maximize2 },
  { id: 'pbr-converter', label: 'PBR Converter', sublabel: 'Unity / Metal / Spec', icon: Layers },
  { id: 'atlas', label: 'Atlas & UV Remap', sublabel: 'Атлас текстур и UV', icon: Grid },
  { id: 'albedo-to-pbr', label: 'Albedo to PBR', sublabel: 'Height / Normal / Rough', icon: Sparkles },
  { id: 'seamless', label: 'Seamless Checker', sublabel: 'Проверка тайлинга', icon: Scan },
];

interface SidebarProps {
  activeTool: ToolId;
  onSelect: (id: ToolId) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTool, onSelect }) => {
  return (
    <aside className="w-64 shrink-0 border-r border-[#35353d] bg-[#202025] flex flex-col">
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#35353d]">
        <div className="h-8 w-8 rounded-md bg-orange-500/15 border border-orange-500/40 flex items-center justify-center">
          <Box className="h-4.5 w-4.5 text-orange-400" />
        </div>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-zinc-100 leading-tight truncate">
            3D & PBR Toolkit
          </h1>
          <p className="text-[11px] text-zinc-500 leading-tight">Client-side Pipeline</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = tool.id === activeTool;
          return (
            <button
              key={tool.id}
              onClick={() => onSelect(tool.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors ${
                active
                  ? 'bg-orange-500/15 text-orange-300 border border-orange-500/40'
                  : 'text-zinc-300 hover:bg-[#2a2a32] border border-transparent'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-orange-400' : 'text-zinc-400'}`} />
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{tool.label}</div>
                <div className="text-[11px] text-zinc-500 truncate">{tool.sublabel}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#35353d] text-[11px] text-zinc-500">
        100% обработка в браузере. Файлы не отправляются на сервер.
      </div>
    </aside>
  );
};
