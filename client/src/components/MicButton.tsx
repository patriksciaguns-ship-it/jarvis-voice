import { useEffect, useRef } from 'react';

interface MicButtonProps {
  listening: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onStart: () => void;
  onStop: () => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Big press-and-hold mic. Pointer down/up drives listening; a global Spacebar
 * (when not typing) mirrors it. Auto-repeat keydown is ignored.
 */
export function MicButton({
  listening,
  disabled = false,
  disabledReason,
  onStart,
  onStop,
}: MicButtonProps) {
  // Keep handlers off the render-captured props for the global listeners.
  const stateRef = useRef({ listening, disabled, onStart, onStop });
  stateRef.current = { listening, disabled, onStart, onStop };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (isTypingTarget(e.target)) return;
      const s = stateRef.current;
      if (s.disabled || s.listening) return;
      e.preventDefault();
      s.onStart();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isTypingTarget(e.target)) return;
      const s = stateRef.current;
      if (!s.listening) return;
      e.preventDefault();
      s.onStop();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const handleDown = (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    if (!listening) onStart();
  };
  const handleUp = () => {
    if (listening) onStop();
  };

  return (
    <div className="flex flex-col items-center gap-4 select-none">
      <div className="relative flex items-center justify-center">
        {/* Pulse rings while listening */}
        {listening && (
          <>
            <span className="jv-pulse-ring pointer-events-none absolute h-36 w-36 rounded-full border border-lime" />
            <span
              className="jv-pulse-ring pointer-events-none absolute h-36 w-36 rounded-full border border-lime"
              style={{ animationDelay: '0.5s' }}
            />
          </>
        )}
        <button
          type="button"
          aria-label={listening ? 'Listening — release to stop' : 'Hold to speak'}
          aria-pressed={listening}
          disabled={disabled}
          onPointerDown={handleDown}
          onPointerUp={handleUp}
          onPointerLeave={handleUp}
          onPointerCancel={handleUp}
          onContextMenu={(e) => e.preventDefault()}
          className={[
            'relative h-36 w-36 rounded-full border flex items-center justify-center',
            'transition-all duration-150 touch-none',
            disabled
              ? 'border-line text-dim cursor-not-allowed opacity-50'
              : listening
                ? 'border-lime bg-lime/10 text-lime shadow-[0_0_40px_-8px_#ccff00] cursor-pointer'
                : 'border-line bg-surface text-lime-dim hover:border-lime-dim hover:text-lime cursor-pointer active:scale-95',
          ].join(' ')}
        >
          <MicGlyph active={listening} />
        </button>
      </div>
      <div className="text-center">
        <div
          className={[
            'text-xs uppercase tracking-[0.3em]',
            listening ? 'text-lime' : disabled ? 'text-dim' : 'text-dim',
          ].join(' ')}
        >
          {disabled ? 'UNAVAILABLE' : listening ? 'LISTENING' : 'HOLD TO SPEAK'}
        </div>
        {disabled && disabledReason && (
          <div className="mt-1 text-[10px] tracking-wide text-danger/80 max-w-[16rem]">
            {disabledReason}
          </div>
        )}
      </div>
    </div>
  );
}

function MicGlyph({ active }: { active: boolean }) {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={active ? 'drop-shadow-[0_0_6px_#ccff00]' : ''}
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="8" y1="21" x2="16" y2="21" />
    </svg>
  );
}
