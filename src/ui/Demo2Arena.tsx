import React, { useEffect, useRef, useState } from 'react';
import { WallRunEngine } from '../lab/WallRunEngine';
import { demoAlbum } from '../sim/demoAlbum';
import type { DemoHudState, DemoMapId } from '../sim/demo2Mode';
import { DemoOverlay } from './DemoOverlay';

const INITIAL_HUD: DemoHudState = {
  phase: 'idle',
  mapId: 'hotel',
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
  acousticSpace: 'interior',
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
  bloodSplatterAlpha: 0,
  bloodSplatterDrip01: 0,
  bloodSplatterSeed: 1,
  coverHideActive: false,
  coverNear: false,
  hotel: null,
  warehouseWar: null,
};

function getInitialMapId(): DemoMapId {
  if (typeof window === 'undefined') return 'warehouse_war';
  const m = new URLSearchParams(window.location.search).get('map');
  if (m === 'hotel') return 'hotel';
  if (m === 'cityscape') return 'cityscape';
  if (m === 'warehouse') return 'warehouse';
  if (m === 'warehouse_war') return 'warehouse_war';
  if (m === 'skyscraper' || m === 'tower') return 'skyscraper';
  if (m === 'archive_hall' || m === 'archive') return 'archive_hall';
  return 'warehouse_war';
}

function sameWarehouseWarHud(
  a: DemoHudState['warehouseWar'],
  b: DemoHudState['warehouseWar'],
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.floor === b.floor &&
    a.zombiesAlive === b.zombiesAlive &&
    a.shootersAlive === b.shootersAlive &&
    a.enemiesRemaining === b.enemiesRemaining &&
    a.warMode === b.warMode &&
    a.warActive === b.warActive &&
    a.elevatorState === b.elevatorState &&
    a.elevatorUnlocked === b.elevatorUnlocked &&
    Math.abs(a.rideProgress01 - b.rideProgress01) < 0.03 &&
    a.juggernautActive === b.juggernautActive &&
    a.juggernautHp === b.juggernautHp &&
    a.promptLabel === b.promptLabel &&
    a.statusBanner === b.statusBanner &&
    a.campaignComplete === b.campaignComplete &&
    a.factionHits === b.factionHits &&
    a.factionKills === b.factionKills
  );
}

