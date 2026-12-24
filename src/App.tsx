import React, { useState } from 'react';
import type { ToolId } from './types';
import { Sidebar, TOOLS } from './components/Sidebar';
import { AssetPackager } from './modules/AssetPackager';
import { NormalSwitcher } from './modules/NormalSwitcher';
import { BatchResizer } from './modules/BatchResizer';
import { PbrConverter } from './modules/PbrConverter';
import { TextureAtlas } from './modules/TextureAtlas';
import { AlbedoToPbr } from './modules/AlbedoToPbr';
import { SeamlessChecker } from './modules/SeamlessChecker';

const App: React.FC = () => {
  const [activeTool, setActiveTool] = useState<ToolId>('packager');
  const current = TOOLS.find((t) => t.id === activeTool)!;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#1a1a1e] text-zinc-100">
      <Sidebar activeTool={activeTool} onSelect={setActiveTool} />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 shrink-0 border-b border-[#35353d] bg-[#202025] px-6 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">{current.label}</h2>
            <p className="text-xs text-zinc-500">{current.sublabel}</p>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded bg-[#2a2a32] border border-[#35353d] text-zinc-400">
            Local Browser Processing
          </span>
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          {activeTool === 'packager' && <AssetPackager />}
          {activeTool === 'normal' && <NormalSwitcher />}
          {activeTool === 'resizer' && <BatchResizer />}
          {activeTool === 'pbr-converter' && <PbrConverter />}
          {activeTool === 'atlas' && <TextureAtlas />}
          {activeTool === 'albedo-to-pbr' && <AlbedoToPbr />}
          {activeTool === 'seamless' && <SeamlessChecker />}
        </div>
      </main>
    </div>
  );
};

export default App;
