import React, { useEffect, useRef, useState } from 'react';
import { WallRunEngine } from '../lab/WallRunEngine';
import { demoAlbum } from '../sim/demoAlbum';
import type { DemoHudState, DemoMapId } from '../sim/demo2Mode';
import { DemoOverlay } from './DemoOverlay';

const INITIAL_HUD: DemoHudState = {
  phase: 'idle',
  mapId: 'archive_hall',
  wave: 1,
  waveTotal: 10,
  alive: 0,
  toSpawn: 10,
  remaining: 10,
  health: 100,
  maxHealth: 100,
  dopamine: 78,
  overdriveSec: 0,
  comedownSec: 0,
  cigarettes: 7,
  cigarettePackLeft: 7,
  cigarettePackSize: 7,
  isSmoking: false,
  adsBlend: 0,
  jumpCharge01: 0,
  inVehicle: false,
  hijacking: false,
  vehicleHp: 0,
  vehicleMaxHp: 320,
  vehicleSpeedKmh: 0,
  vehiclePrompt: null,
  contextPrompt: null,
  cash: 0,
  trunkCash: 0,
  stashUnits: 0,
  deliveryLabel: null,
  skimProgress01: 0,
  sniperTension01: 0,
  snatchStruggleActive: false,
  snatchStruggleProgress01: 0,
  snatchStruggleTimeLeftSec: 0,
  stance: 'stand',
  acousticSpace: 'street',
  weaponLabel: 'АК-74М «Вектор»',
  ammoLabel: '30 / ∞',
  banner: null,
  quipRu: null,
  quipEn: null,
  subtitleEn: null,
  radioStation: null,
  radioFreq: null,
  radioTrack: null,
  radioHudAlpha: 0,
};

function getInitialMapId(): DemoMapId {
  if (typeof window === 'undefined') return 'archive_hall';
  const m = new URLSearchParams(window.location.search).get('map');
  return m === 'cityscape' ? 'cityscape' : 'archive_hall';
}

