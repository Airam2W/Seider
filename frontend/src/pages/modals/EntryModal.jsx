import TimelineDialog from "./TimelineDialog";

function EntryModal({ open, onClose, t }) {
  return (
    <TimelineDialog
      open={open}
      onClose={onClose}
      labelledBy="entry-modal-title"
      closeLabel={t.dismiss}
    >
      <span className="timeline-eyebrow">SEIDER</span>
      <h2 id="entry-modal-title">{t.entryTitle}</h2>
      <p className="dialog-description">{t.entryIntro}</p>
    </TimelineDialog>
  );
}

export default EntryModal;
