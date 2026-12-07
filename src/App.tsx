import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameHud } from './components/GameHud';
import { LandscapeGuard, useLandscapeEnforcement } from './components/LandscapeGuard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { VirtualControls } from './components/VirtualControls';
import { MonsterWaterEscapeEngine } from './game/engine';
import {
  GameScreen,
  HudSnapshot,
  MonsterState,
  VictorySummary,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  activeCheckpointIndex: 0,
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
  catchesCount: 0,
};

function formatTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MonsterWaterEscapeEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [victorySummary, setVictorySummary] = useState<VictorySummary | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showJoystick, setShowJoystick] = useState(true);
  const [muted, setMuted] = useState(false);
  const { isPortraitBlocked, requestLandscapeLock } = useLandscapeEnforcement();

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
        setScreen('victory');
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

  const startGame = useCallback(() => {
    if (portraitBlockedRef.current) {
      requestLandscapeLock();
      return;
    }
    requestLandscapeLock();
    setVictorySummary(null);
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock]);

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
    engineRef.current?.resetCourse();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, [requestLandscapeLock]);

  const returnToTitle = useCallback(() => {
    setVictorySummary(null);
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
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#060b16]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Monster Water Escape 3D Viewport"
      />

      {/* TITLE SCREEN OVERLAY */}
      {screen === 'title' && !isPortraitBlocked && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#040814]/82 via-[#040814]/25 to-[#040814]/88 px-6 py-4 sm:py-8">
          <div className="mx-auto mt-1 flex max-w-2xl flex-col items-center text-center sm:mt-4">
            {/* Bespoke SVG Title Lockup */}
            <svg
              viewBox="0 0 640 156"
              className="w-full max-w-[360px] drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)] sm:max-w-[540px]"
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

            <p className="mt-3 text-sm font-medium text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
              Don&apos;t Splash the Water · Sound-Hunting Poolrooms Survival
            </p>
          </div>

          <div className="mx-auto mb-3 flex flex-col items-center gap-3.5 sm:mb-4">
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2.5 rounded-xl border border-sky-300/45 bg-[#122645] px-8 py-3.5 text-base font-semibold text-white shadow-[0_10px_30px_rgba(3,10,24,0.75)] transition-colors duration-150 hover:border-sky-200/75 hover:bg-[#19335c] active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Course</span>
              </button>

              <PWAInstallButton />

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex items-center justify-center rounded-xl border border-slate-400/25 bg-[#081224]/90 p-3.5 text-slate-200 shadow-lg transition-colors hover:bg-slate-800/80 hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <p className="text-center text-xs tracking-wide text-slate-300/90">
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
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/78 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-500/30 bg-[#0a1426] p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">
              Paused
            </h2>
            <p className="mt-1.5 text-xs text-slate-300">
              Active spawn: {hud.activeCheckpointLabel} · Checkpoints {hud.checkpointsReached.length}/2 ·{' '}
              {formatTime(hud.runTimeSeconds)}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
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
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(24,18,54,0.68)_0%,rgba(4,9,20,0.92)_100%)] px-4">
          <div className="w-full max-w-md rounded-2xl border border-violet-400/40 bg-[#091224]/95 p-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.85)] sm:p-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-violet-300/45 bg-[#1a1542] text-violet-200 shadow-lg">
              <Trophy className="h-7 w-7" />
            </div>

            <h1 className="font-display text-4xl font-bold tracking-[0.14em] text-white drop-shadow-[0_2px_12px_rgba(139,92,246,0.45)] sm:text-5xl">
              YOU WIN!
            </h1>

            <p className="mt-2.5 text-xs font-semibold tracking-[0.22em] text-violet-200 uppercase">
              MONSTER WATER ESCAPE COMPLETED
            </p>

            <p className="mt-3 text-sm text-slate-200">
              Congratulations! You escaped the monster.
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
                  {victorySummary?.checkpointsReached ?? hud.checkpointsReached.length}/2
                </span>
              </div>
              <span aria-hidden="true" className="h-6 w-px bg-slate-700/70" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Catches
                </span>
                <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-100">
                  {victorySummary?.catchesCount ?? hud.catchesCount}
                </span>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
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
      <OfflineIndicator />
      <LandscapeGuard
        blocked={isPortraitBlocked}
        onRequestLock={requestLandscapeLock}
      />
    </div>
  );
}
