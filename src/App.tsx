/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  Compass,
  Minus,
  Navigation,
  Plus,
  Radio,
  X,
} from 'lucide-react';
import { DrivingEngine, TelemetrySnapshot } from './sim/DrivingEngine';
import { MAP_SCALE, METRO_STATIONS, m2w, w2m } from './sim/mapData';
import { menuMusic } from './sim/menuMusic';
import { DemoDirector, isDemoMode, type DemoHudState } from './sim/demoMode';
import { demoAlbum } from './sim/demoAlbum';
import { DemoOverlay } from './ui/DemoOverlay';
import { CrtMenuMode, CrtMenuOverlay } from './ui/CrtMenuOverlay';

// Demo mode (?demo=1): arena-only, on foot, endless zombie waves. The
// main game is untouched when the param is absent.
const DEMO_MODE = isDemoMode();

const BLUEPRINT_IMAGE_URL = '/assets/tactical-map.png';

const MAP_ZOOM_LEVELS = [1.0, 1.4, 2.0, 2.8, 3.8, 5.2];
const DEFAULT_MINIMAP_ZOOM_IDX = 3; // 2.8x smaller default radius
const DEFAULT_EXPANDED_ZOOM_IDX = 2; // 2.0x focused radius when inspecting map

// The tactical map (scripts/render-tactical-map.py) is drawn from the
// game's own land/road/station data over this exact world rectangle, so
// world -> percent is a plain linear map and markers line up with the
// streets by construction. North is up: world -Z is the top edge.
// MAP_RECT must match the render script.
const MAP_RECT = { minX: -850, maxX: 2605, minZ: -770, maxZ: 849 };

function worldToPct(worldX: number, worldZ: number): { leftPct: number; topPct: number } {
  return {
    leftPct: ((worldX - MAP_RECT.minX) / (MAP_RECT.maxX - MAP_RECT.minX)) * 100,
    topPct: ((worldZ - MAP_RECT.minZ) / (MAP_RECT.maxZ - MAP_RECT.minZ)) * 100,
  };
}

