import { useEffect, useRef } from "react";

function TimelineDialog({ open, onClose, labelledBy, closeLabel, className = "", children }) {
  const dialogRef = useRef(null);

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
      <div className="timeline-dialog-body">
        {children}
      </div>
    </dialog>
  );
}

export default TimelineDialog;
