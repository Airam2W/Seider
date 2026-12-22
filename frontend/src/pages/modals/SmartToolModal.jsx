import TimelineDialog from "./TimelineDialog";

const toolIcons = {
  futureTool: "pi pi-sparkles",
  searchTool: "pi pi-search",
  spendingTool: "pi pi-chart-pie",
  comparisonTool: "pi pi-chart-line",
};

function SmartToolModal({ open, onClose, toolKey, t }) {
  const key = toolKey || "futureTool";
  return (
    <TimelineDialog
      open={open}
      onClose={onClose}
      labelledBy="smart-tool-modal-title"
      closeLabel={t.dismiss}
    >
      <span className="timeline-eyebrow">{t.toolsTitle}</span>
      <h2 id="smart-tool-modal-title">{t[key]}</h2>
      <p className="dialog-description">{t.toolPending}</p>
      <div className="tool-placeholder">
        <i className={toolIcons[key]} aria-hidden="true" />
        <p>{t.toolsIntro}</p>
      </div>
    </TimelineDialog>
  );
}

export default SmartToolModal;
