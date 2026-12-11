/** Figma-style section header with an optional + button on the right. */
export function SectionHeader({
  title,
  onAdd,
  addDisabled = false,
  addTitle,
}: {
  title: string;
  onAdd?: () => void;
  addDisabled?: boolean;
  addTitle?: string;
}) {
  return (
    <div className="flex items-center justify-between px-3 h-10 border-t border-panel-border shrink-0">
      <span className="text-[13px] font-semibold text-panel-text-primary">{title}</span>
      {onAdd !== undefined && (
        <button
          onClick={onAdd}
          disabled={addDisabled}
          title={addTitle ?? `Add ${title.toLowerCase()}`}
          aria-label={`Add ${title.toLowerCase()}`}
          className="flex items-center justify-center w-5 h-5 rounded text-panel-text-label hover:text-panel-text-primary hover:bg-panel-row-hover disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-panel-text-label"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <line x1="5" y1="1" x2="5" y2="9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            <line x1="1" y1="5" x2="9" y2="5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
      )}
    </div>
  );
}