function sameHotelHud(
  a: DemoHudState['hotel'],
  b: DemoHudState['hotel'],
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.level === b.level &&
    a.currentFloor === b.currentFloor &&
    a.totalFloors === b.totalFloors &&
    a.inHomeRoom === b.inHomeRoom &&
    a.cash === b.cash &&
    a.supplierDebt === b.supplierDebt &&
    a.rawGrams === b.rawGrams &&
    a.separatedGrams === b.separatedGrams &&
    a.baggies === b.baggies &&
    a.dealsCompleted === b.dealsCompleted &&
    a.dealsTarget === b.dealsTarget &&
    a.phoneRinging === b.phoneRinging &&
    a.activeContractLabel === b.activeContractLabel &&
    a.carryingBody === b.carryingBody &&
    a.bodiesHidden === b.bodiesHidden &&
    a.witnessAlert === b.witnessAlert &&
    a.conciergeAlert === b.conciergeAlert &&
    a.roofReady === b.roofReady &&
    a.workActive === b.workActive &&
    a.workStage === b.workStage &&
    a.workStageLabel === b.workStageLabel &&
    Math.abs(a.workProgress01 - b.workProgress01) < 0.015 &&
    Math.abs(a.workScaleBalance01 - b.workScaleBalance01) < 0.02 &&
    a.workPrompt === b.workPrompt &&
    a.promptLabel === b.promptLabel &&
    a.statusBanner === b.statusBanner
  );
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

    if (selectedMap !== 'hotel') {
      demoAlbum.setMusicYielded(false);
      demoAlbum.start();
    } else {
      demoAlbum.setMusicYielded(true);
    }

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
            Math.abs(prev.radioHudAlpha - nextHud.radioHudAlpha) < 0.02 &&
            Math.abs(prev.bloodSplatterAlpha - nextHud.bloodSplatterAlpha) < 0.015 &&
            Math.abs(prev.bloodSplatterDrip01 - nextHud.bloodSplatterDrip01) < 0.02 &&
            prev.bloodSplatterSeed === nextHud.bloodSplatterSeed &&
            prev.coverHideActive === nextHud.coverHideActive &&
            prev.coverNear === nextHud.coverNear &&
            sameHotelHud(prev.hotel, nextHud.hotel) &&
            sameWarehouseWarHud(prev.warehouseWar, nextHud.warehouseWar)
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
    if (mapId === 'hotel') {
      demoAlbum.setMusicYielded(true);
    } else {
      demoAlbum.setMusicYielded(false);
      demoAlbum.start();
    }
    engineRef.current?.setMap(mapId, false);
  };

  const handleStartFight = () => {
    if (selectedMap !== 'hotel') {
      demoAlbum.setMusicYielded(false);
      demoAlbum.start();
    } else {
      demoAlbum.setMusicYielded(true);
    }
    engineRef.current?.startFight();
    engineRef.current?.requestPointerLock();
  };

  const handleRelock = () => {
    if (selectedMap !== 'hotel') {
      demoAlbum.setMusicYielded(false);
      demoAlbum.start();
    }
    engineRef.current?.requestPointerLock();
  };

  const isIdle = hud.phase === 'idle';
  const hotelHandsBusy = Boolean(hud.hotel?.workActive || hud.hotel?.carryingBody);
  const showCrosshair =
    !isIdle &&
    hud.phase !== 'gameover' &&
    !hud.inVehicle &&
    !hud.hijacking &&
    !hotelHandsBusy &&
    hud.adsBlend < 0.55 &&
    !hud.isSmoking &&
    (pointerLocked || gamepadConnected);
  const showRelockHint =
    !isIdle && hud.phase !== 'gameover' && !pointerLocked && !gamepadConnected;
  const sniperGlow =
    hud.mapId === 'cityscape' || hud.mapId === 'hotel' ? hud.sniperTension01 : 0;

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#090b0f] select-none"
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
            <div className="absolute left-1/2 top-0 -translate-x-1/2 w-[1.5px] h-1 bg-[#f4efe6]/80" />
            <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-[1.5px] h-1 bg-[#f4efe6]/80" />
            <div className="absolute top-1/2 left-0 -translate-y-1/2 h-[1.5px] w-1 bg-[#f4efe6]/80" />
            <div className="absolute top-1/2 right-0 -translate-y-1/2 h-[1.5px] w-1 bg-[#f4efe6]/80" />
          </div>
        </div>
      )}

      {/* Entry overlay: RED & WHITE 1970s Soviet constructivist title for THE HOTEL + map selector */}
      {isIdle && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-black/62">
          {selectedMap === 'hotel' ? (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-stretch border-2 border-[#f4efe6] bg-[#121418]/92 shadow-2xl">
                <div className="w-3 bg-[#b91c1c]" />
                <div className="px-7 py-4 flex flex-col items-center">
                  <div className="text-[11px] font-mono-hud tracking-[0.36em] text-[#b91c1c] font-bold uppercase mb-1">
                    ★ 1974 · КОРПУС А + ПРИСТРОЙКА ★
                  </div>
                  <div className="text-5xl font-black tracking-[0.28em] text-[#f4efe6]">
                    ГОСТИНИЦА
                  </div>
                  <div className="mt-1.5 w-full h-[2px] bg-[#b91c1c]" />
                  <div className="mt-1.5 text-[11px] font-mono-hud tracking-[0.34em] text-[#d6d0c4]">
                    THE HOTEL · НОМЕР 101 → ВОДОНАПОРНАЯ БАШНЯ
                  </div>
                </div>
              </div>
            </div>
          ) : selectedMap === 'warehouse_war' ? (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-stretch border-2 border-[#f4efe6]/80 bg-[#10141a]/92 shadow-2xl">
                <div className="w-3 bg-[#b91c1c]" />
                <div className="px-7 py-4 flex flex-col items-center">
                  <div className="text-[11px] font-mono-hud tracking-[0.34em] text-[#d6a346] font-bold uppercase mb-1">
                    3 FLOORS · FREIGHT ELEVATOR · 3-WAY WAR
                  </div>
                  <div className="text-5xl font-black tracking-[0.22em] text-[#f4efe6]">
                    THE WAREHOUSE
                  </div>
                  <div className="mt-1.5 w-full h-[2px] bg-[#b91c1c]" />
                  <div className="mt-1.5 text-[11px] font-mono-hud tracking-[0.26em] text-[#c7d0d9]">
                    F01 WAREHOUSE WAR → F02 SORTING DECK → F03 JUGGERNAUT
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-4xl font-bold tracking-[0.35em] text-[#f4efe6] drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
              {selectedMap === 'cityscape'
                ? 'THE CITYSCAPE'
                : selectedMap === 'warehouse'
                  ? 'СКЛАД · ARENA'
                  : selectedMap === 'skyscraper'
                    ? 'БАШНЯ · SKYSCRAPER'
                    : 'АРХИВ · ЗАЛ'}
            </div>
          )}

          {/* Map selector */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 px-4">
            <button
              type="button"
              data-testid="map-warehouse-war"
              onClick={() => handleSelectMap('warehouse_war')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'warehouse_war'
                  ? 'bg-[#b91c1c] border-[#f4efe6] text-[#f4efe6] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              THE WAREHOUSE · 3-WAY WAR
            </button>
            <button
              type="button"
              data-testid="map-hotel"
              onClick={() => handleSelectMap('hotel')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'hotel'
                  ? 'bg-[#b91c1c] border-[#f4efe6] text-[#f4efe6] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              ГОСТИНИЦА · THE HOTEL
            </button>
            <button
              type="button"
              data-testid="map-archive"
              onClick={() => handleSelectMap('archive_hall')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'archive_hall'
                  ? 'bg-[#f4efe6] border-[#b91c1c] text-[#111317] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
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
                  ? 'bg-[#f4efe6] border-[#b91c1c] text-[#111317] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              CITYSCAPE · РАЙОН
            </button>
            <button
              type="button"
              data-testid="map-warehouse"
              onClick={() => handleSelectMap('warehouse')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'warehouse'
                  ? 'bg-[#f4efe6] border-[#b91c1c] text-[#111317] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              СКЛАД · LEGACY
            </button>
            <button
              type="button"
              data-testid="map-skyscraper"
              onClick={() => handleSelectMap('skyscraper')}
              className={`px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border transition-colors ${
                selectedMap === 'skyscraper'
                  ? 'bg-[#f4efe6] border-[#b91c1c] text-[#111317] font-bold'
                  : 'bg-[#121418]/85 border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              БАШНЯ · SKYSCRAPER
            </button>
            {onOpenBehaviorLab && (
              <button
                type="button"
                data-testid="open-behavior-lab"
                onClick={onOpenBehaviorLab}
                className="px-4 py-2 text-xs font-mono-hud tracking-[0.22em] border bg-[#121418]/85 border-amber-400/50 text-amber-300 hover:bg-amber-950/40 transition-colors"
              >
                BEHAVIOR LAB
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="start-fight"
            onClick={handleStartFight}
            className="px-9 py-3 bg-[#f4efe6] hover:bg-[#b91c1c] text-[#111317] hover:text-[#f4efe6] border-2 border-[#b91c1c] text-xs font-mono-hud font-bold tracking-[0.28em] uppercase shadow-xl cursor-crosshair transition-colors"
          >
            {selectedMap === 'hotel'
              ? 'ВОЙТИ В НОМЕР 101 · A / КЛИК'
              : selectedMap === 'warehouse_war'
                ? 'ENTER THE WAREHOUSE · A / CLICK'
                : 'НАЧАТЬ · КНОПКА A ИЛИ КЛИК'}
          </button>

          <div className="text-[11px] font-mono-hud tracking-[0.16em] text-[#d6d0c4]/85 text-center max-w-2xl px-4">
            {selectedMap === 'hotel'
              ? 'WASD · ПРОБЕЛ · LT/ПКМ ПРИЦЕЛ · RT/ЛКМ ОГОНЬ · E/X ТЕЛЕФОН / СТОЛ / МЕШОК / ШКАФ · T СИГАРЕТА'
              : selectedMap === 'warehouse_war'
                ? 'WASD · SHIFT+A/SPACE WALL-RUN · A/SPACE JUMP & MOUNT · LT/RMB AIM · RT/LMB FIRE · E/X ELEVATOR · CLEAR FLOOR TO UNLOCK LIFT'
                : selectedMap === 'cityscape'
                  ? 'WASD · ПРОБЕЛ · LT/ПКМ ПРИЦЕЛ · Y АВТО · X/E ДЕЙСТВИЕ · T СИГАРЕТА · F/G ЗАНАЧКА'
                  : selectedMap === 'warehouse'
                    ? 'WASD · A/ПРОБЕЛ ПРЫЖОК И ПОДТЯГИВАНИЕ · LB/Q УКРЫТИЕ СЛЕВА · RB/E УКРЫТИЕ СПРАВА · LT/ПКМ ВЫГЛЯНУТЬ И ОГОНЬ · RS БЛИЖНИЙ БОЙ'
                    : selectedMap === 'skyscraper'
                      ? 'WASD · A/ПРОБЕЛ ПРЫЖОК, СТЕНЫ И ПОДТЯГИВАНИЕ · ЦЕЛЬ — ВЕРШИНА БАШНИ'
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
          <div className="px-5 py-2.5 bg-[#121418]/92 border-2 border-[#f4efe6]/70 text-[#f4efe6] text-xs font-mono-hud tracking-[0.22em] uppercase shadow-xl">
            {hud.mapId === 'hotel'
              ? 'НАЖМИТЕ ДЛЯ ПРИЦЕЛИВАНИЯ · E/X ТЕЛЕФОН / СТОЛ / ШКАФ'
              : 'НАЖМИТЕ ДЛЯ ПРИЦЕЛИВАНИЯ · WASD / ПРОБЕЛ / Y АВТО / E ДЕЙСТВИЕ'}
          </div>
        </button>
      )}

      {!isIdle && <DemoOverlay hud={hud} onRestart={() => window.location.reload()} />}
    </div>
  );
}
