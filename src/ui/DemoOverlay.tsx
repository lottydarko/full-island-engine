// Demo HUD — wave / remaining / health, current weapon, wave banners,
// Russian quip subtitles (RU line + small EN translation), and the
// game-over screen with the wave reached and a restart button
// (controller A also restarts — handled by the demo director).

import React from 'react';
import type { DemoHudState } from '../sim/demoMode';

export function DemoOverlay({
  hud,
  onRestart,
}: {
  hud: DemoHudState;
  onRestart: () => void;
}) {
  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const healthColor =
    hud.health <= 25 ? 'bg-red-500' : hud.health <= 50 ? 'bg-amber-400' : 'bg-emerald-400';

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* TOP-CENTER: wave banner */}
      {hud.banner && hud.phase !== 'gameover' && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2">
          <div className="px-6 py-2 bg-slate-950/85 border border-red-500/60 text-red-200 text-lg font-bold tracking-[0.3em] shadow-lg backdrop-blur-sm">
            {hud.banner}
          </div>
        </div>
      )}

      {/* TOP-LEFT: wave + remaining */}
      <div className="absolute top-5 left-6 flex flex-col gap-1">
        <div className="text-[11px] font-mono-hud tracking-[0.25em] text-slate-400">
          АРХИВ · ДЕМО-АРЕНА
        </div>
        <div className="text-2xl font-bold tracking-widest text-slate-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          ВОЛНА {hud.wave}
        </div>
        <div className="text-xs font-mono-hud tracking-wider text-red-300">
          {hud.phase === 'breather'
            ? 'ПЕРЕДЫШКА…'
            : `ОСТАЛОСЬ: ${hud.remaining}`}
        </div>
      </div>

      {/* BOTTOM-LEFT: health */}
      <div className="absolute bottom-6 left-6 w-52">
        <div className="flex items-end justify-between mb-1">
          <span className="text-[10px] font-mono-hud tracking-[0.25em] text-slate-400">
            ЗДОРОВЬЕ
          </span>
          <span className="text-sm font-mono-hud text-slate-100">{hud.health}</span>
        </div>
        <div className="h-2.5 bg-slate-800/90 border border-white/15">
          <div
            className={`h-full ${healthColor} transition-[width] duration-200`}
            style={{ width: `${healthPct}%` }}
          />
        </div>
      </div>

      {/* BOTTOM-RIGHT: weapon + ammo */}
      <div className="absolute bottom-6 right-6 text-right">
        <div className="text-base font-semibold tracking-wide text-slate-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          {hud.weaponLabel}
        </div>
        <div className="text-xs font-mono-hud tracking-wider text-slate-300">{hud.ammoLabel}</div>
        <div className="text-[10px] font-mono-hud tracking-wider text-slate-500 mt-1">
          1–6 / D-PAD — ОРУЖИЕ
        </div>
      </div>

      {/* BOTTOM-CENTER: quip subtitle (Russian + small English) */}
      {hud.quipRu && hud.phase !== 'gameover' && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-0.5 max-w-[86vw]">
          <div className="bg-black/80 border border-white/10 px-4 py-1.5 text-center shadow-lg backdrop-blur-sm">
            <div className="text-sm tracking-wide text-slate-100">{hud.quipRu}</div>
            {hud.quipEn && (
              <div className="text-[10px] italic tracking-wide text-slate-400">{hud.quipEn}</div>
            )}
          </div>
        </div>
      )}

      {/* GAME OVER */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-4 pointer-events-auto">
          <div className="text-4xl font-bold tracking-[0.35em] text-red-400">ВЫ ПАЛИ</div>
          <div className="text-sm font-mono-hud tracking-widest text-slate-300">
            ВОЛНА: {hud.wave}
          </div>
          <button
            type="button"
            onClick={onRestart}
            className="mt-2 px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-sm font-semibold tracking-widest shadow-lg transition-colors"
          >
            ЕЩЁ РАЗ
          </button>
          <div className="text-[11px] font-mono-hud tracking-wider text-slate-500">
            или кнопка A на геймпаде
          </div>
        </div>
      )}
    </div>
  );
}
