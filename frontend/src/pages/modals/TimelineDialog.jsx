import { useEffect, useRef, useState } from "react";

function TimelineDialog({ open, onClose, labelledBy, closeLabel, className = "", children }) {
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const [showTop, setShowTop] = useState(false);
  const topLabel = ({ en: "Back to top", es: "Volver arriba", ja: "上へ戻る", ko: "맨 위로" })[document.documentElement.lang] || "Back to top";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      className={`timeline-dialog ${className}`.trim()}
      ref={dialogRef}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby={labelledBy}
    >
      <button
        className="timeline-dialog-close"
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <i className="pi pi-times" aria-hidden="true" />
      </button>
      <div className={"timeline-dialog-body" + (showTop ? " has-scroll-control" : "")} ref={bodyRef}
        onScroll={event => setShowTop(event.currentTarget.scrollTop > 300)}>
        {children}
      </div>
      {showTop && <button type="button" className="dialog-scroll-top" aria-label={topLabel} title={topLabel}
        onClick={() => bodyRef.current?.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })}>
        <i className="pi pi-arrow-up" aria-hidden="true" />
      </button>}
    </dialog>
  );
}

export default TimelineDialog;
