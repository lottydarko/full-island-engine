// Demo HUD — wave / remaining / health, dopamine + overdrive, cigarettes,
// vehicles, sniper/snatch-van alerts, inline SVG Xbox button prompts,
// and Russian quip subtitles. Strictly NO numeric family suspicion/trust shown.

import React from 'react';
import type { DemoHudState } from '../sim/demo2Mode';

function XboxIcon({ label, color }: { label: string; color: string }) {
  const isTrigger = label === 'LT' || label === 'RT';
  return (
    <svg
      width={isTrigger ? 24 : 18}
      height={18}
      viewBox={isTrigger ? '0 0 24 18' : '0 0 18 18'}
      className="inline-block shrink-0 align-middle"
      aria-hidden="true"
    >
      {isTrigger ? (
        <rect
          x="1"
          y="2"
          width="22"
          height="14"
          rx="3"
          fill="#0b1016"
          stroke={color}
          strokeWidth="1.4"
        />
      ) : (
        <circle
          cx="9"
          cy="9"
          r="7.8"
          fill="#0b1016"
          stroke={color}
          strokeWidth="1.5"
        />
      )}
      <text
        x={isTrigger ? '12' : '9'}
        y="12.2"
        textAnchor="middle"
        fill={color}
        fontSize="8.5"
        fontWeight="700"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

const GATE_MAP_LABELS: Record<DemoHudState['mapId'], string> = {
  warehouse_war: 'СКЛАД · ТРЁХСТОРОННЯЯ ВОЙНА',
  warehouse_horror: 'ТЁМНЫЙ СКЛАД · ЛИФТ',
  hotel: 'ГОСТИНИЦА · НОМЕР 101',
  archive_hall: 'АРХИВ · ЗАЛ',
  cityscape: 'ГОРОД · РАЙОН',
  warehouse: 'СКЛАД · АРЕНА',
  skyscraper: 'БАШНЯ · НЕБОСКРЁБ',
};

export function DemoOverlay({
  hud,
  onRestart,
  onExitToMenu,
}: {
  hud: DemoHudState;
  onRestart: () => void;
  onExitToMenu: () => void;
}) {
  const [gateIndex, setGateIndex] = React.useState(0);
  const gateIndexRef = React.useRef(0);
  gateIndexRef.current = gateIndex;
  const callbacksRef = React.useRef({ onRestart, onExitToMenu });
  callbacksRef.current = { onRestart, onExitToMenu };

  const isGameoverGate =
    hud.phase === 'gameover' && hud.mapId !== 'cityscape' && hud.mapId !== 'skyscraper';

  React.useEffect(() => {
    if (!isGameoverGate) return;
    setGateIndex(0);
    gateIndexRef.current = 0;

    const activate = (idx: number) => {
      if (idx === 0) {
        callbacksRef.current.onRestart();
      } else {
        callbacksRef.current.onExitToMenu();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        e.preventDefault();
        setGateIndex((prev) => (prev + 1) % 2);
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        e.preventDefault();
        setGateIndex((prev) => (prev + 1) % 2);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        activate(gateIndexRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Edge-triggered gamepad polling (initializes pressed states on gate open so held inputs never fire immediately)
    const initialPad =
      typeof navigator !== 'undefined' ? (navigator.getGamepads?.()[0] ?? null) : null;
    let prevUp = Boolean(initialPad?.buttons[12]?.pressed || (initialPad?.axes[1] ?? 0) < -0.55);
    let prevDown = Boolean(initialPad?.buttons[13]?.pressed || (initialPad?.axes[1] ?? 0) > 0.55);
    let prevA = Boolean(initialPad?.buttons[0]?.pressed);
    let rafId = 0;
    const pollPad = () => {
      const pad =
        typeof navigator !== 'undefined' ? (navigator.getGamepads?.()[0] ?? null) : null;
      if (pad) {
        const upNow = Boolean(pad.buttons[12]?.pressed || (pad.axes[1] ?? 0) < -0.55);
        const downNow = Boolean(pad.buttons[13]?.pressed || (pad.axes[1] ?? 0) > 0.55);
        const aNow = Boolean(pad.buttons[0]?.pressed);
        if ((upNow && !prevUp) || (downNow && !prevDown)) {
          setGateIndex((prev) => (prev + 1) % 2);
        }
        if (aNow && !prevA) {
          activate(gateIndexRef.current);
          return;
        }
        prevUp = upNow;
        prevDown = downNow;
        prevA = aNow;
      } else {
        prevUp = false;
        prevDown = false;
        prevA = false;
      }
      rafId = window.requestAnimationFrame(pollPad);
    };
    rafId = window.requestAnimationFrame(pollPad);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.cancelAnimationFrame(rafId);
    };
  }, [isGameoverGate]);
  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const healthColor =
    hud.health <= 25 ? 'bg-red-500' : hud.health <= 50 ? 'bg-amber-400' : 'bg-emerald-400';

  const dopaminePct = Math.max(0, Math.min(100, hud.dopamine));
  const overdrivePct = Math.max(0, Math.min(100, ((hud.dopamine - 100) / 55) * 100));
  const dopamineColor =
    hud.dopamine > 100
      ? 'bg-emerald-300'
      : hud.dopamine >= 65
        ? 'bg-amber-300'
        : hud.dopamine >= 35
          ? 'bg-amber-500/90'
          : 'bg-rose-700';

  const isCity = hud.mapId === 'cityscape';
  const isHotel = hud.mapId === 'hotel';
  const hotel = isHotel ? hud.hotel : null;
  const ww =
    hud.mapId === 'warehouse_war' || hud.mapId === 'warehouse_horror' ? hud.warehouseWar : null;
  const jugPct =
    ww && ww.juggernautMaxHp > 0
      ? Math.max(0, Math.min(100, (ww.juggernautHp / ww.juggernautMaxHp) * 100))
      : 0;
  const vehHpPct =
    hud.vehicleMaxHp > 0 ? Math.max(0, Math.min(100, (hud.vehicleHp / hud.vehicleMaxHp) * 100)) : 0;
  const cigsCount = Number.isFinite(hud.cigarettes) ? hud.cigarettes : 0;
  const packLeft = Number.isFinite(hud.cigarettePackLeft) ? hud.cigarettePackLeft : 0;
  const packSize = Number.isFinite(hud.cigarettePackSize) && hud.cigarettePackSize > 0 ? hud.cigarettePackSize : 7;
  const subtitleLine = hud.subtitleEn ?? hud.quipEn;

  const hotelFloorLabel = hotel
    ? hotel.currentFloor === 0
      ? '0 · ФОЙЕ'
      : hotel.currentFloor >= hotel.totalFloors
        ? 'КРЫША'
        : `${hotel.currentFloor} / ${hotel.totalFloors}`
    : '';
  const hotelWorkTitle = hotel
    ? hotel.workStage === 'weigh'
      ? 'ВЗВЕШИВАНИЕ · ВЕСЫ'
      : hotel.workStage === 'bag'
        ? 'ФАСОВКА · ПАКЕТЫ'
        : hotel.workStage === 'count_supplier'
          ? 'СЧЁТ · ДОЛЯ ПОСТАВЩИКА (СНАЧАЛА)'
          : hotel.workStage === 'count_profit'
            ? 'СЧЁТ · ТВОЯ ПРИБЫЛЬ'
            : ''
    : '';

  const bloodAlpha = Math.max(0, Math.min(0.78, hud.bloodSplatterAlpha ?? 0));
  const bloodDripPx = (hud.bloodSplatterDrip01 ?? 0) * 18;
  const bloodFlipX = (hud.bloodSplatterSeed ?? 1) % 2 === 0 ? -1 : 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Smooth close/moderate-range wet dark-maroon outer-edge camera blood splatter (never blocks center!) */}
      {bloodAlpha > 0.01 && hud.phase !== 'gameover' && (
        <svg
          className="pointer-events-none fixed inset-0 w-full h-full"
          viewBox="0 0 1000 562"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            opacity: bloodAlpha,
            transform: `scaleX(${bloodFlipX}) translateY(${bloodDripPx.toFixed(1)}px)`,
            transition: 'opacity 140ms ease-out',
          }}
        >
          <defs>
            <radialGradient id="wetBloodDrop" cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#6c0a12" stopOpacity="0.88" />
              <stop offset="65%" stopColor="#42050b" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#260307" stopOpacity="0.35" />
            </radialGradient>
            <radialGradient id="wetBloodMist" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#58070f" stopOpacity="0.46" />
              <stop offset="70%" stopColor="#350409" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#220205" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Top-left wet droplets & soft mist */}
          <ellipse cx="96" cy="54" rx="68" ry="38" fill="url(#wetBloodMist)" />
          <path d="M62,36 C74,26 98,32 104,48 C110,64 95,78 78,74 C60,70 50,48 62,36 Z" fill="url(#wetBloodDrop)" />
          <ellipse cx="134" cy="46" rx="11" ry="15" transform="rotate(-18 134 46)" fill="url(#wetBloodDrop)" />
          <ellipse cx="152" cy="78" rx="6" ry="9" fill="url(#wetBloodDrop)" />
          <ellipse cx="44" cy="112" rx="9" ry="16" transform="rotate(12 44 112)" fill="url(#wetBloodDrop)" />
          <path d="M78,70 L81,106 C81,111 76,112 75,107 L73,72 Z" fill="url(#wetBloodDrop)" opacity="0.72" />
          {/* Top-right flecks */}
          <ellipse cx="905" cy="72" rx="62" ry="34" fill="url(#wetBloodMist)" />
          <path d="M882,52 C898,42 920,50 924,66 C928,82 910,92 894,86 C878,80 870,62 882,52 Z" fill="url(#wetBloodDrop)" />
          <ellipse cx="848" cy="46" rx="8" ry="11" transform="rotate(22 848 46)" fill="url(#wetBloodDrop)" />
          <ellipse cx="944" cy="126" rx="7" ry="14" fill="url(#wetBloodDrop)" />
          <path d="M904,82 L907,122 C907,127 902,127 901,122 L899,83 Z" fill="url(#wetBloodDrop)" opacity="0.68" />
          {/* Bottom-left & bottom-right edge droplets (subtle) */}
          <ellipse cx="82" cy="486" rx="54" ry="30" fill="url(#wetBloodMist)" />
          <ellipse cx="64" cy="462" rx="12" ry="17" transform="rotate(-14 64 462)" fill="url(#wetBloodDrop)" opacity="0.82" />
          <ellipse cx="118" cy="506" rx="7" ry="10" fill="url(#wetBloodDrop)" opacity="0.76" />
          <ellipse cx="916" cy="472" rx="58" ry="32" fill="url(#wetBloodMist)" />
          <path d="M904,458 C918,450 938,458 940,472 C942,486 926,496 912,490 C898,484 894,466 904,458 Z" fill="url(#wetBloodDrop)" opacity="0.84" />
          <ellipse cx="872" cy="496" rx="6" ry="9" fill="url(#wetBloodDrop)" opacity="0.72" />
          <ellipse cx="956" cy="434" rx="5" ry="11" fill="url(#wetBloodDrop)" opacity="0.70" />
        </svg>
      )}

      {/* TOP-CENTER: wave / economy banner + Juggernaut Boss HP bar */}
      {hud.banner && hud.phase !== 'gameover' && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 ${
            ww
              ? ww.juggernautActive
                ? 'top-[86px]'
                : 'top-5'
              : 'top-16'
          }`}
        >
          <div
            className={
              ww
                ? 'px-4 py-1.5 bg-[#121418]/92 border border-[#b91c1c] text-[#f4efe6] text-xs font-mono-hud font-bold tracking-[0.18em] shadow-lg whitespace-nowrap'
                : 'px-6 py-2 bg-[#121418]/92 border-2 border-[#b91c1c] text-[#f4efe6] text-base font-bold tracking-[0.26em] shadow-lg whitespace-nowrap'
            }
          >
            {hud.banner}
          </div>
        </div>
      )}

      {ww && ww.juggernautActive && hud.phase !== 'gameover' && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 w-[380px] bg-[#0e1217]/92 border border-[#b91c1c]/80 px-4 py-2 shadow-2xl">
          <div className="flex items-center justify-between text-[11px] font-mono-hud tracking-[0.22em] text-[#f4efe6] mb-1">
            <span className="text-[#ef4444] font-bold">JUGGERNAUT FREAKAZOID</span>
            <span>
              {ww.juggernautHp} / {ww.juggernautMaxHp}
            </span>
          </div>
          <div className="h-2.5 bg-[#1b1f26] border border-[#ef4444]/40">
            <div
              className="h-full bg-[#b91c1c] transition-[width] duration-100"
              style={{ width: `${jugPct}%` }}
            />
          </div>
        </div>
      )}

      {hud.snatchStruggleActive && hud.phase !== 'gameover' && (
        <div className="absolute top-32 left-1/2 -translate-x-1/2 w-80 bg-slate-950/92 border border-red-500/80 px-4 py-2.5 shadow-2xl">
          <div className="flex items-center justify-between text-xs font-mono-hud tracking-wider text-red-300 mb-1.5">
            <span>ЗАХВАТ! ОТБИВАЙСЯ!</span>
            <span>{hud.snatchStruggleTimeLeftSec.toFixed(1)}с</span>
          </div>
          <div className="h-2.5 bg-slate-900 border border-red-500/40">
            <div
              className="h-full bg-red-500 transition-[width] duration-75"
              style={{ width: `${Math.round(hud.snatchStruggleProgress01 * 100)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-2 text-[10px] font-mono-hud text-slate-300">
            <XboxIcon label="RT" color="#ef4444" />
            <span>ЛКМ / СТРЕЛЯЙ / КЛИНОК В УПОР</span>
          </div>
        </div>
      )}

      {/* TOP-LEFT: THE HOTEL Soviet RED & WHITE architectural plaque OR Wave HUD */}
      {hotel ? (
        <div className="absolute top-5 left-6 flex items-stretch bg-[#101216]/88 border border-[#f4efe6]/30 shadow-xl">
          <div className="w-2 bg-[#b91c1c]" />
          <div className="px-3.5 py-2.5 flex flex-col gap-1 min-w-[248px]">
            <div className="flex items-center justify-between gap-4 text-[10px] font-mono-hud tracking-[0.26em] text-[#d6d0c4]">
              <span>★ ГОСТИНИЦА</span>
              <span className="text-[#ef4444] font-bold">УР. {hotel.level}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <div className="text-xl font-black tracking-[0.18em] text-[#f4efe6]">
                ЭТАЖ {hotelFloorLabel}
              </div>
              <div className="text-[11px] font-mono-hud tracking-[0.18em] text-[#d6d0c4]">
                ДОМ · {hotel.homeRoomLabel}
              </div>
            </div>
            <div className="h-[1px] bg-[#f4efe6]/20 my-0.5" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-hud tracking-wider">
              <span className="text-[#f4efe6]">${hotel.cash}</span>
              {hotel.supplierDebt > 0 && (
                <span className="text-[#ef4444]">ДОЛГ ${hotel.supplierDebt}</span>
              )}
              <span className="text-[#d6d0c4]">СЫРЬЁ {hotel.rawGrams}г</span>
              <span className="text-[#f4efe6]">ПАК. ×{hotel.baggies}</span>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-hud tracking-[0.16em] text-[#d6d0c4]">
              <span>
                СДЕЛКИ {hotel.dealsCompleted}/{hotel.dealsTarget}
              </span>
              {hotel.inElevator && (
                <span className="text-[#f4efe6]">ЛИФТ · ЭТ.{hotel.elevatorFloor ?? 0} [↑/↓]</span>
              )}
              {!hotel.inElevator && hotel.bodiesHidden > 0 && (
                <span>В ШКАФАХ: {hotel.bodiesHidden}</span>
              )}
            </div>
            <div
              className={`mt-0.5 text-[11px] font-mono-hud tracking-[0.14em] ${
                hotel.roofReady || hotel.phoneRinging || hotel.conciergeAlert || hotel.policeActive
                  ? 'text-[#f4efe6] bg-[#b91c1c] px-2 py-0.5 font-bold'
                  : 'text-[#e5dfd3]'
              }`}
            >
              {hotel.roofReady
                ? 'КРЫША · ВОДОНАПОРНАЯ БАШНЯ → СЛЕД. УРОВЕНЬ'
                : hotel.phoneRinging
                  ? `ЗВОНИТ ТЕЛЕФОН · НОМ. ${hotel.homeRoomLabel}`
                  : hotel.carryKind === 'cocaine_bag'
                    ? 'МЕШОК С ТОВАРОМ НА ПЛЕЧЕ → СТОЛ 101 · [G] БРОСИТЬ'
                    : hotel.carryKind === 'body_bag'
                      ? 'МЕШОК С ТЕЛОМ НА ПЛЕЧЕ → ШКАФ / ОКНО · [G] БРОСИТЬ'
                      : hotel.carryKind === 'drag_body'
                        ? 'ТАЩИШЬ ТЕЛО → [E] УПАКОВАТЬ · [G] БРОСИТЬ'
                        : hotel.activeContractLabel
                          ? hotel.activeContractLabel
                          : 'ТИХО · [E] ДЕЙСТВИЕ · [K] СТУК · НОМ. 101'}
            </div>
            {(hotel.policeActive || hotel.witnessAlert || hotel.conciergeAlert || (hotel.cityHeat ?? 0) > 0 || hotel.takeoverLabel) && (
              <div className="text-[10px] font-mono-hud tracking-[0.18em] text-[#ef4444]">
                {hotel.policeInterrogationActive
                  ? 'МИЛИЦИЯ · ДОПРОС: [E] ПОДЧИНИТЬСЯ · [R] ОТКАЗАТЬСЯ'
                  : hotel.takeoverLabel
                    ? hotel.takeoverLabel
                    : hotel.policeActive
                      ? 'МИЛИЦИЯ В ЗДАНИИ · ОПРОС ЖИЛЬЦОВ И КОНСЬЕРЖА'
                      : hotel.conciergeAlert
                        ? 'КОНСЬЕРЖ ПОДНЯЛ ТРЕВОГУ В ФОЙЕ'
                        : hotel.witnessAlert
                          ? 'СВИДЕТЕЛЬ БЕЖИТ ВНИЗ К АДМИНИСТРАТОРУ'
                          : `СЛУХИ В ГОРОДЕ · ВНИМАНИЕ ×${hotel.cityHeat}`}
              </div>
            )}
          </div>
        </div>
      ) : ww ? (
        <div className="absolute top-5 left-6 flex items-stretch bg-[#0d1117]/90 border border-slate-500/35 shadow-xl">
          <div
            className={`w-2 ${
              ww.elevatorUnlocked ? 'bg-emerald-500' : 'bg-[#b91c1c]'
            }`}
          />
          <div className="px-3.5 py-2.5 flex flex-col gap-1 min-w-[270px]">
            <div className="flex items-center justify-between gap-4 text-[10px] font-mono-hud tracking-[0.24em] text-slate-400">
              <span>THE WAREHOUSE</span>
              <span className="text-slate-200 font-bold">FLOOR {ww.floor} / 3</span>
            </div>
            <div className="text-lg font-black tracking-[0.14em] text-slate-100">
              {ww.floorTitle}
            </div>
            <div className="h-[1px] bg-white/15 my-0.5" />
            <div className="flex items-center gap-4 text-xs font-mono-hud tracking-wider">
              <span className="text-red-300">ZOMBIES: {ww.zombiesAlive}</span>
              <span className="text-amber-200">SHOOTERS: {ww.shootersAlive}</span>
            </div>
            {ww.warActive && (
              <div
                className={`mt-0.5 px-2 py-0.5 text-[10px] font-mono-hud font-bold tracking-[0.18em] ${
                  ww.warMode === 'three_way_war'
                    ? 'bg-amber-950/80 border border-amber-400/50 text-amber-200'
                    : 'bg-[#b91c1c] text-[#f4efe6]'
                }`}
              >
                {ww.warMode === 'three_way_war'
                  ? '3-WAY WAR · FACTIONS CLASHING'
                  : 'TRUCE · BOTH FACTIONS ON YOU'}
              </div>
            )}
            <div
              className={`mt-0.5 px-2 py-0.5 text-[10px] font-mono-hud font-bold tracking-[0.18em] ${
                ww.elevatorState === 'riding' || ww.elevatorState === 'closing'
                  ? 'bg-slate-800 text-amber-200 border border-amber-300/40'
                  : ww.elevatorUnlocked
                    ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-400/60'
                    : 'bg-red-950/85 text-red-300 border border-red-500/50'
              }`}
            >
              {ww.campaignComplete
                ? 'SECTOR CLEARED · ALL 3 FLOORS COMPLETE'
                : ww.elevatorState === 'riding' || ww.elevatorState === 'closing'
                  ? `ELEVATOR ASCENDING → FLOOR 0${Math.min(3, ww.floor + 1)}`
                  : ww.elevatorUnlocked
                    ? `ELEVATOR OPEN · BOARD NORTH LIFT → F0${ww.floor + 1}`
                    : `ELEVATOR LOCKED · ${ww.enemiesRemaining} HOSTILES REMAIN`}
            </div>
          </div>
        </div>
      ) : (
        <div className="absolute top-5 left-6 flex flex-col gap-1">
          <div className="text-[11px] font-mono-hud tracking-[0.25em] text-slate-400">
            {isCity ? 'CITYSCAPE · РАЙОН' : 'АРХИВ · ДЕМО-АРЕНА'}
          </div>
          <div className="text-2xl font-bold tracking-widest text-slate-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
            ВОЛНА {hud.wave}
          </div>
          {hud.phase === 'breather' ? (
            <div className="text-xs font-mono-hud tracking-wider text-amber-300">ПЕРЕДЫШКА…</div>
          ) : (
            <div className="flex flex-col gap-0.5 text-xs font-mono-hud tracking-wider">
              <div className="text-red-300">В ЖИВЫХ: {hud.alive}</div>
              <div className="text-slate-300">ОСТАЛОСЬ ВЫЙТИ: {hud.toSpawn}</div>
            </div>
          )}

          {isCity && (
            <div className="mt-2 flex flex-col gap-0.5 text-xs font-mono-hud tracking-wider">
              <div className="text-emerald-300">
                НАЛ: ${hud.cash}
                {hud.trunkCash > 0 ? ` · БАГАЖНИК: $${hud.trunkCash}` : ''}
              </div>
              <div className="text-slate-300">
                ЗАНАЧКА: ×{hud.stashUnits}
                {hud.stashUnits > 0 ? ' [G] ФОРСАЖ' : ''}
              </div>
              {hud.overdriveSec > 0 && (
                <div className="text-emerald-300">ФОРСАЖ · {hud.overdriveSec}с</div>
              )}
              {hud.comedownSec > 0 && (
                <div className="text-rose-400">ОТХОДНЯК · {hud.comedownSec}с</div>
              )}
              {hud.deliveryLabel && (
                <div className="text-amber-300">ГРУЗ → {hud.deliveryLabel} · [F] ОТЩИПНУТЬ</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT: Faint auto-fading Radio HUD (Cityscape) */}
      {isCity && hud.radioStation && hud.radioHudAlpha > 0.02 && (
        <div
          className="absolute top-5 right-6 text-right flex flex-col items-end gap-0.5 transition-opacity duration-150"
          style={{ opacity: hud.radioHudAlpha * 0.85 }}
        >
          <div className="bg-slate-950/60 border border-white/10 px-3 py-1.5">
            <div className="text-[11px] font-mono-hud tracking-[0.2em] text-amber-200/90">
              {hud.radioFreq ? `${hud.radioFreq} · ` : ''}
              {hud.radioStation}
            </div>
            {hud.radioTrack && (
              <div className="text-[10px] font-mono-hud tracking-wider text-slate-300/85 max-w-[260px] truncate">
                {hud.radioTrack}
              </div>
            )}
            <div className="text-[9px] font-mono-hud tracking-[0.18em] text-slate-500 mt-0.5">
              N / B · P
            </div>
          </div>
        </div>
      )}

      {/* CENTER-LOWER: Hands-On Hotel Workbench Gauge OR Context interact & skim prompts */}
      {hotel && hotel.workActive && hud.phase !== 'gameover' && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 w-[360px] bg-[#101216]/94 border-2 border-[#f4efe6] shadow-2xl">
          <div className="bg-[#b91c1c] px-3.5 py-1 flex items-center justify-between text-[11px] font-mono-hud font-bold tracking-[0.2em] text-[#f4efe6]">
            <span>{hotelWorkTitle}</span>
            <span>{Math.round(hotel.workProgress01 * 100)}%</span>
          </div>
          <div className="p-3 flex flex-col gap-2">
            <div className="h-2.5 bg-[#1b1f26] border border-[#f4efe6]/30">
              <div
                className={`h-full transition-[width] duration-75 ${
                  hotel.workStage === 'count_supplier' ? 'bg-[#b91c1c]' : 'bg-[#f4efe6]'
                }`}
                style={{ width: `${Math.round(hotel.workProgress01 * 100)}%` }}
              />
            </div>
            {hotel.workPrompt && (
              <div className="text-[11px] font-mono-hud tracking-wider text-[#f4efe6] text-center">
                {hotel.workPrompt}
              </div>
            )}
            <div className="flex items-center justify-center gap-3 text-[10px] font-mono-hud text-[#d6d0c4]">
              <span className="flex items-center gap-1">
                <XboxIcon label="RT" color="#f4efe6" />
                <span>ЛКМ / E</span>
              </span>
              {hotel.workStage === 'count_supplier' && (
                <span className="flex items-center gap-1 text-[#ef4444]">
                  <XboxIcon label="Y" color="#ef4444" />
                  <span>[F] УТАИТЬ</span>
                </span>
              )}
              <span className="flex items-center gap-1">
                <XboxIcon label="B" color="#ef4444" />
                <span>TAB ВЫЙТИ</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {(!hotel || !hotel.workActive) &&
        (hud.contextPrompt || hud.vehiclePrompt || hud.skimProgress01 > 0.02) &&
        hud.phase !== 'gameover' && (
          <div className="absolute bottom-32 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
            {hud.skimProgress01 > 0.02 && (
              <div className="w-56 bg-slate-950/90 border border-amber-400/50 px-3 py-1.5">
                <div className="text-[10px] font-mono-hud tracking-wider text-amber-200 mb-1">
                  ОТКЛАДЫВАЕМ ИЗ СУМКИ…
                </div>
                <div className="h-1.5 bg-slate-900">
                  <div
                    className="h-full bg-amber-300"
                    style={{ width: `${Math.round(hud.skimProgress01 * 100)}%` }}
                  />
                </div>
              </div>
            )}
            {hud.contextPrompt && (
              <div
                className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-mono-hud tracking-wider shadow-lg ${
                  isHotel
                    ? 'bg-[#101216]/94 border-l-4 border-l-[#b91c1c] border border-[#f4efe6]/45 text-[#f4efe6]'
                    : 'bg-slate-950/92 border border-white/20 text-slate-100'
                }`}
              >
                <XboxIcon label="X" color={isHotel ? '#f4efe6' : '#38bdf8'} />
                <span>{hud.contextPrompt}</span>
              </div>
            )}
            {hud.vehiclePrompt && (
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-950/92 border border-amber-400/35 text-xs font-mono-hud tracking-wider text-amber-100 shadow-lg">
                <XboxIcon label="Y" color="#facc15" />
                <span>{hud.vehiclePrompt}</span>
              </div>
            )}
          </div>
        )}

      {/* BOTTOM-LEFT: health + dopamine + cigarettes */}
      <div className="absolute bottom-6 left-6 w-56 flex flex-col gap-2.5">
        <div>
          <div className="flex items-end justify-between mb-1">
            <span className="text-[10px] font-mono-hud tracking-[0.25em] text-slate-400">
              ЗДОРОВЬЕ
            </span>
            <span className="text-sm font-mono-hud text-slate-100">{hud.health}</span>
          </div>
          <div className="h-2.5 bg-slate-900/90 border border-white/15">
            <div
              className={`h-full ${healthColor} transition-[width] duration-200`}
              style={{ width: `${healthPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-end justify-between mb-1">
            <span className="text-[10px] font-mono-hud tracking-[0.25em] text-amber-200/80">
              ДОФАМИН
            </span>
            <span className="text-xs font-mono-hud text-amber-100">{hud.dopamine}%</span>
          </div>
          <div className="h-2 bg-slate-900/90 border border-white/15 relative">
            <div
              className={`h-full ${dopamineColor} transition-[width] duration-200`}
              style={{ width: `${dopaminePct}%` }}
            />
            {overdrivePct > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-emerald-200/85"
                style={{ width: `${overdrivePct}%` }}
              />
            )}
          </div>
          <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono-hud tracking-wider">
            <span className="text-slate-300">СИГАРЕТЫ ×{cigsCount}</span>
            <span className={hud.isSmoking ? 'text-amber-300' : hud.cigInHand ? 'text-amber-200/80' : 'text-slate-400'}>
              {hud.isSmoking
                ? `ЗАТЯЖКА · ${Math.max(1, Math.round((1 - hud.cigBurn01) * 100))}%`
                : hud.cigInHand
                  ? `НАЧАТА ${Math.max(1, Math.round((1 - hud.cigBurn01) * 100))}% · T / RB`
                  : cigsCount > 0
                    ? `${packLeft}/${packSize} · T / RB`
                    : 'ПУСТО'}
            </span>
          </div>
          {hud.cigInHand && (
            <div className="mt-1 h-1 bg-slate-900/90 border border-white/15 flex overflow-hidden">
              <div className="h-full w-[24%] bg-amber-600/85" />
              <div
                className="h-full bg-[#e8dfd0] transition-[width] duration-75"
                style={{ width: `${Math.max(4, (1 - hud.cigBurn01) * 76)}%` }}
              />
              {hud.isSmoking && <div className="h-full w-1 bg-orange-500" />}
            </div>
          )}
        </div>
        {!hud.inVehicle && (
          <div className="flex items-center justify-between text-[10px] font-mono-hud tracking-[0.22em] text-slate-400">
            <span>СТОЙКА</span>
            <span
              className={
                hud.stance === 'crawl'
                  ? 'text-amber-300'
                  : hud.stance === 'crouch'
                    ? 'text-sky-300'
                    : 'text-slate-200'
              }
            >
              {hud.stance === 'crawl'
                ? 'ПОЛЗКОМ'
                : hud.stance === 'crouch'
                  ? 'ПРИСЕД'
                  : 'СТОЯ'}
            </span>
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT: vehicle speed/HP OR weapon + ammo + Xbox key hints */}
      <div className="absolute bottom-6 right-6 text-right flex flex-col items-end gap-1">
        {hud.inVehicle ? (
          <>
            <div className="text-2xl font-bold font-mono-hud tracking-wider text-slate-100">
              {hud.vehicleSpeedKmh} КМ/Ч
            </div>
            <div className="w-40 h-2 bg-slate-900/90 border border-white/20">
              <div
                className="h-full bg-amber-300 transition-[width] duration-150"
                style={{ width: `${vehHpPct}%` }}
              />
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono-hud text-slate-400 mt-1">
              <XboxIcon label="RT" color="#e2e8f0" />
              <span>ГАЗ</span>
              <XboxIcon label="A" color="#22c55e" />
              <span>РУЧНИК</span>
              <XboxIcon label="Y" color="#facc15" />
              <span>ВЫЙТИ</span>
            </div>
          </>
        ) : (
          <>
            <div className="text-base font-semibold tracking-wide text-slate-100 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
              {hud.weaponLabel}
            </div>
            <div className="text-xs font-mono-hud tracking-wider text-slate-300">
              {hud.ammoLabel}
            </div>
            {isHotel ? (
              <div className="flex items-center gap-2 text-[10px] font-mono-hud tracking-[0.16em] text-[#d6d0c4] mt-1">
                <span className="px-1.5 py-0.5 bg-[#101216]/88 border border-[#f4efe6]/30">1 РУКИ</span>
                <span className="px-1.5 py-0.5 bg-[#101216]/88 border border-[#f4efe6]/30">2 ПИСТОЛЕТ</span>
                <span className="px-1.5 py-0.5 bg-[#101216]/88 border border-[#f4efe6]/30">3 ФОНАРЬ</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[10px] font-mono-hud tracking-wider text-slate-400 mt-1">
                <XboxIcon label="LT" color="#cbd5e1" />
                <span>ПРИЦЕЛ</span>
                <XboxIcon label="RT" color="#cbd5e1" />
                <span>ОГОНЬ</span>
                <XboxIcon label="RS" color="#cbd5e1" />
                <span>УДАР</span>
                <XboxIcon label="A" color="#22c55e" />
                <span>ПРЫЖОК</span>
                <XboxIcon label="B" color="#ef4444" />
                <span>ПРИСЕД</span>
                <XboxIcon label="X" color="#38bdf8" />
                <span>ДЕЙСТВИЕ</span>
                <XboxIcon label="Y" color="#facc15" />
                <span>АВТО/СМЕНА</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compact Close-Object Hide / Corner-Peek Prompt */}
      {(hud.coverHideActive || hud.coverNear) && hud.phase !== 'gameover' && !hud.inVehicle && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2">
          <div className="flex items-center gap-2 px-3 py-1 bg-[#0b1016]/86 border border-slate-500/50 text-[10px] font-mono-hud tracking-[0.18em] text-slate-200 shadow-lg">
            {hud.coverHideActive ? (
              <>
                <span className="text-amber-300 font-bold">УКРЫТИЕ</span>
                <XboxIcon label="LT" color="#cbd5e1" />
                <span>ВЫГЛЯНУТЬ</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-300">LB+RB / Q ВЫЙТИ</span>
              </>
            ) : (
              <>
                <span className="text-slate-200 font-bold">LB + RB</span>
                <span className="text-slate-400">/ Q</span>
                <span className="text-amber-200">СПРЯТАТЬСЯ</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM-CENTER: Single yellow cinematic movie subtitle */}
      {subtitleLine && hud.phase !== 'gameover' && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 max-w-[84vw] text-center px-4">
          <div className="text-[17px] leading-snug font-medium tracking-wide text-[#fde047] [text-shadow:0_2px_0_#000,0_-1px_0_#000,1px_0_0_#000,-1px_0_0_#000,0_4px_12px_rgba(0,0,0,0.95)]">
            {subtitleLine}
          </div>
        </div>
      )}

      {/* THE BEGINNING GATE (Deliverable C: restart same mode by default; menu only via ВЫЙТИ В МЕНЮ) */}
      {isGameoverGate && (
        <div
          className="absolute inset-0 bg-black/82 flex flex-col items-center justify-center gap-3 pointer-events-auto"
          data-testid="beginning-gate"
        >
          <div className="text-[11px] font-mono-hud tracking-[0.28em] text-[#cbd5e1]/80 uppercase">
            {GATE_MAP_LABELS[hud.mapId] ?? hud.mapId}
          </div>
          <div className="text-4xl font-bold tracking-[0.35em] text-red-400">ВЫ ПАЛИ</div>
          {ww ? (
            <div className="text-xs font-mono-hud tracking-[0.22em] text-slate-300">
              ЭТАЖ 0{ww.floor} · ОСТАЛОСЬ {ww.enemiesRemaining}
            </div>
          ) : (
            <div className="text-xs font-mono-hud tracking-[0.22em] text-slate-300">
              ВОЛНА {hud.wave}
            </div>
          )}

          <div className="mt-3 w-72 flex flex-col gap-2">
            <button
              type="button"
              data-testid="gate-restart"
              onMouseEnter={() => setGateIndex(0)}
              onClick={onRestart}
              className={`w-full px-5 py-3 text-sm font-mono-hud font-bold tracking-[0.24em] border transition-colors flex items-center justify-between ${
                gateIndex === 0
                  ? 'bg-[#991b1b] border-[#fca5a5] text-white shadow-[0_0_24px_rgba(185,28,28,0.45)]'
                  : 'bg-[#10141b]/92 border-white/20 text-slate-200 hover:border-white/45'
              }`}
            >
              <span>{gateIndex === 0 ? '> ЕЩЁ РАЗ' : 'ЕЩЁ РАЗ'}</span>
              <span className="text-xs opacity-80">↵</span>
            </button>

            <button
              type="button"
              data-testid="gate-exit-menu"
              onMouseEnter={() => setGateIndex(1)}
              onClick={onExitToMenu}
              className={`w-full px-5 py-3 text-sm font-mono-hud font-bold tracking-[0.24em] border transition-colors flex items-center justify-between ${
                gateIndex === 1
                  ? 'bg-[#991b1b] border-[#fca5a5] text-white shadow-[0_0_24px_rgba(185,28,28,0.45)]'
                  : 'bg-[#10141b]/92 border-white/20 text-slate-300 hover:border-white/45'
              }`}
            >
              <span>{gateIndex === 1 ? '> ВЫЙТИ В МЕНЮ' : 'ВЫЙТИ В МЕНЮ'}</span>
              <span className="text-xs opacity-80">↵</span>
            </button>
          </div>

          <div className="mt-2 flex items-center gap-3 text-[11px] font-mono-hud tracking-wider text-slate-400">
            <span>W/S · КРЕСТОВИНА ВЫБОР</span>
            <span>·</span>
            <span className="flex items-center gap-1.5">
              <XboxIcon label="A" color="#22c55e" />
              <span>/ ENTER ПОДТВЕРДИТЬ</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
