import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WallRunEngine } from '../lab/WallRunEngine';
import { demoAlbum } from '../sim/demoAlbum';
import type { DemoHudState, DemoMapId } from '../sim/demo2Mode';
import { CrtMenuOverlay, type CrtMenuEntry } from './CrtMenuOverlay';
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
  cigInHand: false,
  cigBurn01: 0,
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
  if (m === 'warehouse_horror' || m === 'horror') return 'warehouse_horror';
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
  const [crtWarp, setCrtWarp] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const pulseTimerRef = useRef<number | null>(null);

  // ---- Start-button pause (Lotty, Dec 1): Start/Esc freezes the run and
  // shows the CRT menu in ПАУЗА mode; the only new route back to the main
  // menu is the deliberate ВЫЙТИ В МЕНЮ row inside that pause menu. ----
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const phaseRef = useRef(hud.phase);
  phaseRef.current = hud.phase;
  const hotelWorkRef = useRef(false);
  hotelWorkRef.current = Boolean(hud.hotel?.workActive);

  const enterPause = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
    engineRef.current?.setDemoPaused(true);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }, []);

  const resumeGame = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    engineRef.current?.setDemoPaused(false);
    engineRef.current?.requestPointerLock();
  }, []);

  // Gamepad Start (button 9) toggles pause; B (button 1) resumes from pause.
  // Edge-triggered: holding Start never strobes. Pause only engages during
  // active play (combat/breather) — never at the main menu or the death gate.
  useEffect(() => {
    let raf = 0;
    let prevStart = false;
    let prevB = false;
    const poll = () => {
      raf = requestAnimationFrame(poll);
      let startDown = false;
      let bDown = false;
      const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
      if (pads) {
        for (const p of pads) {
          if (p && p.connected) {
            startDown = Boolean(p.buttons[9]?.pressed);
            bDown = Boolean(p.buttons[1]?.pressed);
            break;
          }
        }
      }
      const startEdge = startDown && !prevStart;
      const bEdge = bDown && !prevB;
      prevStart = startDown;
      prevB = bDown;
      if (pausedRef.current) {
        if (startEdge || bEdge) resumeGame();
      } else if (startEdge) {
        const ph = phaseRef.current;
        if (ph === 'combat' || ph === 'breather') enterPause();
      }
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [enterPause, resumeGame]);

  // Esc pauses / resumes. In hotel work mode Esc belongs to the engine
  // (exit work), so it is left alone there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      if (pausedRef.current) {
        resumeGame();
        return;
      }
      if (hotelWorkRef.current) return; // Esc exits hotel work mode (engine's key)
      const ph = phaseRef.current;
      if (ph === 'combat' || ph === 'breather') enterPause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enterPause, resumeGame]);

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
            prev.cigInHand === nextHud.cigInHand &&
            Math.abs(prev.cigBurn01 - nextHud.cigBurn01) < 0.015 &&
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

  const handleStartFight = (mapOverride?: DemoMapId) => {
    const activeMap = mapOverride ?? selectedMap;
    if (activeMap !== 'hotel') {
      demoAlbum.setMusicYielded(false);
      demoAlbum.start();
    } else {
      demoAlbum.setMusicYielded(true);
    }
    engineRef.current?.startFight();
    engineRef.current?.requestPointerLock();
  };

  const handleRestartRun = () => {
    engineRef.current?.restartCurrentRun();
    handleStartFight();
  };

  const handleExitToMenu = () => {
    engineRef.current?.stopToIdle();
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  };

  const menuEntries = useMemo<CrtMenuEntry[]>(
    () => [
      { id: 'warehouse_war', label: 'СКЛАД · ТРЁХСТОРОННЯЯ ВОЙНА', glyph: 'building', kind: 'enter' },
      { id: 'hotel', label: 'ГОСТИНИЦА · НОМЕР 101', glyph: 'door', kind: 'enter' },
      { id: 'archive_hall', label: 'АРХИВ · ЗАЛ', glyph: 'skull', kind: 'enter' },
      { id: 'cityscape', label: 'ГОРОД · РАЙОН', glyph: 'buildings', kind: 'enter' },
      { id: 'warehouse', label: 'СКЛАД · АРЕНА', glyph: 'crate', kind: 'enter' },
      { id: 'skyscraper', label: 'БАШНЯ · НЕБОСКРЁБ', glyph: 'tower', kind: 'enter' },
      { id: 'warehouse_horror', label: 'ТЁМНЫЙ СКЛАД · ЛИФТ', glyph: 'eye', kind: 'enter' },
      { id: 'behavior_lab', label: 'ЛАБОРАТОРИЯ ПОВЕДЕНИЯ', glyph: 'flask', kind: 'enter' },
      { id: 'crt_warp', label: 'ИСКАЖЕНИЕ ЭЛТ', glyph: 'wavy_lines', kind: 'toggle', value: crtWarp },
      { id: 'audio', label: 'ЗВУК', glyph: 'speaker', kind: 'toggle', value: audioEnabled },
    ],
    [crtWarp, audioEnabled],
  );

  const handleSelectMenuEntry = (id: string) => {
    if (id === 'crt_warp') {
      setCrtWarp((prev) => !prev);
      return;
    }
    if (id === 'audio') {
      setAudioEnabled((prev) => {
        const next = !prev;
        engineRef.current?.setMuted(!next);
        demoAlbum.setMuted(!next);
        return next;
      });
      return;
    }
    if (id === 'behavior_lab') {
      onOpenBehaviorLab?.();
      return;
    }
    if (
      id === 'warehouse_war' ||
      id === 'hotel' ||
      id === 'archive_hall' ||
      id === 'cityscape' ||
      id === 'warehouse' ||
      id === 'skyscraper' ||
      id === 'warehouse_horror'
    ) {
      handleSelectMap(id);
      handleStartFight(id);
    }
  };

  const pauseEntries = useMemo<CrtMenuEntry[]>(
    () => [
      { id: 'resume', label: 'ПРОДОЛЖИТЬ', glyph: 'play', kind: 'enter' },
      { id: 'exit_to_menu', label: 'ВЫЙТИ В МЕНЮ', glyph: 'door', kind: 'enter' },
      { id: 'crt_warp', label: 'ИСКАЖЕНИЕ ЭЛТ', glyph: 'wavy_lines', kind: 'toggle', value: crtWarp },
      { id: 'audio', label: 'ЗВУК', glyph: 'speaker', kind: 'toggle', value: audioEnabled },
    ],
    [crtWarp, audioEnabled],
  );

  const handleSelectPauseEntry = (id: string) => {
    if (id === 'resume') {
      resumeGame();
      return;
    }
    if (id === 'exit_to_menu') {
      // Deliberate selection — the pause menu's only exit route. Unfreeze
      // first, then stop the run to idle so the СТАРТ menu takes over.
      pausedRef.current = false;
      setPaused(false);
      engineRef.current?.setDemoPaused(false);
      handleExitToMenu();
      return;
    }
    handleSelectMenuEntry(id); // crt_warp / audio toggles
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
    !paused &&
    hud.phase !== 'gameover' &&
    !hud.inVehicle &&
    !hud.hijacking &&
    !hotelHandsBusy &&
    hud.adsBlend < 0.55 &&
    !hud.isSmoking &&
    (pointerLocked || gamepadConnected);
  const showRelockHint =
    !isIdle && !paused && hud.phase !== 'gameover' && !pointerLocked && !gamepadConnected;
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

      {/* Front door CRT computer menu (Deliverable B) */}
      {isIdle && (
        <CrtMenuOverlay
          mode="start"
          entries={menuEntries}
          crtWarp={crtWarp}
          audioEnabled={audioEnabled}
          onSelectEntry={handleSelectMenuEntry}
        />
      )}

      {/* Start-button pause: same CRT computer, ПАУЗА mode */}
      {paused && !isIdle && (
        <CrtMenuOverlay
          mode="paused"
          entries={pauseEntries}
          crtWarp={crtWarp}
          audioEnabled={audioEnabled}
          onSelectEntry={handleSelectPauseEntry}
        />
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

      {!isIdle && (
        <DemoOverlay
          hud={hud}
          onRestart={handleRestartRun}
          onExitToMenu={handleExitToMenu}
        />
      )}
    </div>
  );
}
