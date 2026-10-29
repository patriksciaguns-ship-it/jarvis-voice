interface ErrorBannerProps {
  message: string;
  hint?: string;
  /** 'unsupported' gets a distinct treatment suggesting Chrome. */
  variant?: 'error' | 'unsupported';
  onDismiss?: () => void;
}

/** Inline, dismissible error strip. */
export function ErrorBanner({
  message,
  hint,
  variant = 'error',
  onDismiss,
}: ErrorBannerProps) {
  const unsupported = variant === 'unsupported';
  return (
    <div
      role="alert"
      className={[
        'jv-slide-in w-full border px-4 py-3 flex items-start gap-3',
        unsupported
          ? 'border-lime-dim/50 bg-lime/5'
          : 'border-danger/50 bg-danger/5',
      ].join(' ')}
    >
      <span
        className={[
          'mt-0.5 text-xs font-semibold shrink-0',
          unsupported ? 'text-lime' : 'text-danger',
        ].join(' ')}
      >
        {unsupported ? '⚠' : '✕'}
      </span>
      <div className="flex-1 min-w-0">
        <div
          className={[
            'text-[10px] uppercase tracking-[0.25em] mb-0.5',
            unsupported ? 'text-lime-dim' : 'text-danger',
          ].join(' ')}
        >
          {unsupported ? 'browser unsupported' : 'error'}
        </div>
        <div className="text-sm text-text break-words">{message}</div>
        {hint && <div className="mt-1 text-xs text-dim break-words">↳ {hint}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="shrink-0 text-dim hover:text-text text-sm leading-none px-1"
        >
          ✕
        </button>
      )}
    </div>
  );
}
