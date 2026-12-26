import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import "./Notifications.css";

const NotificationContext = createContext(null);
const languages = { en, es, ja, ko };

export function queueNotification(message, type = "success") {
  sessionStorage.setItem("seider.notification", JSON.stringify({ message, type }));
}

export function useNotifications() {
  return useContext(NotificationContext);
}

function activeDialog() {
  const dialogs = document.querySelectorAll("dialog[open]");
  return dialogs[dialogs.length - 1] || document.body;
}

export function NotificationProvider({ children }) {
  const [items, setItems] = useState([]);
  const [target, setTarget] = useState(activeDialog);
  const stackRef = useRef(null);
  const nextId = useRef(0);
  const notify = useCallback((message, type = "info") => {
    if (!message) return;
    const item = { id: ++nextId.current, message, type, created: Date.now() };
    setItems((old) => [...old.slice(-2), item]);
  }, []);
  const dismiss = useCallback((id) => setItems((old) => old.filter((item) => item.id !== id)), []);

  useEffect(() => {
    const observer = new MutationObserver(() => setTarget(activeDialog()));
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    const flash = sessionStorage.getItem("seider.notification");
    if (flash) {
      sessionStorage.removeItem("seider.notification");
      try { const item = JSON.parse(flash); notify(item.message, item.type); } catch { /* Ignore invalid stored notices. */ }
    }
    return () => observer.disconnect();
  }, [notify]);

  useEffect(() => {
    const timers = items.map((item) => window.setTimeout(() => dismiss(item.id), Math.max(0, (item.type === "error" ? 7500 : 4500) - (Date.now() - item.created))));
    return () => timers.forEach(window.clearTimeout);
  }, [items, dismiss]);

  useLayoutEffect(() => {
    const stack = stackRef.current;
    if (!stack || !items.length || !stack.showPopover) return;
    try { if (!stack.matches(":popover-open")) stack.showPopover(); } catch { /* Fixed positioning remains available. */ }
  }, [items.length, target]);

  const language = languages[document.documentElement.lang] || en;
  const icons = { success: "pi-check-circle", error: "pi-exclamation-circle", info: "pi-info-circle" };
  return <NotificationContext.Provider value={notify}>
    {children}
    {items.length > 0 && createPortal(
      <div className="notification-stack" ref={stackRef} popover="manual">
        {items.map((item) => <div key={item.id} className={`notification-item notification-${item.type}`} role={item.type === "error" ? "alert" : "status"}>
          <i className={`pi ${icons[item.type] || icons.info}`} aria-hidden="true" />
          <span>{item.message}</span>
          <button type="button" onClick={() => dismiss(item.id)} aria-label={language.close}><i className="pi pi-times" aria-hidden="true" /></button>
        </div>)}
      </div>, target
    )}
  </NotificationContext.Provider>;
}
