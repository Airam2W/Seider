import { useEffect, useState } from "react";

export default function ScrollControls({ topLabel, bottomLabel, className = "", showAtTop = true }) {
  const [position, setPosition] = useState({ up: false, down: false });
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const remaining = document.documentElement.scrollHeight - window.innerHeight - y;
      setPosition(previous => {
        const next = { up: y > 240, down: remaining > 320 && (showAtTop || y > 240) };
        return previous.up === next.up && previous.down === next.down ? previous : next;
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect(); cancelAnimationFrame(frame);
    };
  }, [showAtTop]);
  const go = bottom => window.scrollTo({ top: bottom ? document.documentElement.scrollHeight : 0,
    behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  if (!position.up && !position.down) return null;
  return <div className={"scroll-controls " + className}>
    {position.up && <button type="button" onClick={() => go(false)} aria-label={topLabel} title={topLabel}><i className="pi pi-arrow-up" aria-hidden="true" /></button>}
    {position.down && <button type="button" onClick={() => go(true)} aria-label={bottomLabel} title={bottomLabel}><i className="pi pi-arrow-down" aria-hidden="true" /></button>}
  </div>;
}
