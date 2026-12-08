import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

interface VirtualControlsProps {
  visible: boolean;
  onMove: (x: number, y: number) => void;
  onJumpChange: (held: boolean) => void;
}

const MAX_RADIUS = 38;

export const VirtualControls: React.FC<VirtualControlsProps> = ({
  visible,
  onMove,
  onJumpChange,
}) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPressed, setIsPressed] = useState(false);

  // Reset joystick cleanly whenever controls are hidden
  useEffect(() => {
    if (!visible) {
      activePointerId.current = null;
      setIsPressed(false);
      setKnobOffset({ x: 0, y: 0 });
      onMove(0, 0);
      onJumpChange(false);
    }
  }, [visible, onMove, onJumpChange]);

  if (!visible) return null;

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxRadius = Math.max(28, rect.width * 0.36);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    setKnobOffset({ x: dx, y: dy });
    onMove(dx / maxRadius, dy / maxRadius);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPressed(true);
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerId.current = null;
    setIsPressed(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Bottom-Left Virtual Joystick (anchored inside exact visible viewport) */}
      <div
        ref={baseRef}
        role="slider"
        aria-label="Movement joystick"
        aria-valuetext={`${Math.round((knobOffset.x / MAX_RADIUS) * 100)}, ${Math.round((knobOffset.y / MAX_RADIUS) * 100)}`}
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="pointer-events-auto absolute bottom-4 left-4 flex h-24 w-24 items-center justify-center rounded-full border border-slate-400/25 bg-[#070f1e]/80 shadow-lg transition-colors hover:border-sky-400/45 md:bottom-6 md:left-6 md:h-28 md:w-28"
        style={{
          touchAction: 'none',
          marginBottom: 'var(--safe-bottom)',
          marginLeft: 'var(--safe-left)',
        }}
      >
        {/* Subtle cardinal direction markers */}
        <div className="pointer-events-none absolute top-2.5 h-1.5 w-1.5 rounded-full bg-slate-400/40" />
        <div className="pointer-events-none absolute bottom-2.5 h-1.5 w-1.5 rounded-full bg-slate-400/40" />
        <div className="pointer-events-none absolute left-2.5 h-1.5 w-1.5 rounded-full bg-slate-400/40" />
        <div className="pointer-events-none absolute right-2.5 h-1.5 w-1.5 rounded-full bg-slate-400/40" />

        {/* Movable thumbstick knob */}
        <div
          className={`pointer-events-none h-10 w-10 rounded-full border transition-colors duration-100 md:h-11 md:w-11 ${
            isPressed
              ? 'border-sky-300/80 bg-sky-400/40'
              : 'border-slate-300/40 bg-slate-600/55'
          }`}
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        />
      </div>

      {/* Bottom-Right Jump Action Button */}
      <div
        className="pointer-events-none absolute right-4 bottom-4 flex flex-col items-center gap-2.5 md:right-6 md:bottom-7"
        style={{
          marginBottom: 'var(--safe-bottom)',
          marginRight: 'var(--safe-right)',
        }}
      >
        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            onJumpChange(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onJumpChange(false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            onJumpChange(false);
          }}
          className="pointer-events-auto flex h-18 w-18 flex-col items-center justify-center gap-0.5 rounded-full border border-sky-400/45 bg-[#0b1830]/88 text-sky-100 shadow-lg transition-transform duration-100 active:scale-95 hover:border-sky-300/75 hover:bg-[#102242]/95 md:h-20 md:w-20"
          style={{ touchAction: 'none' }}
        >
          <ArrowUp className="h-5 w-5 md:h-6 md:w-6" />
          <span className="text-[11px] font-semibold tracking-wide">Jump</span>
        </button>
      </div>
    </div>
  );
};
