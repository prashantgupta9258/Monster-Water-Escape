import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Home,
  MapPin,
  Play,
  RotateCcw,
  Skull,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameHud } from './components/GameHud';
import { LandscapeGuard, useLandscapeEnforcement } from './components/LandscapeGuard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { VirtualControls } from './components/VirtualControls';
import {
  GAME_TIME_LIMIT_SECONDS,
  MAX_PLAYER_LIVES,
  MonsterWaterEscapeEngine,
} from './game/engine';
import { LEVELS } from './game/levels';
import {
  GameOverSummary,
  GameScreen,
  HudSnapshot,
  MonsterState,
  VictorySummary,
} from './game/types';

const FIRST_LEVEL = LEVELS[0];

const INITIAL_HUD: HudSnapshot = {
  levelId: FIRST_LEVEL.id,
  levelName: FIRST_LEVEL.name,
  totalLevels: LEVELS.length,
  activeCheckpointIndex: 0,
  totalCheckpoints: FIRST_LEVEL.checkpoints.length,
  activeCheckpointLabel: 'Start',
  checkpointsReached: [],
  portalReached: false,
  inWater: false,
  inSafeZone: true,
  climbing: false,
  cameraMode: 'firstperson',
  elevation: 0.8,
  bannerMessage: null,
  bannerTone: 'info',
  monsterState: MonsterState.WANDER,
  safeCooldownRemaining: 0,
  playerCaught: false,
  runTimeSeconds: 0,
  timeRemainingSeconds: FIRST_LEVEL.timeLimitSeconds ?? GAME_TIME_LIMIT_SECONDS,
  timeLimitSeconds: FIRST_LEVEL.timeLimitSeconds ?? GAME_TIME_LIMIT_SECONDS,
  lives: MAX_PLAYER_LIVES,
  maxLives: MAX_PLAYER_LIVES,
  catchesCount: 0,
};

function formatTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MonsterWaterEscapeEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [selectedLevelIndex, setSelectedLevelIndex] = useState(0);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [victorySummary, setVictorySummary] = useState<VictorySummary | null>(null);
  const [gameOverSummary, setGameOverSummary] = useState<GameOverSummary | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showJoystick, setShowJoystick] = useState(true);
  const [muted, setMuted] = useState(false);
  const { isPortraitBlocked, requestLandscapeLock } = useLandscapeEnforcement();
  const selectedLevel = LEVELS[selectedLevelIndex] ?? LEVELS[0];
  const [viewportBox, setViewportBox] = useState<{
    width: number;
    height: number;
    top: number;
    left: number;
  } | null>(null);

  // Sync root container to the exact live visualViewport so tablet browser bars/rotations never clip the screen
  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportBox({
          width: Math.round(vv.width),
          height: Math.round(vv.height),
          top: Math.round(vv.offsetTop),
          left: Math.round(vv.offsetLeft),
        });
      } else {
        setViewportBox({
          width: window.innerWidth,
          height: window.innerHeight,
          top: 0,
          left: 0,
        });
      }
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    document.addEventListener('fullscreenchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    window.screen?.orientation?.addEventListener?.('change', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      document.removeEventListener('fullscreenchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
      window.screen?.orientation?.removeEventListener?.('change', syncViewport);
    };
  }, []);

  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const portraitBlockedRef = useRef<boolean>(isPortraitBlocked);
  portraitBlockedRef.current = isPortraitBlocked;

  // Mount Three.js engine once inside isolated canvas container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MonsterWaterEscapeEngine({
      container: mount,
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onCameraModeChange: () => {
        // Synced directly via HUD snapshot
      },
      onPauseRequest: () => {
        setScreen((prev) => {
          if (prev !== 'playing' && prev !== 'paused') return prev;
          const next: GameScreen = prev === 'playing' ? 'paused' : 'playing';
          engine.setScreen(next);
          return next;
        });
      },
      onVictory: (summary) => {
        setVictorySummary(summary);
        setGameOverSummary(null);
        setScreen('victory');
      },
      onGameOver: (summary) => {
        setGameOverSummary(summary);
        setVictorySummary(null);
        setScreen('gameover');
      },
      hooks: {
        // Integrated across Parts 1–3:
        // - onCheckpointReached: checkpoint respawn & progress persistence
        // - onPortalTriggered: Final Escape Portal victory transition
        // - onWaterSplash: sound-only water monster detection
      },
    });

    engineRef.current = engine;
    engine.setOrientationBlocked(portraitBlockedRef.current);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Freeze engine & pause gameplay immediately whenever a mobile/tablet device is in portrait
  useEffect(() => {
    engineRef.current?.setOrientationBlocked(isPortraitBlocked);
    if (isPortraitBlocked && screenRef.current === 'playing') {
      setScreen('paused');
      engineRef.current?.setScreen('paused');
    }
  }, [isPortraitBlocked]);

  const levelSwitchRafRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(levelSwitchRafRef.current);
    };
  }, []);

  const handleSelectLevel = useCallback((index: number) => {
    const safeIdx = Math.max(0, Math.min(LEVELS.length - 1, index));
    setSelectedLevelIndex(safeIdx);
    cancelAnimationFrame(levelSwitchRafRef.current);
    levelSwitchRafRef.current = requestAnimationFrame(() => {
      engineRef.current?.setLevel(safeIdx);
    });
  }, []);

  const startGame = useCallback(() => {
    if (portraitBlockedRef.current) {
      requestLandscapeLock();
      return;
    }
    requestLandscapeLock();
    cancelAnimationFrame(levelSwitchRafRef.current);
    engineRef.current?.setLevel(selectedLevelIndex);
    setVictorySummary(null);
    setGameOverSummary(null);
    engineRef.current?.resetCourse();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock, selectedLevelIndex]);

  const startNextLevel = useCallback(() => {
    if (portraitBlockedRef.current) {
      requestLandscapeLock();
      return;
    }
    requestLandscapeLock();
    const nextIdx = Math.min(LEVELS.length - 1, selectedLevelIndex + 1);
    setSelectedLevelIndex(nextIdx);
    setVictorySummary(null);
    setGameOverSummary(null);
    engineRef.current?.setLevel(nextIdx, true);
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock, selectedLevelIndex]);

  const pauseGame = useCallback(() => {
    setScreen('paused');
    engineRef.current?.setScreen('paused');
  }, []);

  const resumeGame = useCallback(() => {
    if (portraitBlockedRef.current) {
      requestLandscapeLock();
      return;
    }
    requestLandscapeLock();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock]);

  const playAgain = useCallback(() => {
    if (portraitBlockedRef.current) {
      requestLandscapeLock();
      return;
    }
    requestLandscapeLock();
    setVictorySummary(null);
    setGameOverSummary(null);
    engineRef.current?.resetCourse();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock]);

  const returnToTitle = useCallback(() => {
    setVictorySummary(null);
    setGameOverSummary(null);
    engineRef.current?.resetCourse();
    setScreen('title');
    engineRef.current?.setScreen('title');
  }, []);

  // Global keyboard shortcuts for Title start (Enter/Space) and Dock collapse (H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (portraitBlockedRef.current) return;
      if (screenRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startGame();
        return;
      }
      if (screenRef.current === 'playing' && !e.repeat && e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startGame]);

  const handleRespawn = useCallback(() => {
    engineRef.current?.respawnAtActiveCheckpoint();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickInput(x, y);
  }, []);

  const handleJoystickJumpChange = useCallback((held: boolean) => {
    engineRef.current?.setVirtualJumpHeld(held);
  }, []);

  return (
    <div
      className="fixed overflow-hidden bg-[#060b16]"
      style={
        viewportBox
          ? {
              top: `${viewportBox.top}px`,
              left: `${viewportBox.left}px`,
              width: `${viewportBox.width}px`,
              height: `${viewportBox.height}px`,
            }
          : { inset: 0, width: '100%', height: '100%' }
      }
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full overflow-hidden"
        aria-label="Monster Water Escape 3D Viewport"
      />

      {/* TITLE SCREEN OVERLAY */}
      {screen === 'title' && !isPortraitBlocked && (
        <div
          className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#040814]/82 via-[#040814]/25 to-[#040814]/88 px-5 py-3 md:px-8 md:py-5 lg:py-7"
          style={{
            paddingTop: 'max(0.75rem, var(--safe-top))',
            paddingBottom: 'max(0.75rem, var(--safe-bottom))',
            paddingLeft: 'max(1.25rem, var(--safe-left))',
            paddingRight: 'max(1.25rem, var(--safe-right))',
          }}
        >
          <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
            {/* Bespoke SVG Title Lockup — scales cleanly by both width and viewport height for tablets */}
            <svg
              viewBox="0 0 640 156"
              className="h-auto max-h-[26vh] w-full max-w-[min(500px,76vw)] drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)] lg:max-h-[28vh] lg:max-w-[540px]"
              role="img"
              aria-label="Monster Water Escape"
            >
              <defs>
                <linearGradient id="mweTitleGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="55%" stopColor="#cbd5e1" />
                  <stop offset="100%" stopColor="#7dd3fc" />
                </linearGradient>
                <linearGradient id="mweWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.1" />
                  <stop offset="30%" stopColor="#38bdf8" stopOpacity="0.85" />
                  <stop offset="70%" stopColor="#a78bfa" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.1" />
                </linearGradient>
              </defs>

              {/* Crescent Moon Crest */}
              <g transform="translate(320, 26)">
                <circle cx="0" cy="0" r="13" fill="#dbeafe" opacity="0.92" />
                <circle cx="5" cy="-3" r="11" fill="#060d1c" />
              </g>

              {/* Main Title */}
              <text
                x="320"
                y="92"
                textAnchor="middle"
                fill="url(#mweTitleGrad)"
                fontFamily="Cinzel, Georgia, serif"
                fontWeight="700"
                fontSize="44"
                letterSpacing="4"
              >
                MONSTER WATER
              </text>
              <text
                x="320"
                y="132"
                textAnchor="middle"
                fill="#c4b5fd"
                fontFamily="Cinzel, Georgia, serif"
                fontWeight="600"
                fontSize="24"
                letterSpacing="12"
              >
                ESCAPE
              </text>

              {/* Water & Portal Horizon Accent Line */}
              <path
                d="M 110 148 Q 215 140 320 148 T 530 148"
                fill="none"
                stroke="url(#mweWaveGrad)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>

            <p className="mt-1 text-xs font-medium text-amber-50 drop-shadow-[0_1px_5px_rgba(0,0,0,0.92)] md:mt-2 md:text-sm">
              3 Lives · 10 Min Limit · {selectedLevel.monsterSpawns.length} Monsters · {selectedLevel.checkpoints.length} Checkpoints · {selectedLevel.mapType}
            </p>
          </div>

          <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-2 md:gap-3">
            {/* Multi-Map Level Selector */}
            <div className="pointer-events-auto grid w-full grid-cols-2 gap-1.5 sm:gap-2 md:grid-cols-4 md:gap-2.5">
              {LEVELS.map((lvl, idx) => {
                const isSelected = idx === selectedLevelIndex;
                return (
                  <button
                    key={lvl.key}
                    type="button"
                    onClick={() => handleSelectLevel(idx)}
                    style={{
                      borderColor: isSelected ? lvl.accentHex : undefined,
                    }}
                    className={`group flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all md:px-3 md:py-2.5 ${
                      isSelected
                        ? 'bg-[#10203a]/92 shadow-[0_8px_24px_rgba(0,0,0,0.65)] ring-1 ring-white/25'
                        : 'border-slate-500/30 bg-[#071021]/78 hover:border-slate-300/45 hover:bg-[#0d1a33]/88'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className="flex items-center gap-1 font-mono-tabular text-[10px] font-bold tracking-wider uppercase md:text-[11px]"
                        style={{ color: lvl.accentHex }}
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        Level {lvl.id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-semibold tracking-wide uppercase md:text-[10px] ${
                          lvl.difficulty === 'Normal'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : lvl.difficulty === 'Hard'
                              ? 'bg-sky-500/20 text-sky-200'
                              : lvl.difficulty === 'Extreme'
                                ? 'bg-orange-500/25 text-orange-200'
                                : 'bg-rose-500/25 text-rose-200'
                        }`}
                      >
                        {lvl.difficulty}
                      </span>
                    </div>
                    <div className="mt-0.5 line-clamp-1 font-display text-xs font-semibold text-white md:text-sm">
                      {lvl.name}
                    </div>
                    <div className="line-clamp-1 text-[10px] text-slate-300/90 md:text-[11px]">
                      {lvl.mapType}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2.5 rounded-xl border border-sky-300/45 bg-[#122645] px-7 py-2.5 text-sm font-semibold text-white shadow-[0_10px_30px_rgba(3,10,24,0.75)] transition-colors duration-150 hover:border-sky-200/75 hover:bg-[#19335c] active:scale-[0.98] md:px-8 md:py-3 md:text-base"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Level {selectedLevel.id}</span>
              </button>

              <PWAInstallButton />

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex items-center justify-center rounded-xl border border-slate-400/25 bg-[#081224]/90 p-2.5 text-slate-200 shadow-lg transition-colors hover:bg-slate-800/80 hover:text-white md:p-3"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <p className="text-center text-[11px] tracking-wide text-slate-300/90 md:text-xs">
              WASD / Joystick Move · Space Jump · R Respawn · Esc Pause
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD & VIRTUAL CONTROLS */}
      {screen === 'playing' && !isPortraitBlocked && (
        <>
          <GameHud
            hud={hud}
            dockCollapsed={dockCollapsed}
            showJoystick={showJoystick}
            muted={muted}
            onToggleDock={() => setDockCollapsed((prev) => !prev)}
            onRespawn={handleRespawn}
            onToggleJoystick={() => setShowJoystick((prev) => !prev)}
            onToggleMute={handleToggleMute}
            onPause={pauseGame}
          />
          <VirtualControls
            visible={showJoystick && !hud.playerCaught}
            onMove={handleJoystickMove}
            onJumpChange={handleJoystickJumpChange}
          />
        </>
      )}

      {/* PAUSE MODAL */}
      {screen === 'paused' && !isPortraitBlocked && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#040914]/78 p-4">
          <div className="max-h-[calc(100%-1.5rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-500/30 bg-[#0a1426] p-5 shadow-2xl md:p-6">
            <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">
              Paused
            </h2>
            <p className="mt-1 text-xs font-medium text-sky-300">
              Level {hud.levelId}/{hud.totalLevels} · {hud.levelName}
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Lives: {hud.lives}/{hud.maxLives} · Time Left: {formatCountdown(hud.timeRemainingSeconds)} ·{' '}
              Checkpoints {hud.checkpointsReached.length}/{hud.totalCheckpoints}
            </p>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={resumeGame}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/45 bg-[#152d52] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d3b69]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Resume</span>
              </button>

              <button
                type="button"
                onClick={playAgain}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-600/45 bg-[#0f1c33] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-[#162745]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Course</span>
              </button>

              <PWAInstallButton variant="modal" />

              <button
                type="button"
                onClick={returnToTitle}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-slate-100"
              >
                <Home className="h-4 w-4" />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY SCREEN OVERLAY */}
      {screen === 'victory' && !isPortraitBlocked && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(24,18,54,0.68)_0%,rgba(4,9,20,0.92)_100%)] p-4">
          <div className="max-h-[calc(100%-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-violet-400/40 bg-[#091224]/95 p-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.85)] md:p-7">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-violet-300/45 bg-[#1a1542] text-violet-200 shadow-lg md:mb-4 md:h-14 md:w-14">
              <Trophy className="h-6 w-6 md:h-7 md:w-7" />
            </div>

            <h1 className="font-display text-3xl font-bold tracking-[0.14em] text-white drop-shadow-[0_2px_12px_rgba(139,92,246,0.45)] md:text-5xl">
              YOU WIN!
            </h1>

            <p className="mt-2 text-xs font-semibold tracking-[0.22em] text-violet-200 uppercase">
              LEVEL {victorySummary?.levelId ?? hud.levelId}/{victorySummary?.totalLevels ?? hud.totalLevels} · {victorySummary?.levelName ?? hud.levelName}
            </p>

            <p className="mt-2 text-sm text-slate-200">
              {(victorySummary?.levelId ?? hud.levelId) < LEVELS.length
                ? 'Course cleared! Ready for the next map.'
                : 'All 4 map levels conquered!'}
            </p>

            {/* Clean Run Summary Metadata */}
            <div className="mt-6 flex items-center justify-center gap-4 border-y border-slate-700/60 py-3.5 text-xs text-slate-300">
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">Time</span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-sky-200">
                  {formatTime(victorySummary?.runTimeSeconds ?? hud.runTimeSeconds)}
                </span>
              </div>
              <span aria-hidden="true" className="h-6 w-px bg-slate-700/70" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Checkpoints
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-teal-200">
                  {victorySummary?.checkpointsReached ?? hud.checkpointsReached.length}/{hud.totalCheckpoints}
                </span>
              </div>
              <span aria-hidden="true" className="h-6 w-px bg-slate-700/70" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Lives Left
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-rose-300">
                  {victorySummary?.livesRemaining ?? hud.lives}/{victorySummary?.maxLives ?? hud.maxLives}
                </span>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              {(victorySummary?.levelId ?? hud.levelId) < LEVELS.length && (
                <button
                  type="button"
                  onClick={startNextLevel}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-300/50 bg-[#144536] px-5 py-3 text-sm font-semibold tracking-wide text-white shadow-lg transition-colors hover:bg-[#1a5946] active:scale-[0.98]"
                >
                  <span>NEXT LEVEL</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={playAgain}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-violet-300/50 bg-[#2a1f63] px-5 py-3 text-sm font-semibold tracking-wide text-white shadow-lg transition-colors hover:bg-[#382980] active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>PLAY AGAIN</span>
              </button>

              <button
                type="button"
                onClick={returnToTitle}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-500/40 bg-[#0f1c33] px-5 py-3 text-sm font-semibold tracking-wide text-slate-100 transition-colors hover:bg-[#162745] active:scale-[0.98]"
              >
                <Home className="h-4 w-4" />
                <span>MAIN MENU</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER OVERLAY (Out of Lives or 10-Minute Timer Expired) */}
      {screen === 'gameover' && !isPortraitBlocked && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(88,12,20,0.62)_0%,rgba(6,8,16,0.94)_100%)] p-4">
          <div className="max-h-[calc(100%-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-red-500/45 bg-[#120912]/95 p-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.9)] md:p-7">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-red-400/45 bg-[#2e0b12] text-red-200 shadow-lg md:mb-4 md:h-14 md:w-14">
              {gameOverSummary?.reason === 'time' ? (
                <Clock className="h-6 w-6 md:h-7 md:w-7" />
              ) : (
                <Skull className="h-6 w-6 md:h-7 md:w-7" />
              )}
            </div>

            <h1 className="font-display text-3xl font-bold tracking-[0.14em] text-red-100 drop-shadow-[0_2px_14px_rgba(239,68,68,0.45)] md:text-5xl">
              {gameOverSummary?.reason === 'time' ? "TIME'S UP!" : 'GAME OVER'}
            </h1>

            <p className="mt-2 text-xs font-semibold tracking-[0.2em] text-red-300/90 uppercase">
              LEVEL {gameOverSummary?.levelId ?? hud.levelId} · {gameOverSummary?.levelName ?? hud.levelName} ·{' '}
              {gameOverSummary?.reason === 'time'
                ? '10 MINUTE LIMIT REACHED'
                : 'ALL 3 LIVES LOST'}
            </p>

            <p className="mt-2 text-sm text-slate-200">
              {gameOverSummary?.reason === 'time'
                ? 'You ran out of time before reaching the escape portal.'
                : 'The water monsters caught you 3 times. Try again from the start.'}
            </p>

            {/* Run Summary Metadata */}
            <div className="mt-6 flex items-center justify-center gap-4 border-y border-red-900/50 py-3.5 text-xs text-slate-300">
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Time Left
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-amber-200">
                  {formatCountdown(gameOverSummary?.timeRemainingSeconds ?? hud.timeRemainingSeconds)}
                </span>
              </div>
              <span aria-hidden="true" className="h-6 w-px bg-red-900/60" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Checkpoints
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-teal-200">
                  {gameOverSummary?.checkpointsReached ?? hud.checkpointsReached.length}/{hud.totalCheckpoints}
                </span>
              </div>
              <span aria-hidden="true" className="h-6 w-px bg-red-900/60" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Lives Left
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-red-300">
                  {gameOverSummary?.livesRemaining ?? hud.lives}/{gameOverSummary?.maxLives ?? hud.maxLives}
                </span>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={playAgain}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-400/50 bg-[#521420] px-5 py-3 text-sm font-semibold tracking-wide text-white shadow-lg transition-colors hover:bg-[#6b1a2a] active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>TRY AGAIN</span>
              </button>

              <button
                type="button"
                onClick={returnToTitle}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-500/40 bg-[#0f1c33] px-5 py-3 text-sm font-semibold tracking-wide text-slate-100 transition-colors hover:bg-[#162745] active:scale-[0.98]"
              >
                <Home className="h-4 w-4" />
                <span>MAIN MENU</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <LandscapeGuard
        blocked={isPortraitBlocked}
        onRequestLock={requestLandscapeLock}
      />
      <OfflineIndicator />
    </div>
  );
}