function bpToPct(bpX: number, bpZ: number): { leftPct: number; topPct: number } {
  return worldToPct(m2w(bpX), m2w(bpZ));
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DrivingEngine | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    speedKmh: 0,
    gear: 'N',
    rpm: 860,
    health: 100,
    surface: 'asphalt',
    district: 'D2 · Central Reliquary & Cathedral Core',
    roadLabel: 'RD-05 · Reliquary Ring Boulevard',
    metroHint: '',
    interactPrompt: '',
    actionToast: '',
    gridPowerOnline: true,
    timeOfDay: 0.5,
    headlights: 'low',
    cameraPreset: 'chase',
    mapX: 0,
    mapZ: 96,
    headingRad: Math.PI * 0.42,
    carMapX: 0,
    carMapZ: 96,
    carHeadingRad: Math.PI * 0.42,
    slipRatio: 0,
    gamepadConnected: false,
    hasDriven: false,
    trainMode: false,
    trainSpeedKmh: 0,
    trainDoorsOpen: false,
    trainNextStation: 'Central Terminal',
    trainCurrentStation: '',
    trainDistToNextM: 0,
    trainSeated: false,
    trainCarIndex: 1,
    trainPassengerCount: 66,
    walkMode: false,
    walkPrompt: '',
    nearCar: false,
    nearOpenTrainDoor: false,
    activeTrafficCount: 92,
    pedestrianCount: 314,
    paused: true,
    carCallActive: false,
    carCallPointerAngleRad: 0,
    carCallDistM: 0,
    carCallBlocked: false,
    navActive: false,
    navLabel: '',
    navDistM: 0,
    navPointerAngleRad: 0,
    radioOn: false,
    radioStation: '',
    radioFreq: '',
    radioDj: '',
    radioTrack: '',
    npcSubtitle: '',
  });

  const [menuMode, setMenuMode] = useState<CrtMenuMode | null>(() =>
    typeof window !== 'undefined' && window.location.search.includes('stillMode=1')
      ? null
      : 'start'
  );
  const demoDirectorRef = useRef<DemoDirector | null>(null);
  const demoBegunRef = useRef(false);
  const [demoHud, setDemoHud] = useState<DemoHudState | null>(null);
  const [crtWarp, setCrtWarp] = useState(true);
  const [muted, setMuted] = useState(false);

  // District banner fades in when entering world or changing districts, then fades out moderately quickly
  const [districtVisible, setDistrictVisible] = useState(false);
  const districtFadeTimerRef = useRef<number | null>(null);
  const prevDistrictRef = useRef<string>('');

  // Map zoom (D-pad Left/Right & +/-)
  const [mapExpanded, setMapExpanded] = useState(false);
  const [mapImgFailed, setMapImgFailed] = useState(false);
  const [minimapZoomIdx, setMinimapZoomIdx] = useState(DEFAULT_MINIMAP_ZOOM_IDX);
  const [expandedZoomIdx, setExpandedZoomIdx] = useState(DEFAULT_EXPANDED_ZOOM_IDX);
  const [mapFocusPct, setMapFocusPct] = useState<{ leftPct: number; topPct: number }>({
    leftPct: 50,
    topPct: 50,
  });
  const dragPanRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startFocusLeft: number;
    startFocusTop: number;
  } | null>(null);

  // Navigation to train stations via the clickable map legend
  const [navStationId, setNavStationId] = useState<string | null>(null);
  const [legendSelIdx, setLegendSelIdx] = useState(0);
  const navStationIdRef = useRef<string | null>(null);
  navStationIdRef.current = navStationId;
  const legendSelIdxRef = useRef(0);
  legendSelIdxRef.current = legendSelIdx;
  const navExpectRef = useRef(false);

  const navigateToStation = (st: (typeof METRO_STATIONS)[number]) => {
    if (navStationIdRef.current === st.id) {
      engineRef.current?.clearNavTarget();
      setNavStationId(null);
      return;
    }
    navExpectRef.current = true;
    engineRef.current?.setNavTarget(st.x, st.z, `${st.code} · ${st.name}`);
    setNavStationId(st.id);
    const idx = METRO_STATIONS.findIndex((s) => s.id === st.id);
    if (idx >= 0) setLegendSelIdx(idx);
  };
  const navigateToStationRef = useRef(navigateToStation);
  navigateToStationRef.current = navigateToStation;

  // Engine auto-clears navigation on arrival — mirror that in the legend
  useEffect(() => {
    if (telemetry.navActive) {
      navExpectRef.current = false;
      return;
    }
    if (navStationId && !navExpectRef.current) setNavStationId(null);
  }, [telemetry.navActive, navStationId]);
  const mapViewportRef = useRef<HTMLDivElement | null>(null);

  const menuModeRef = useRef<CrtMenuMode | null>(menuMode);
  menuModeRef.current = menuMode;
  const mapExpandedRef = useRef(mapExpanded);
  mapExpandedRef.current = mapExpanded;
  const expandedZoomRef = useRef(2.0);

  const stepZoom = (delta: number) => {
    if (mapExpandedRef.current) {
      setExpandedZoomIdx((idx) =>
        Math.max(0, Math.min(MAP_ZOOM_LEVELS.length - 1, idx + delta))
      );
    } else {
      setMinimapZoomIdx((idx) =>
        Math.max(0, Math.min(MAP_ZOOM_LEVELS.length - 1, idx + delta))
      );
    }
  };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new DrivingEngine(
      el,
      (snap) => setTelemetry(snap),
      () => {
        if (menuModeRef.current === null && !DEMO_MODE) {
          setMapExpanded((prev) => !prev);
        }
      }
    );
    engine.setMapCallbacks({
      onZoomDelta: (delta) => stepZoom(delta),
      onLegendNav: (delta) =>
        setLegendSelIdx(
          (idx) => (idx + delta + METRO_STATIONS.length) % METRO_STATIONS.length
        ),
      onLegendConfirm: () => {
        const st = METRO_STATIONS[legendSelIdxRef.current];
        if (st) navigateToStationRef.current(st);
      },
      onPan: (lx, ly, dt) => {
        const zoom = expandedZoomRef.current;
        setMapFocusPct((prev) => ({
          leftPct: Math.max(-20, Math.min(220, prev.leftPct + (lx * 55 * dt) / zoom)),
          topPct: Math.max(-20, Math.min(130, prev.topPct + (ly * 55 * dt) / zoom)),
        }));
      },
      isExpanded: () => mapExpandedRef.current,
    });
    engine.setPaused(menuModeRef.current !== null);
    engineRef.current = engine;

    // Demo mode: build the wave director and start the demo album (it
    // plays under menus and gameplay alike; there is no other music in
    // the demo and no controls for it).
    let demoRaf = 0;
    let demoLast = performance.now();
    if (DEMO_MODE) {
      const director = new DemoDirector(engine);
      demoDirectorRef.current = director;
      demoAlbum.start();
      const loop = (nowMs: number) => {
        demoRaf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - demoLast) / 1000));
        demoLast = nowMs;
        if (menuModeRef.current === null && !engine.isPaused()) {
          if (!demoBegunRef.current) {
            demoBegunRef.current = true;
            director.begin();
          }
          director.update(dt);
        }
        if (demoBegunRef.current) {
          setDemoHud(director.getHudState());
        }
      };
      demoRaf = requestAnimationFrame(loop);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (mapExpandedRef.current) {
          setMapExpanded(false);
        } else if (menuModeRef.current === null) {
          setMenuMode('paused');
        } else if (menuModeRef.current === 'paused') {
          setMenuMode(null);
        }
        return;
      }
      if (menuModeRef.current !== null) return;
      if (e.code === 'KeyM') {
        if (!DEMO_MODE) setMapExpanded((prev) => !prev);
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd' || e.code === 'BracketRight') {
        stepZoom(1);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'BracketLeft') {
        stepZoom(-1);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      if (DEMO_MODE) {
        cancelAnimationFrame(demoRaf);
        demoDirectorRef.current?.dispose();
        demoDirectorRef.current = null;
        demoAlbum.dispose();
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setPaused(menuMode !== null);
  }, [menuMode]);

  // Menu music: the orchestral running list plays while a menu is on
  // screen (boot 'start' or 'paused') and stops in the world. No controls.
  // In demo mode the menu list never plays — the demo album runs instead.
  useEffect(() => {
    if (DEMO_MODE) return;
    if (menuMode !== null) menuMusic.start();
    else menuMusic.stop();
  }, [menuMode]);

  useEffect(() => {
    if (DEMO_MODE) demoAlbum.setMuted(muted);
    else menuMusic.setMuted(muted);
  }, [muted]);

  // Controller-only flow: A or Start on the pad enters the world from the
  // boot / pause menu — no mouse click needed.
  useEffect(() => {
    if (menuMode === null) return;
    let prev = false;
    const id = window.setInterval(() => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let pressed = false;
      for (const p of pads) {
        if (p && (p.buttons[0]?.pressed || p.buttons[9]?.pressed)) {
          pressed = true;
          break;
        }
      }
      if (pressed && !prev) setMenuMode(null);
      prev = pressed;
    }, 90);
    return () => window.clearInterval(id);
  }, [menuMode]);

  // Center expanded map cleanly around player when first opened
  useEffect(() => {
    if (mapExpanded) {
      setMapFocusPct(bpToPct(telemetry.mapX, telemetry.mapZ));
    }
  }, [mapExpanded]);

  // Show district name on world entry or district change, then fade out moderately quickly (~2.2s)
  useEffect(() => {
    if (menuMode !== null) {
      setDistrictVisible(false);
      if (districtFadeTimerRef.current !== null) {
        window.clearTimeout(districtFadeTimerRef.current);
        districtFadeTimerRef.current = null;
      }
      return;
    }

    const districtChanged = telemetry.district !== prevDistrictRef.current;
    if (districtChanged || prevDistrictRef.current === '') {
      prevDistrictRef.current = telemetry.district;
    }
    setDistrictVisible(true);
    if (districtFadeTimerRef.current !== null) {
      window.clearTimeout(districtFadeTimerRef.current);
    }
    districtFadeTimerRef.current = window.setTimeout(() => {
      setDistrictVisible(false);
    }, 2200);

    return () => {
      if (districtFadeTimerRef.current !== null) {
        window.clearTimeout(districtFadeTimerRef.current);
        districtFadeTimerRef.current = null;
      }
    };
  }, [telemetry.district, menuMode]);

  // Re-trigger district badge momentarily right as player resumes from START/PAUSED menu
  useEffect(() => {
    if (menuMode === null) {
      setDistrictVisible(true);
      if (districtFadeTimerRef.current !== null) {
        window.clearTimeout(districtFadeTimerRef.current);
      }
      districtFadeTimerRef.current = window.setTimeout(() => {
        setDistrictVisible(false);
      }, 2200);
    }
  }, [menuMode]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const playerPct = bpToPct(telemetry.mapX, telemetry.mapZ);
  const carPct = bpToPct(telemetry.carMapX, telemetry.carMapZ);
  const markerDeg = (-telemetry.headingRad * 180) / Math.PI;

  const navStation = navStationId
    ? METRO_STATIONS.find((s) => s.id === navStationId) ?? null
    : null;
  const navPct = navStation ? worldToPct(navStation.x, navStation.z) : null;
  const stationDistM = (st: (typeof METRO_STATIONS)[number]) =>
    Math.round(
      Math.hypot(w2m(st.x) - telemetry.mapX, w2m(st.z) - telemetry.mapZ) * MAP_SCALE
    );
  const nearestStationId = METRO_STATIONS.reduce(
    (best, st) => (stationDistM(st) < stationDistM(best) ? st : best),
    METRO_STATIONS[0]
  ).id;

  const minimapZoom = MAP_ZOOM_LEVELS[minimapZoomIdx];
  const minimapTxPct = 50 - minimapZoom * playerPct.leftPct;
  const minimapTyPct = 50 - minimapZoom * playerPct.topPct;

  const expandedZoom = MAP_ZOOM_LEVELS[expandedZoomIdx];
  expandedZoomRef.current = expandedZoom;
  const expandedTxPct = 50 - expandedZoom * mapFocusPct.leftPct;
  const expandedTyPct = 50 - expandedZoom * mapFocusPct.topPct;

  const rpmPct = telemetry.trainMode
    ? Math.min(100, Math.max(4, (Math.abs(telemetry.trainSpeedKmh) / 145) * 100))
    : telemetry.walkMode
    ? Math.min(100, Math.max(6, (telemetry.speedKmh / 30) * 100))
    : Math.min(100, Math.max(8, ((telemetry.rpm - 700) / 6900) * 100));

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#04070e]">
      {/* Dedicated Isolated Full-Viewport WebGL Canvas Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* TOP-LEFT: District Only — appears on entry/change and fades out moderately quickly */}
      {!menuMode && !DEMO_MODE && (
        <div
          className={`pointer-events-none fixed top-5 left-6 z-10 transition-opacity duration-700 ${
            districtVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="text-sm font-semibold tracking-wide text-slate-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
            {telemetry.trainMode
              ? telemetry.trainCurrentStation || telemetry.district
              : telemetry.district}
          </div>
        </div>
      )}

      {/* ON-SCREEN DIRECTIONAL POINTERS (CAR CALL + STATION NAVIGATION) */}
      {!menuMode && !DEMO_MODE && !mapExpanded && (telemetry.navActive || (telemetry.walkMode && telemetry.carCallActive)) && (
        <div className="pointer-events-none fixed top-6 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {telemetry.walkMode && telemetry.carCallActive && (
            <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded bg-slate-950/85 border border-amber-400/55 shadow-lg backdrop-blur-sm">
              <div
                className="w-5 h-5 flex items-center justify-center"
                style={{
                  transform: `rotate(${(telemetry.carCallPointerAngleRad * 180) / Math.PI}deg)`,
                }}
              >
                <svg viewBox="0 0 16 16" className="w-4 h-4">
                  <polygon points="8,1 14,14 8,11 2,14" fill="#fbbf24" />
                </svg>
              </div>
              <span className="text-xs font-mono-hud tracking-wide text-amber-200">
                CAR · {telemetry.carCallDistM}m{telemetry.carCallBlocked ? ' · NEAREST CURB' : ''}
              </span>
            </div>
          )}
          {telemetry.navActive && (
            <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded bg-slate-950/85 border border-cyan-400/60 shadow-lg backdrop-blur-sm">
              <div
                className="w-5 h-5 flex items-center justify-center"
                style={{
                  transform: `rotate(${(telemetry.navPointerAngleRad * 180) / Math.PI}deg)`,
                }}
              >
                <svg viewBox="0 0 16 16" className="w-4 h-4">
                  <polygon points="8,1 14,14 8,11 2,14" fill="#22d3ee" />
                </svg>
              </div>
              <span className="text-xs font-mono-hud tracking-wide text-cyan-100">
                {telemetry.navLabel} · {telemetry.navDistM}m
              </span>
            </div>
          )}
        </div>
      )}

      {/* CAR RADIO READOUT (DRIVING ONLY) */}
      {!menuMode && !telemetry.walkMode && !telemetry.trainMode && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2.5 px-3.5 py-1.5 rounded bg-slate-950/85 border border-white/15 shadow-lg backdrop-blur-sm max-w-[92vw]">
          <Radio
            className={`w-4 h-4 shrink-0 ${telemetry.radioOn ? 'text-cyan-300' : 'text-slate-500'}`}
          />
          {telemetry.radioOn ? (
            <span className="text-xs font-mono-hud tracking-wide text-slate-100 truncate">
              {telemetry.radioFreq} · {telemetry.radioStation}
              <span className="text-slate-400"> — {telemetry.radioTrack}</span>
            </span>
          ) : (
            <span className="text-xs font-mono-hud tracking-wide text-slate-400">
              RADIO OFF
            </span>
          )}
          <span className="text-[10px] text-slate-500 font-mono-hud shrink-0 hidden sm:inline">
            N/B station · P power
          </span>
        </div>
      )}

      {/* TRANSIENT NPC SUBTITLE / INTERACTION / TOAST */}
      {!menuMode && (telemetry.interactPrompt || telemetry.actionToast || telemetry.npcSubtitle) && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {telemetry.npcSubtitle && (
            <div className="bg-black/80 border border-white/15 px-3.5 py-1.5 text-xs italic tracking-wide text-slate-100 shadow-lg backdrop-blur-sm">
              “{telemetry.npcSubtitle}”
            </div>
          )}
          {telemetry.interactPrompt && (
            <div className="bg-slate-950/85 border border-amber-400/60 px-4 py-2 text-xs font-mono-hud tracking-wide text-amber-200 shadow-lg backdrop-blur-sm">
              {telemetry.interactPrompt}
            </div>
          )}
          {telemetry.actionToast && (
            <div className="bg-slate-950/90 border border-cyan-400/55 px-4 py-2 text-xs font-medium tracking-wide text-cyan-100 shadow-lg backdrop-blur-sm">
              {telemetry.actionToast}
            </div>
          )}
        </div>
      )}

      {/* BOTTOM-LEFT: Zoomable Smaller-Radius Minimap + On-Foot Call Car Button */}
      {!menuMode && !DEMO_MODE && (
        <div className="fixed bottom-5 left-5 z-10 flex flex-col items-start gap-2">
          {telemetry.walkMode && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.callCar()}
                className="px-3 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold tracking-wide flex items-center gap-1.5 shadow-lg transition-colors"
              >
                <Car className="w-3.5 h-3.5" />
                <span>Call Car</span>
              </button>
              {telemetry.nearCar && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.enterCar()}
                  className="px-3 py-1.5 rounded-md bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold tracking-wide flex items-center gap-1.5 shadow-lg transition-colors"
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>Enter Car</span>
                </button>
              )}
            </div>
          )}

          <div
            role="button"
            tabIndex={0}
            onClick={() => setMapExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setMapExpanded(true);
              }
            }}
            onWheel={(e) => {
              e.preventDefault();
              stepZoom(e.deltaY < 0 ? 1 : -1);
            }}
            aria-label="Open Island Blueprint Map"
            className="relative group w-48 h-28 rounded-lg overflow-hidden border border-white/20 bg-[#070d15]/95 shadow-xl cursor-pointer transition-transform duration-150 hover:border-sky-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {/* Player-centered zoomed map canvas */}
            <div
              className="absolute inset-0 origin-top-left transition-transform duration-150 ease-out"
              style={{
                transform: `translate(${minimapTxPct}%, ${minimapTyPct}%) scale(${minimapZoom})`,
              }}
            >
              {!mapImgFailed ? (
                <img
                  src={BLUEPRINT_IMAGE_URL}
                  alt="Island Map"
                  referrerPolicy="no-referrer"
                  onError={() => setMapImgFailed(true)}
                  className="w-full h-full object-fill opacity-85 select-none pointer-events-none"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-500">
                  <Compass className="w-5 h-5" />
                </div>
              )}

              {/* Navigation route line to the selected station */}
              {navStation && navPct && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <line
                    x1={playerPct.leftPct}
                    y1={playerPct.topPct}
                    x2={navPct.leftPct}
                    y2={navPct.topPct}
                    stroke="#22d3ee"
                    strokeWidth={0.5 / minimapZoom}
                    strokeDasharray={`${1.8 / minimapZoom} ${1.2 / minimapZoom}`}
                    strokeLinecap="round"
                    opacity={0.9}
                  />
                </svg>
              )}

              {/* Train station pins */}
              {METRO_STATIONS.map((st) => {
                const pos = worldToPct(st.x, st.z);
                const isTarget = navStationId === st.id;
                return (
                  <div
                    key={st.id}
                    className={`absolute rounded-full bg-cyan-400 border border-slate-950 pointer-events-none ${
                      isTarget
                        ? 'w-3.5 h-3.5 ring-2 ring-cyan-200 animate-pulse'
                        : 'w-2.5 h-2.5'
                    }`}
                    style={{
                      left: `${pos.leftPct}%`,
                      top: `${pos.topPct}%`,
                      transform: `translate(-50%, -50%) scale(${1 / minimapZoom})`,
                    }}
                  />
                );
              })}

              {/* Car marker when outside vehicle */}
              {(telemetry.walkMode || telemetry.trainMode) && (
                <div
                  className="absolute w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-950 pointer-events-none"
                  style={{
                    left: `${carPct.leftPct}%`,
                    top: `${carPct.topPct}%`,
                    transform: `translate(-50%, -50%) scale(${1 / minimapZoom})`,
                  }}
                />
              )}

              {/* Player heading marker */}
              <div
                className="absolute w-4 h-4 pointer-events-none"
                style={{
                  left: `${playerPct.leftPct}%`,
                  top: `${playerPct.topPct}%`,
                  transform: `translate(-50%, -50%) scale(${1 / minimapZoom}) rotate(${markerDeg}deg)`,
                }}
              >
                <svg viewBox="0 0 16 16" className="w-full h-full drop-shadow-[0_0_4px_rgba(0,0,0,0.95)]">
                  <polygon
                    points="8,1 14,14 8,11 2,14"
                    fill={telemetry.trainMode ? '#22d3ee' : '#38bdf8'}
                    stroke="#ffffff"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
            </div>

            {/* Subtle zoom controls & zoom badge */}
            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                aria-label="Zoom out map"
                onClick={(e) => {
                  e.stopPropagation();
                  stepZoom(-1);
                }}
                className="w-5 h-5 rounded bg-black/75 hover:bg-black text-slate-200 flex items-center justify-center border border-white/10"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Zoom in map"
                onClick={(e) => {
                  e.stopPropagation();
                  stepZoom(1);
                }}
                className="w-5 h-5 rounded bg-black/75 hover:bg-black text-slate-200 flex items-center justify-center border border-white/10"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="pointer-events-none absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono-hud text-slate-300">
              {minimapZoom.toFixed(1)}×
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM-RIGHT: Minimal Speedometer Only */}
      {!menuMode && (
        <div className="pointer-events-none fixed bottom-5 right-6 z-10 flex flex-col items-end">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display font-mono-hud text-5xl font-semibold tracking-tight text-slate-50 leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              {telemetry.trainMode ? Math.abs(telemetry.trainSpeedKmh) : telemetry.speedKmh}
            </span>
            <span className="text-[11px] font-mono-hud text-slate-400 uppercase tracking-wider">
              km/h
            </span>
          </div>
          <div className="mt-2 w-36 h-1 bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                telemetry.trainMode
                  ? 'bg-cyan-400'
                  : telemetry.walkMode
                  ? 'bg-emerald-400'
                  : rpmPct > 86
                  ? 'bg-red-500'
                  : 'bg-slate-100'
              }`}
              style={{ width: `${rpmPct}%` }}
            />
          </div>
        </div>
      )}

      {/* EXPANDED INTERACTIVE MAP & LEGEND SELECTOR */}
      {mapExpanded && !DEMO_MODE && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4 md:p-6"
          onClick={() => setMapExpanded(false)}
        >
          <div
            className="relative max-w-7xl w-full rounded-xl overflow-hidden border border-white/15 bg-[#090f17] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#070c12]">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-slate-100">Map</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepZoom(-1)}
                  aria-label="Zoom out"
                  className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-slate-200 transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono-hud text-slate-300 w-10 text-center">
                  {expandedZoom.toFixed(1)}×
                </span>
                <button
                  type="button"
                  onClick={() => stepZoom(1)}
                  aria-label="Zoom in"
                  className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-slate-200 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMapFocusPct(playerPct);
                  }}
                  title="Center on Player"
                  className="ml-1 px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-xs text-slate-200 flex items-center gap-1 transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Center</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapExpanded(false)}
                  aria-label="Close Map"
                  className="ml-1 p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Zoomable/Pannable Map + Clickable Legend */}
            <div className="flex flex-col lg:flex-row">
              <div
                ref={mapViewportRef}
                onWheel={(e) => {
                  e.preventDefault();
                  stepZoom(e.deltaY < 0 ? 1 : -1);
                }}
                onPointerDown={(e) => {
                  dragPanRef.current = {
                    active: true,
                    startX: e.clientX,
                    startY: e.clientY,
                    startFocusLeft: mapFocusPct.leftPct,
                    startFocusTop: mapFocusPct.topPct,
                  };
                }}
                onPointerMove={(e) => {
                  const drag = dragPanRef.current;
                  const box = mapViewportRef.current;
                  if (!drag?.active || !box) return;
                  const dxPct = ((e.clientX - drag.startX) / Math.max(1, box.clientWidth)) * (100 / expandedZoom);
                  const dyPct = ((e.clientY - drag.startY) / Math.max(1, box.clientHeight)) * (100 / expandedZoom);
                  setMapFocusPct({
                    leftPct: Math.max(-20, Math.min(220, drag.startFocusLeft - dxPct)),
                    topPct: Math.max(-20, Math.min(130, drag.startFocusTop - dyPct)),
                  });
                }}
                onPointerUp={() => {
                  if (dragPanRef.current) dragPanRef.current.active = false;
                }}
                onPointerLeave={() => {
                  if (dragPanRef.current) dragPanRef.current.active = false;
                }}
                className="relative w-full flex-1 aspect-[16/9] lg:aspect-auto lg:min-h-[560px] bg-[#060b12] overflow-hidden cursor-grab active:cursor-grabbing select-none"
              >
                <div
                  className="absolute inset-0 origin-top-left transition-transform duration-150 ease-out"
                  style={{
                    transform: `translate(${expandedTxPct}%, ${expandedTyPct}%) scale(${expandedZoom})`,
                  }}
                >
                  <img
                    src={BLUEPRINT_IMAGE_URL}
                    alt="Island Map"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-fill select-none pointer-events-none"
                  />

                  {/* Navigation route line to the selected station */}
                  {navStation && navPct && (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none z-10"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      <line
                        x1={playerPct.leftPct}
                        y1={playerPct.topPct}
                        x2={navPct.leftPct}
                        y2={navPct.topPct}
                        stroke="#22d3ee"
                        strokeWidth={0.4 / expandedZoom}
                        strokeDasharray={`${1.6 / expandedZoom} ${1.1 / expandedZoom}`}
                        strokeLinecap="round"
                        opacity={0.9}
                      />
                    </svg>
                  )}

                  {/* Clickable train station pins */}
                  {METRO_STATIONS.map((st) => {
                    const pos = worldToPct(st.x, st.z);
                    const isTarget = navStationId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        title={`${st.code} · ${st.name} — click to navigate`}
                        aria-label={`Navigate to ${st.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateToStation(st);
                        }}
                        className={`absolute z-20 flex items-center justify-center rounded-full border shadow-md cursor-pointer transition-colors ${
                          isTarget
                            ? 'w-7 h-7 bg-cyan-300 border-white ring-4 ring-cyan-400/50 animate-pulse text-slate-950'
                            : 'w-6 h-6 bg-cyan-500/90 border-slate-950 text-slate-950 hover:bg-cyan-300'
                        }`}
                        style={{
                          left: `${pos.leftPct}%`,
                          top: `${pos.topPct}%`,
                          transform: `translate(-50%, -50%) scale(${1 / expandedZoom})`,
                        }}
                      >
                        <span className="text-[9px] font-bold font-mono-hud leading-none">
                          {st.code.replace('STN-', '')}
                        </span>
                      </button>
                    );
                  })}

                  {/* Live Car Blip (present on map & Call Your Car) */}
                  <div
                    title="Your Car"
                    className={`absolute flex items-center justify-center rounded-full border border-white/90 shadow-md pointer-events-none z-20 ${
                      telemetry.carCallActive
                        ? 'w-6 h-6 bg-amber-400 text-slate-950 ring-4 ring-amber-400/50 animate-pulse'
                        : 'w-5 h-5 bg-amber-500 text-slate-950'
                    }`}
                    style={{
                      left: `${carPct.leftPct}%`,
                      top: `${carPct.topPct}%`,
                      transform: `translate(-50%, -50%) scale(${1 / expandedZoom})`,
                    }}
                  >
                    <Car className="w-3 h-3" />
                  </div>

                  {/* Player Arrow */}
                  <div
                    className="absolute w-6 h-6 pointer-events-none z-30"
                    style={{
                      left: `${playerPct.leftPct}%`,
                      top: `${playerPct.topPct}%`,
                      transform: `translate(-50%, -50%) scale(${1 / expandedZoom}) rotate(${markerDeg}deg)`,
                    }}
                  >
                    <svg viewBox="0 0 16 16" className="w-full h-full drop-shadow-[0_0_6px_rgba(0,0,0,0.95)]">
                      <polygon
                        points="8,1 14,14 8,11 2,14"
                        fill={telemetry.trainMode ? '#22d3ee' : '#38bdf8'}
                        stroke="#ffffff"
                        strokeWidth="1.2"
                      />
                    </svg>
                  </div>
                </div>
              </div>

              {/* CLICKABLE LEGEND — TRAIN SYSTEM NAVIGATION */}
              <aside className="lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#070c12] flex flex-col min-h-0">
                <div className="px-3.5 pt-3 pb-2">
                  <div className="text-xs font-semibold tracking-wide text-slate-100">
                    Legend
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5 text-[11px] text-slate-300">
                    <div className="flex items-center gap-2">
                      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
                        <polygon points="8,1 14,14 8,11 2,14" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.2" />
                      </svg>
                      <span>You</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 shrink-0 rounded-sm bg-amber-400 border border-slate-950 inline-block" />
                      <span>Your Car</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 shrink-0 rounded-full bg-cyan-400 border border-slate-950 inline-block" />
                      <span>Metro Station</span>
                    </div>
                  </div>
                </div>
                <div className="px-3.5 pt-1 pb-1.5 text-[10px] font-semibold tracking-[0.14em] text-cyan-300/90">
                  TRAIN SYSTEM — CLICK A STATION TO NAVIGATE
                </div>
                <div className="flex-1 overflow-y-auto px-2 pb-2 flex flex-col gap-1 max-h-[38vh] lg:max-h-[430px]">
                  {METRO_STATIONS.map((st, idx) => {
                    const isTarget = navStationId === st.id;
                    const isSelected = legendSelIdx === idx;
                    const isNearest = nearestStationId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onMouseEnter={() => setLegendSelIdx(idx)}
                        onClick={() => navigateToStation(st)}
                        className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors ${
                          isTarget
                            ? 'bg-cyan-400/15 border-cyan-300/60'
                            : isSelected
                            ? 'bg-white/10 border-white/35'
                            : 'bg-white/[0.03] border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-200 text-[10px] font-mono-hud font-semibold shrink-0">
                            {st.code}
                          </span>
                          <span className="text-xs font-medium text-slate-100 leading-tight flex-1">
                            {st.name}
                          </span>
                          {isNearest && !isTarget && (
                            <span className="text-[9px] font-semibold tracking-wider text-emerald-300 shrink-0">
                              NEAREST
                            </span>
                          )}
                          {isTarget && (
                            <span className="text-[9px] font-semibold tracking-wider text-cyan-200 shrink-0">
                              NAVIGATING
                            </span>
                          )}
                          <span className="text-[11px] font-mono-hud text-slate-300 shrink-0">
                            {stationDistM(st)}m
                          </span>
                        </div>
                        <div className="mt-0.5 pl-[52px] text-[10px] text-slate-400 leading-tight">
                          {st.district}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="px-3.5 py-2.5 border-t border-white/10">
                  {navStation ? (
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.clearNavTarget();
                        setNavStationId(null);
                      }}
                      className="w-full px-3 py-1.5 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold tracking-wide transition-colors"
                    >
                      Clear Navigation · {navStation.code}
                    </button>
                  ) : (
                    <div className="text-[10px] leading-relaxed text-slate-400">
                      Controller: left stick pans, D-pad ↑↓ picks a station, A navigates, B closes. Mouse: click a
                      station or its pin on the map.
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}

      {/* Controller connected: this is a pad-first game — hide the mouse cursor */}
      {telemetry.gamepadConnected && <style>{'*{cursor:none !important}'}</style>}

      {/* DEMO HUD (arena demo only) */}
      {DEMO_MODE && !menuMode && demoHud && (
        <DemoOverlay hud={demoHud} onRestart={() => window.location.reload()} />
      )}

      {/* 3D FLOATING CRT MENU (START ON BOOT, PAUSED ON ESC) */}
      {menuMode !== null && (
        <CrtMenuOverlay
          mode={menuMode}
          crtWarp={crtWarp}
          audioEnabled={!muted}
          onEnterWorld={() => setMenuMode(null)}
          onToggleCrtWarp={() => setCrtWarp((w) => !w)}
          onToggleAudio={toggleMute}
        />
      )}
    </div>
  );
}
