import React, { useEffect, useRef, useState } from 'react';
import { WallRunEngine } from '../lab/WallRunEngine';
import { demoAlbum } from '../sim/demoAlbum';
import type { DemoHudState } from '../sim/demo2Mode';
import { DemoOverlay } from './DemoOverlay';

const INITIAL_HUD: DemoHudState = {
  phase: 'idle',
  wave: 1,
  waveTotal: 10,
  alive: 0,
  toSpawn: 10,
  remaining: 10,
  health: 100,
  maxHealth: 100,
  dopamine: 78,
  cigarettes: 5,
  cigarettePuffsLeft: 7,
  cigaretteMaxPuffs: 7,
  isSmoking: false,
  adsBlend: 0,
  weaponLabel: 'АК-74М «Вектор»',
  ammoLabel: '30 / ∞',
  banner: null,
  quipRu: null,
  quipEn: null,
};

export function Demo2Arena() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WallRunEngine | null>(null);
  const [hud, setHud] = useState<DemoHudState>(INITIAL_HUD);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [damagePulse, setDamagePulse] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    // Automatic orchestral album — starts with the room, no controls, loops forever.
    demoAlbum.start();

    const engine = new WallRunEngine(
      el,
      (snap) => {
        setPointerLocked((prev) => (prev === snap.isPointerLocked ? prev : snap.isPointerLocked));
        setGamepadConnected((prev) =>
          prev === snap.gamepadConnected ? prev : snap.gamepadConnected,
        );
      },
      {
        mode: 'demo2',
        autoStartWaves: false,
        onDemoHud: (nextHud) =>
          setHud((prev) =>
            prev.phase === nextHud.phase &&
            prev.wave === nextHud.wave &&
            prev.waveTotal === nextHud.waveTotal &&
            prev.alive === nextHud.alive &&
            prev.toSpawn === nextHud.toSpawn &&
            prev.health === nextHud.health &&
            prev.dopamine === nextHud.dopamine &&
            prev.cigarettes === nextHud.cigarettes &&
            prev.cigarettePuffsLeft === nextHud.cigarettePuffsLeft &&
            prev.isSmoking === nextHud.isSmoking &&
            Math.abs(prev.adsBlend - nextHud.adsBlend) < 0.02 &&
            prev.weaponLabel === nextHud.weaponLabel &&
            prev.ammoLabel === nextHud.ammoLabel &&
            prev.banner === nextHud.banner &&
            prev.quipRu === nextHud.quipRu
              ? prev
              : nextHud,
          ),
        onDamageFlash: () => {
          setDamagePulse(true);
          if (pulseTimerRef.current !== null) {
            window.clearTimeout(pulseTimerRef.current);
          }
          pulseTimerRef.current = window.setTimeout(() => {
            setDamagePulse(false);
            pulseTimerRef.current = null;
          }, 220);
        },
      },
    );
    engineRef.current = engine;

    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
      demoAlbum.dispose();
    };
  }, []);

  const handleStartFight = () => {
    demoAlbum.start();
    engineRef.current?.startFight();
    engineRef.current?.requestPointerLock();
  };

  const handleRelock = () => {
    demoAlbum.start();
    engineRef.current?.requestPointerLock();
  };

  const isIdle = hud.phase === 'idle';
  const showCrosshair =
    !isIdle &&
    hud.phase !== 'gameover' &&
    hud.adsBlend < 0.55 &&
    !hud.isSmoking &&
    (pointerLocked || gamepadConnected);
  const showRelockHint =
    !isIdle && hud.phase !== 'gameover' && !pointerLocked && !gamepadConnected;

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#0b1016] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Subtle dark-maroon hit vignette */}
      <div
        className={`pointer-events-none fixed inset-0 z-20 transition-opacity duration-200 bg-[radial-gradient(circle_at_center,rgba(120,8,16,0)_48%,rgba(120,8,16,0.58)_100%)] ${
          damagePulse ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Minimal center crosshair */}
      {showCrosshair && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="relative w-4 h-4">
            <div className="absolute left-1/2 top-0 -translate-x-1/2 w-[1.5px] h-1 bg-slate-100/75" />
            <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-[1.5px] h-1 bg-slate-100/75" />
            <div className="absolute top-1/2 left-0 -translate-y-1/2 h-[1.5px] w-1 bg-slate-100/75" />
            <div className="absolute top-1/2 right-0 -translate-y-1/2 h-[1.5px] w-1 bg-slate-100/75" />
          </div>
        </div>
      )}

      {/* Room's own minimal entry overlay: title + click / gamepad A to start fighting */}
      {isIdle && (
        <button
          type="button"
          onClick={handleStartFight}
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/45 cursor-crosshair"
        >
          <div className="text-4xl font-bold tracking-[0.35em] text-slate-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
            АРХИВ · ЗАЛ
          </div>
          <div className="px-6 py-2.5 bg-slate-950/90 border border-red-500/50 text-slate-100 text-xs font-mono-hud tracking-[0.24em] uppercase shadow-xl">
            НАЖМИТЕ ИЛИ КНОПКУ A НА ГЕЙМПАДЕ, ЧТОБЫ НАЧАТЬ
          </div>
          <div className="text-[11px] font-mono-hud tracking-[0.2em] text-slate-400">
            WASD · ПРОБЕЛ · LT/ПКМ (ПРИЦЕЛ) · T / УДЕРЖ. Y (СИГАРЕТА)
          </div>
        </button>
      )}

      {/* Non-intrusive pointer re-lock prompt if unlocked mid-fight without a controller */}
      {showRelockHint && (
        <button
          type="button"
          onClick={handleRelock}
          className="fixed inset-0 z-25 flex items-center justify-center bg-black/25 cursor-crosshair"
        >
          <div className="px-5 py-2.5 bg-slate-950/90 border border-white/15 text-slate-100 text-xs font-mono-hud tracking-[0.22em] uppercase shadow-xl">
            НАЖМИТЕ ДЛЯ ПРИЦЕЛИВАНИЯ · WASD / ПРОБЕЛ / 1–8
          </div>
        </button>
      )}

      {!isIdle && <DemoOverlay hud={hud} onRestart={() => window.location.reload()} />}
    </div>
  );
}
