import { useState } from "react";
import { apiRequest } from "../../api";
import { useNotifications } from "../../components/Notifications";

function reportFilename(report) {
  const slug = [report.title || "report", report.subtitle || ""].join("-").normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, "-").replace(/^[-_]+|[-_]+$/g, "");
  return "seider-" + Array.from(slug).slice(0, 110).join("").replace(/[-_]+$/g, "") + ".pdf";
}

export default function ReportActions({ report, t, disabled }) {
  const [busy, setBusy] = useState("");
  const notify = useNotifications();
  const run = async (action) => {
    setBusy(action);
    try {
      const response = await apiRequest("/api/reports/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...report, action }) });
      if (!response.ok) throw new Error();
      if (action === "download") {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url; link.download = reportFilename(report); link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else notify(t.reportSent, "success");
    } catch { notify(t.reportError, "error"); }
    finally { setBusy(""); }
  };
  return <div className="report-actions">
    <button type="button" disabled={disabled || !!busy} onClick={() => run("download")}><i className={busy === "download" ? "pi pi-spin pi-spinner" : "pi pi-file-pdf"} /> {t.reportDownload}</button>
    <button type="button" disabled={disabled || !!busy} onClick={() => run("email")}><i className={busy === "email" ? "pi pi-spin pi-spinner" : "pi pi-envelope"} /> {t.reportEmail}</button>
  </div>;
}
