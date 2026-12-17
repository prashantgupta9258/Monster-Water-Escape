import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Heart,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, MonsterState } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  dockCollapsed: boolean;
  showJoystick: boolean;
  muted: boolean;
  onToggleDock: () => void;
  onRespawn: () => void;
  onToggleJoystick: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = React.memo(({
  hud,
  dockCollapsed,
  showJoystick,
  muted,
  onToggleDock,
  onRespawn,
  onToggleJoystick,
  onToggleMute,
  onPause,
}) => {
  const bannerStyle =
    hud.bannerTone === 'danger'
      ? 'border-red-500/65 bg-[#2a080c]/92 text-red-100'
      : hud.bannerTone === 'checkpoint'
        ? 'border-teal-400/45 bg-[#071c22]/90 text-teal-100'
        : hud.bannerTone === 'portal'
          ? 'border-violet-400/50 bg-[#140e2b]/90 text-violet-100'
          : hud.bannerTone === 'water'
            ? 'border-sky-400/45 bg-[#071529]/90 text-sky-100'
            : 'border-slate-500/35 bg-[#081020]/88 text-slate-100';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Top-Left Minimal Status Strip (bounded on mobile/tablet so it never overlaps top-right dock) */}
      <div
        className="pointer-events-none absolute top-2.5 left-3 flex max-w-[54vw] flex-col gap-0.5 rounded-xl border border-amber-200/20 bg-[#141019]/78 px-2.5 py-1.5 shadow-lg md:top-3.5 md:left-4 md:max-w-[50vw] md:px-3 md:py-2 xl:max-w-none"
        style={{
          marginTop: 'var(--safe-top)',
          marginLeft: 'var(--safe-left)',
        }}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-slate-100 md:gap-x-2.5 md:text-sm">
          <span className="font-mono-tabular text-[11px] font-semibold text-sky-300 md:text-xs">
            Lv {hud.levelId}/{hud.totalLevels}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="truncate font-display text-xs tracking-wide text-amber-50 md:text-sm lg:text-base">
            {hud.levelName}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          {/* 3 Lives Indicator */}
          <div
            className="flex items-center gap-1"
            aria-label={`Lives remaining: ${hud.lives} of ${hud.maxLives}`}
            title={`Lives: ${hud.lives}/${hud.maxLives}`}
          >
            {Array.from({ length: hud.maxLives }).map((_, idx) => {
              const alive = idx < hud.lives;
              return (
                <Heart
                  key={idx}
                  className={
                    alive
                      ? 'h-3.5 w-3.5 fill-rose-500 text-rose-400 drop-shadow-[0_0_4px_rgba(244,63,94,0.65)]'
                      : 'h-3.5 w-3.5 text-slate-600'
                  }
                />
              );
            })}
          </div>
          <span aria-hidden="true" className="text-slate-500">·</span>
          {/* 10-Minute Countdown Timer */}
          <div
            className={`flex items-center gap-1 font-mono-tabular text-[11px] font-semibold md:text-xs ${
              hud.timeRemainingSeconds <= 60
                ? 'animate-pulse text-red-400'
                : hud.timeRemainingSeconds <= 120
                  ? 'text-amber-300'
                  : 'text-amber-200/95'
            }`}
            title="Time remaining to escape"
          >
            <Clock className="h-3 w-3 shrink-0" />
            <span>{formatCountdown(hud.timeRemainingSeconds)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-200">
          <span className="font-medium text-amber-200">{hud.activeCheckpointLabel}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-tabular">
            Checkpoints {hud.checkpointsReached.length}/{hud.totalCheckpoints}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-tabular">{hud.elevation.toFixed(1)}m</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className={hud.inWater ? 'font-semibold text-amber-300' : 'text-emerald-300'}>
            {hud.inWater ? 'In Water' : 'Safe Stone'}
          </span>
          {hud.monsterState === MonsterState.CHASE && (
            <>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-semibold text-red-300">Monsters Chasing Splash</span>
            </>
          )}
          {hud.monsterState === MonsterState.SAFE_COOLDOWN && (
            <>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono-tabular font-medium text-sky-200">
                Safe Cooldown {hud.safeCooldownRemaining.toFixed(1)}s
              </span>
            </>
          )}
        </div>
      </div>

      {/* Subtle First-Person Static Reticle */}
      {!hud.playerCaught && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-100/75 shadow-[0_0_4px_rgba(0,0,0,0.9)]"
        />
      )}

      {/* Caught-Player Horror Death Sequence Overlay */}
      {hud.playerCaught && (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,rgba(90,8,12,0.38)_0%,rgba(28,3,6,0.92)_100%)] px-6 text-center">
          <div className="font-display text-5xl font-bold tracking-[0.22em] text-red-100 drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] sm:text-6xl">
            CAUGHT
          </div>
          <p className="mt-3 text-sm font-medium tracking-wide text-red-200/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            {hud.lives > 0
              ? `${hud.lives} ${hud.lives === 1 ? 'life' : 'lives'} left · Returning to ${hud.activeCheckpointLabel}...`
              : 'No lives left...'}
          </p>
        </div>
      )}

      {/* Event Toast Banner — positioned cleanly below the top bar on mobile & tablet */}
      {hud.bannerMessage && !hud.playerCaught && (
        <div
          className="pointer-events-none absolute top-[4.6rem] left-1/2 w-full max-w-md -translate-x-1/2 px-4 xl:top-5"
          style={{ marginTop: 'var(--safe-top)' }}
        >
          <div
            className={`rounded-lg border px-4 py-1.5 text-center text-xs font-medium shadow-lg md:py-2 md:text-sm ${bannerStyle}`}
          >
            {hud.bannerMessage}
          </div>
        </div>
      )}

      {/* Unified Collapsible Top-Right Control Dock (Compact on mobile/tablet, expanded on desktop) */}
      <div
        className="pointer-events-none absolute top-2.5 right-3 z-30 flex flex-col items-end transition-transform duration-200 md:top-3.5 md:right-4"
        style={{
          paddingTop: 'var(--safe-top)',
          paddingRight: 'var(--safe-right)',
          transform: dockCollapsed
            ? 'translateY(calc(-100% + 28px + var(--safe-top)))'
            : 'translateY(0)',
        }}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-400/25 bg-[#07101f]/92 px-1.5 py-1.5 shadow-xl md:gap-1.5 md:px-2 lg:px-2.5 lg:py-2">
          {/* Return to Active Checkpoint / Start */}
          <button
            type="button"
            onClick={onRespawn}
            title="Return to active checkpoint (R)"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 lg:px-3"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Respawn</span>
          </button>

          {/* Toggle On-Screen Virtual Joystick */}
          <button
            type="button"
            onClick={onToggleJoystick}
            title="Toggle on-screen joystick"
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 lg:px-3 ${
              showJoystick
                ? 'bg-slate-800 text-sky-200'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Joystick</span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 lg:px-2.5"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span className="hidden xl:inline">{muted ? 'Muted' : 'Sound'}</span>
          </button>

          {/* Pause */}
          <button
            type="button"
            onClick={onPause}
            title="Pause (Esc)"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 lg:px-2.5"
          >
            <Pause className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Pause</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto mt-1.5 flex items-center gap-1.5 rounded-b-md border border-slate-500/30 bg-[#07101f]/90 px-3 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-slate-400/50 hover:text-white whitespace-nowrap shrink-0"
        >
          {dockCollapsed ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
});
