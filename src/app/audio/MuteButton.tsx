interface MuteButtonProps {
  readonly muted: boolean;
  readonly onToggle: () => void;
}

/** A toggle with one unchanging name, so a screen reader hears "Mute sound, pressed or not". */
export function MuteButton({ muted, onToggle }: MuteButtonProps) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Mute sound"
      aria-pressed={muted}
      data-testid="mute"
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        {muted
          ? <path d="M16 9.5l5 5m0-5l-5 5" />
          : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />}
      </svg>
    </button>
  );
}