export function Demo2Arena({ onOpenBehaviorLab }: { onOpenBehaviorLab?: () => void }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WallRunEngine | null>(null);
  const [selectedMap, setSelectedMap] = useState<DemoMapId>(getInitialMapId);
  const [hud, setHud] = useState<DemoHudState>(() => ({
    ...INITIAL_HUD,
    mapId: getInitialMapId(),
  }));
  const [pointerLocked, setPointerLocked] = useState(false);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [damagePulse, setDamagePulse] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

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
        mapId: selectedMap,
        autoStartWaves: false,
        onDemoHud: (nextHud) =>
          setHud((prev) =>
            prev.phase === nextHud.phase &&
            prev.mapId === nextHud.mapId &&
            prev.wave === nextHud.wave &&
            prev.waveTotal === nextHud.waveTotal &&
            prev.alive === nextHud.alive &&
            prev.toSpawn === nextHud.toSpawn &&
            prev.health === nextHud.health &&
            prev.dopamine === nextHud.dopamine &&
            prev.overdriveSec === nextHud.overdriveSec &&
            prev.comedownSec === nextHud.comedownSec &&
            prev.cigarettes === nextHud.cigarettes &&
            prev.cigarettePackLeft === nextHud.cigarettePackLeft &&
            prev.isSmoking === nextHud.isSmoking &&
            prev.inVehicle === nextHud.inVehicle &&
            prev.hijacking === nextHud.hijacking &&
            prev.vehicleHp === nextHud.vehicleHp &&
            prev.vehicleSpeedKmh === nextHud.vehicleSpeedKmh &&
            prev.vehiclePrompt === nextHud.vehiclePrompt &&
            prev.contextPrompt === nextHud.contextPrompt &&
            prev.cash === nextHud.cash &&
            prev.trunkCash === nextHud.trunkCash &&
            prev.stashUnits === nextHud.stashUnits &&
            prev.deliveryLabel === nextHud.deliveryLabel &&
            Math.abs(prev.skimProgress01 - nextHud.skimProgress01) < 0.02 &&
            Math.abs(prev.sniperTension01 - nextHud.sniperTension01) < 0.04 &&
            prev.snatchStruggleActive === nextHud.snatchStruggleActive &&
            Math.abs(prev.snatchStruggleProgress01 - nextHud.snatchStruggleProgress01) < 0.02 &&
            Math.abs(prev.snatchStruggleTimeLeftSec - nextHud.snatchStruggleTimeLeftSec) < 0.05 &&
            Math.abs(prev.adsBlend - nextHud.adsBlend) < 0.02 &&
            prev.weaponLabel === nextHud.weaponLabel &&
            prev.ammoLabel === nextHud.ammoLabel &&
            prev.banner === nextHud.banner &&
            prev.quipRu === nextHud.quipRu &&
            prev.subtitleEn === nextHud.subtitleEn &&
            prev.radioStation === nextHud.radioStation &&
            prev.radioFreq === nextHud.radioFreq &&
            prev.radioTrack === nextHud.radioTrack &&
            Math.abs(prev.radioHudAlpha - nextHud.radioHudAlpha) < 0.02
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectMap = (mapId: DemoMapId) => {
    setSelectedMap(mapId);
    engineRef.current?.setMap(mapId, false);
  };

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
    !hud.inVehicle &&
    !hud.hijacking &&
    hud.adsBlend < 0.55 &&
    !hud.isSmoking &&
    (pointerLocked || gamepadConnected);
  const showRelockHint =
    !isIdle && hud.phase !== 'gameover' && !pointerLocked && !gamepadConnected;
  const sniperGlow = hud.mapId === 'cityscape' ? hud.sniperTension01 : 0;

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#070b11] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Sniper exposure crimson edge warning */}
      {sniperGlow > 0.08 && (
        <div
          className="pointer-events-none fixed inset-0 z-19 transition-opacity duration-75"
          style={{
            opacity: Math.min(0.82, sniperGlow * 0.85),
            background:
              'radial-gradient(circle at center, rgba(160,12,18,0) 56%, rgba(185,16,24,0.52) 100%)',
          }}
        />
      )}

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

      {/* Entry overlay: choose map (Archive Hall or The Cityscape) + start */}
      {isIdle && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/55">
          <div className="text-4xl font-bold tracking-[0.35em] text-slate-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
            {selectedMap === 'cityscape' ? 'THE CITYSCAPE' : 'АРХИВ · ЗАЛ'}
          </div>

          {/* Map selector */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="map-archive"
              onClick={() => handleSelectMap('archive_hall')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'archive_hall'
                  ? 'bg-slate-900/95 border-red-500/80 text-slate-100'
                  : 'bg-slate-950/80 border-white/15 text-slate-400 hover:text-slate-200'
              }`}
            >
              АРХИВ · ЗАЛ
            </button>
            <button
              type="button"
              data-testid="map-cityscape"
              onClick={() => handleSelectMap('cityscape')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'cityscape'
                  ? 'bg-slate-900/95 border-red-500/80 text-slate-100'
                  : 'bg-slate-950/80 border-white/15 text-slate-400 hover:text-slate-200'
              }`}
            >
              CITYSCAPE · РАЙОН
            </button>
            {onOpenBehaviorLab && (
              <button
                type="button"
                data-testid="open-behavior-lab"
                onClick={onOpenBehaviorLab}
                className="px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border bg-slate-950/80 border-amber-400/50 text-amber-300 hover:bg-amber-950/40 transition-colors"
              >
                BEHAVIOR LAB
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="start-fight"
            onClick={handleStartFight}
            className="px-8 py-3 bg-slate-950/90 hover:bg-red-950/70 border border-red-500/60 text-slate-100 text-xs font-mono-hud tracking-[0.26em] uppercase shadow-xl cursor-crosshair transition-colors"
          >
            НАЧАТЬ · КНОПКА A ИЛИ КЛИК
          </button>

          <div className="text-[11px] font-mono-hud tracking-[0.18em] text-slate-400 text-center max-w-xl px-4">
            {selectedMap === 'cityscape'
              ? 'WASD · ПРОБЕЛ · LT/ПКМ ПРИЦЕЛ · Y АВТО · X/E ДЕЙСТВИЕ · T СИГАРЕТА · F/G ЗАНАЧКА'
              : 'WASD · ПРОБЕЛ · LT/ПКМ ПРИЦЕЛ · T / УДЕРЖ. RB СИГАРЕТА · 1–8 ОРУЖИЕ'}
          </div>
        </div>
      )}

      {/* Non-intrusive pointer re-lock prompt if unlocked mid-fight without a controller */}
      {showRelockHint && (
        <button
          type="button"
          onClick={handleRelock}
          className="fixed inset-0 z-25 flex items-center justify-center bg-black/25 cursor-crosshair"
        >
          <div className="px-5 py-2.5 bg-slate-950/90 border border-white/15 text-slate-100 text-xs font-mono-hud tracking-[0.22em] uppercase shadow-xl">
            НАЖМИТЕ ДЛЯ ПРИЦЕЛИВАНИЯ · WASD / ПРОБЕЛ / Y АВТО / E ДЕЙСТВИЕ
          </div>
        </button>
      )}

      {!isIdle && <DemoOverlay hud={hud} onRestart={() => window.location.reload()} />}
    </div>
  );
}
