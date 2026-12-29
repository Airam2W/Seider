import { useEffect, useRef, useState } from "react";

const languages = [["en", "English"], ["es", "Español"], ["ja", "日本語"], ["ko", "한국어"]];

export default function LanguagePicker({ value, onChange, label }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const trigger = useRef(null);
  const options = useRef([]);
  const selected = Math.max(0, languages.findIndex(([code]) => code === value));
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    options.current[selected]?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, selected]);
  const focusOption = index => {
    const next = (index + languages.length) % languages.length;
    setActive(next); options.current[next]?.focus();
  };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const choose = code => { onChange(code); close(); };
  return <div className="language-control" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button type="button" ref={trigger} className="language-trigger" aria-label={label + ": " + languages[selected][1]}
      aria-haspopup="listbox" aria-expanded={open} onClick={() => { if (open) close(); else { setActive(selected); setOpen(true); } }}
      onKeyDown={event => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActive(selected); setOpen(true); } }}>
      <i className="pi pi-globe" aria-hidden="true" /><span>{languages[selected][1]}</span><i className="pi pi-angle-down" aria-hidden="true" />
    </button>
    {open && <div className="language-menu" role="listbox" aria-label={label} onKeyDown={event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); focusOption(active + (event.key === "ArrowDown" ? 1 : -1)); }
      else if (event.key === "Home" || event.key === "End") { event.preventDefault(); focusOption(event.key === "Home" ? 0 : languages.length - 1); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    }}>
      {languages.map(([code, name], index) => <button type="button" key={code} role="option" aria-selected={code === value}
        ref={element => { options.current[index] = element; }} tabIndex={index === active ? 0 : -1}
        onFocus={() => setActive(index)} onClick={() => choose(code)}>
        <span lang={code}>{name}</span>{code === value && <i className="pi pi-check" aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
