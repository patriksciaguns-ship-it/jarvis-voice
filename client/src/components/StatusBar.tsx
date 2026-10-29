export type HealthState = 'unknown' | 'ok' | 'down';

interface StatusBarProps {
  health: HealthState;
}

const dotColor: Record<HealthState, string> = {
  unknown: 'bg-dim',
  ok: 'bg-lime shadow-[0_0_8px_#ccff00]',
  down: 'bg-danger shadow-[0_0_8px_#ff5a5a]',
};

const dotLabel: Record<HealthState, string> = {
  unknown: 'CHECKING',
  ok: 'ONLINE',
  down: 'OFFLINE',
};

/** Bottom strip: app name, backend health, usage hint. */
export function StatusBar({ health }: StatusBarProps) {
  return (
    <footer className="w-full border-t border-line bg-surface/70 backdrop-blur-sm">
      <div className="mx-auto max-w-5xl px-4 py-2.5 flex items-center justify-between gap-4 text-[10px] uppercase tracking-[0.25em]">
        <div className="flex items-center gap-2 text-lime-dim">
          <span className="text-lime">◆</span>
          JARVIS&nbsp;VOICE
        </div>
        <div className="hidden sm:block text-dim">
          HOLD MIC OR SPACE TO SPEAK
        </div>
        <div className="flex items-center gap-2 text-dim">
          <span className={`inline-block h-2 w-2 rounded-full ${dotColor[health]}`} />
          <span>API {dotLabel[health]}</span>
        </div>
      </div>
    </footer>
  );
}
