import { useEffect, useMemo, useState } from "react";
import TimelineDialog from "./TimelineDialog";
import { currencyCodes } from "./currencies";
import { apiRequest } from "../../api";
import "./modals.css";

const today = () => new Date().toLocaleDateString("en-CA");
const amount = (value) => Number(value || 0);

function EntryModal({ open, onClose, t, currency = "USD", language = "en", onSaved }) {
  const [categories, setCategories] = useState([]);
  const [entryDate, setEntryDate] = useState(today());
  const [groups, setGroups] = useState([{ categoryId: "", lines: [{ subcategoryId: "", income: "", expense: "", foreignAmount: "", foreignCurrency: currency, receipt: null }] }]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const [newSubcategory, setNewSubcategory] = useState("");

  useEffect(() => {
    if (!open) return;
    setEntryDate(today()); setNotes(""); setError("");
    apiRequest("/api/entries/").then(async (response) => {
      if (!response.ok) throw new Error(t.entryLoadError);
      const data = await response.json(); setCategories(data.categories || []);
      const first = data.categories?.[0];
      setGroups([{ categoryId: first ? String(first.id) : "", lines: [{ subcategoryId: first?.subcategories?.[0] ? String(first.subcategories[0].id) : "", income: "", expense: "", foreignAmount: "", foreignCurrency: currency, receipt: null }] }]);
    }).catch(() => setError(t.entryLoadError));
  }, [open, currency, t.entryLoadError]);

  const categoryById = useMemo(() => new Map(categories.map((item) => [String(item.id), item])), [categories]);
  const total = groups.reduce((sum, group) => sum + group.lines.reduce((subtotal, line) => subtotal + amount(line.income) - amount(line.expense), 0), 0);
  const updateGroup = (groupIndex, changes) => setGroups((old) => old.map((group, index) => index === groupIndex ? { ...group, ...changes } : group));
  const updateLine = (groupIndex, lineIndex, changes) => setGroups((old) => old.map((group, gi) => gi !== groupIndex ? group : { ...group, lines: group.lines.map((line, li) => li === lineIndex ? { ...line, ...changes } : line) }));
  const addGroup = () => setGroups((old) => [...old, { categoryId: categories[0] ? String(categories[0].id) : "", lines: [{ subcategoryId: "", income: "", expense: "", foreignAmount: "", foreignCurrency: currency, receipt: null }] }]);

  const addCategory = async (event) => {
    event.preventDefault();
    if (newName.trim().length < 2) return;
    try {
      const response = await apiRequest("/api/categories/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newName }) });
      const value = await response.json(); if (!response.ok) throw new Error(t.entrySaveError);
      const category = { ...value, subcategories: [] };
      setCategories((old) => [...old, category]); setGroups((old) => old.map((group, index) => index === 0 && !group.categoryId ? { ...group, categoryId: String(category.id) } : group)); setNewName("");
    } catch { setError(t.entrySaveError); }
  };
  const addSubcategory = async (event, categoryId) => {
    event.preventDefault();
    if (newSubcategory.trim().length < 2) return;
    try {
      const response = await apiRequest("/api/categories/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoryId, name: newSubcategory }) });
      const value = await response.json(); if (!response.ok) throw new Error(t.entrySaveError);
      setCategories((old) => old.map((item) => String(item.id) === String(categoryId) ? { ...item, subcategories: [...item.subcategories, value] } : item)); setNewSubcategory("");
    } catch { setError(t.entrySaveError); }
  };
  const applyConversion = async (groupIndex, lineIndex, field) => {
    const line = groups[groupIndex].lines[lineIndex];
    const value = amount(line.foreignAmount);
    if (!value) return;
    try {
      const url = `https://api.frankfurter.dev/v2/rates?date=${entryDate}&base=${line.foreignCurrency}&quotes=${currency}`;
      const response = await fetch(url); if (!response.ok) throw new Error();
      const rates = await response.json();
      if (!rates.length) throw new Error();
      updateLine(groupIndex, lineIndex, { [field]: (value * Number(rates[0].rate)).toFixed(2), foreignAmount: "" });
    } catch { setError(t.entryConversionError); }
  };
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    const lines = groups.flatMap((group) => group.lines.map((line) => ({ categoryId: Number(group.categoryId), subcategoryId: line.subcategoryId ? Number(line.subcategoryId) : null, income: amount(line.income), expense: amount(line.expense), receipt: line.receipt })).filter((line) => line.income || line.expense));
    if (!lines.length) { setError(t.entryAmountRequired); setBusy(false); return; }
    if (lines.some((line) => !line.categoryId || line.income < 0 || line.expense < 0)) { setError(t.entryValidationError); setBusy(false); return; }
    const form = new FormData(); form.set("date", entryDate); form.set("currency", currency); form.set("notes", notes); form.set("lines", JSON.stringify(lines.map(({ receipt, ...line }) => line)));
    lines.forEach((line) => { if (line.receipt) form.append("receipts", line.receipt); });
    try {
      const response = await apiRequest("/api/entries/", { method: "POST", body: form });
      const data = await response.json(); if (!response.ok) throw new Error(t.entrySaveError);
      onSaved?.(data.entry); onClose();
    } catch (err) { setError(err.message || t.entrySaveError); }
    finally { setBusy(false); }
  };

  return <TimelineDialog open={open} onClose={onClose} labelledBy="entry-modal-title" closeLabel={t.dismiss} className="entry-dialog">
    <span className="timeline-eyebrow">{t.timelineLabel}</span><h2 id="entry-modal-title">{t.entryTitle}</h2><p className="dialog-description">{t.entryIntro}</p>
    <form className="entry-form" onSubmit={save}>
      <label className="entry-date-field">{t.entryDate}<input type="date" value={entryDate} max={today()} onChange={(event) => setEntryDate(event.target.value)} required /></label>
      <div className="entry-groups">
        {groups.map((group, groupIndex) => {
          const category = categoryById.get(String(group.categoryId));
          return <section className="entry-group" key={groupIndex}>
            <div className="entry-group-head"><label>{t.entryCategory}<select value={group.categoryId} onChange={(event) => { const next = categoryById.get(event.target.value); updateGroup(groupIndex, { categoryId: event.target.value, lines: group.lines.map((line) => ({ ...line, subcategoryId: String(next?.subcategories?.[0]?.id || "") })) }); }} required>
              <option value="">{t.entryChooseCategory}</option>{categories.map((item) => <option key={item.id} value={item.id}>{t.categoryNames?.[item.key] || item.name}</option>)}
            </select></label><button className="entry-icon-button" type="button" aria-label={t.entryRemoveCategory} onClick={() => setGroups((old) => old.length > 1 ? old.filter((_, index) => index !== groupIndex) : old)}><i className="pi pi-trash" /></button></div>
            {category?.subcategories?.length > 0 && <div className="entry-subcategory-row"><label>{t.entrySubcategory}<select value={group.lines[0]?.subcategoryId || ""} onChange={(event) => updateLine(groupIndex, 0, { subcategoryId: event.target.value })}><option value="">{t.entryNoSubcategory}</option>{category.subcategories.map((item) => <option key={item.id} value={item.id}>{t.subcategoryNames?.[item.key] || item.name}</option>)}</select></label><div className="entry-inline-create"><input aria-label={t.entryNewSubcategory} placeholder={t.entryNewSubcategory} value={newSubcategory} onChange={(event) => setNewSubcategory(event.target.value)} /><button type="button" aria-label={t.entryAddSubcategory} onClick={(event) => addSubcategory(event, group.categoryId)}><i className="pi pi-plus" /></button></div></div>}
            {group.lines.map((line, lineIndex) => <div className="entry-line" key={lineIndex}>
              <div className="entry-amounts"><label>{t.entryIncome}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.income} onChange={(event) => updateLine(groupIndex, lineIndex, { income: event.target.value })} placeholder="0.00" /></label><label>{t.entryExpense}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.expense} onChange={(event) => updateLine(groupIndex, lineIndex, { expense: event.target.value })} placeholder="0.00" /></label></div>
              <div className="entry-convert"><label>{t.entryConvertFrom}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.foreignAmount} onChange={(event) => updateLine(groupIndex, lineIndex, { foreignAmount: event.target.value })} placeholder="0.00" /></label><select aria-label={t.fromCurrency} value={line.foreignCurrency} onChange={(event) => updateLine(groupIndex, lineIndex, { foreignCurrency: event.target.value })}>{currencyCodes.map((code) => <option key={code}>{code}</option>)}</select><button type="button" onClick={() => applyConversion(groupIndex, lineIndex, "expense")} title={t.entryPutInExpense}><i className="pi pi-arrow-down" /></button><button type="button" onClick={() => applyConversion(groupIndex, lineIndex, "income")} title={t.entryPutInIncome}><i className="pi pi-arrow-up" /></button></div>
              <div className="entry-upload-row"><label className="entry-file-button"><i className="pi pi-paperclip" /> {line.receipt?.name || t.entryAttach}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" onChange={(event) => updateLine(groupIndex, lineIndex, { receipt: event.target.files?.[0] || null })} /></label><label className="entry-file-button camera"><i className="pi pi-camera" /> {t.entryTakePhoto}<input type="file" accept="image/*" capture="environment" onChange={(event) => updateLine(groupIndex, lineIndex, { receipt: event.target.files?.[0] || null })} /></label><span>{t.entryFileLimit}</span></div>
            </div>)}
            <button type="button" className="entry-add-line" onClick={() => updateGroup(groupIndex, { lines: [...group.lines, { subcategoryId: String(category?.subcategories?.[0]?.id || ""), income: "", expense: "", foreignAmount: "", foreignCurrency: currency, receipt: null }] })}><i className="pi pi-plus" /> {t.entryAddLine}</button>
          </section>;
        })}
      </div>
      <div className="entry-add-tools"><button type="button" className="entry-secondary" onClick={addGroup}><i className="pi pi-plus" /> {t.entryAddCategory}</button><div className="entry-inline-create"><input aria-label={t.entryNewCategory} placeholder={t.entryNewCategory} value={newName} onChange={(event) => setNewName(event.target.value)} /><button type="button" aria-label={t.entryAddCategory} onClick={(event) => addCategory(event)}><i className="pi pi-plus" /></button></div></div>
      <label className="entry-notes-field">{t.entryNotes}<textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={10000} rows={3} placeholder={t.entryNotesPlaceholder} /></label>
      <div className="entry-total"><span>{t.entryTotal}</span><strong>{new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(total)}</strong></div>
      {error && <p className="entry-error" role="alert">{error}</p>}
      <div className="entry-actions"><button className="entry-save" type="submit" disabled={busy}><i className={`pi ${busy ? "pi-spin pi-spinner" : "pi-check"}`} /> {busy ? t.entrySaving : t.entrySave}</button><button className="entry-cancel" type="button" onClick={onClose}>{t.close}</button></div>
    </form>
  </TimelineDialog>;
}

export default EntryModal;
