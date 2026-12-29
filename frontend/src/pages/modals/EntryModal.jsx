import { useEffect, useMemo, useRef, useState } from "react";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import TimelineDialog from "./TimelineDialog";
import { currencyCodes } from "./currencies";
import { apiRequest, API_URL } from "../../api";
import { useNotifications } from "../../components/Notifications";
import { sanitizeRichText } from "../richText";
import "./modals.css";

const today = () => new Date().toLocaleDateString("en-CA");
const amount = (value) => Number(value || 0);
let lineSequence = 0;
const newLine = (currency, subcategoryId = "") => ({ id: ++lineSequence, subcategoryId, income: "", expense: "", foreignAmount: "", foreignCurrency: currency, receipt: null, preview: "" });
const groupedLines = (lines, currency) => {
  const map = new Map();
  lines.forEach((line) => {
    const key = String(line.categoryId);
    if (!map.has(key)) map.set(key, { categoryId: String(line.categoryId), lines: [] });
    map.get(key).lines.push({ ...newLine(currency, String(line.subcategoryId || "")), income: line.income === "0.00" ? "" : line.income, expense: line.expense === "0.00" ? "" : line.expense });
  });
  return [...map.values()];
};

function EntryModal({ open, onClose, t, currency = "USD", language = "en", onSaved, initialEntry = null }) {
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [entryDate, setEntryDate] = useState(today());
  const [groups, setGroups] = useState(() => [{ categoryId: "", lines: [newLine(currency)] }]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setLocalError] = useState("");
  const notify = useNotifications();
  const setError = (message) => { setLocalError(message); if (message) notify(message, "error"); };
  const [newName, setNewName] = useState("");
  const [newFirstSubcategory, setNewFirstSubcategory] = useState("");
  const [newSubcategories, setNewSubcategories] = useState({});
  const [removedReceiptIds, setRemovedReceiptIds] = useState([]);
  const editorRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setCategoriesLoading(true);
    setError(""); setNewName(""); setNewFirstSubcategory(""); setRemovedReceiptIds([]);
    apiRequest("/api/entries/").then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      const list = data.categories || [];
      setCategories(list);
      if (initialEntry) {
        setEntryDate(initialEntry.date);
        setGroups(groupedLines(initialEntry.lines || [], currency));
        setNotes(sanitizeRichText(initialEntry.notes || ""));
        if (editorRef.current) editorRef.current.innerHTML = sanitizeRichText(initialEntry.notes || "");
      } else {
        setEntryDate(today()); setNotes("");
        const first = list[0];
        setGroups([{ categoryId: first ? String(first.id) : "", lines: [newLine(currency, String(first?.subcategories?.[0]?.id || ""))] }]);
        if (editorRef.current) editorRef.current.innerHTML = "";
      }
    }).catch(() => setError(t.entryLoadError)).finally(() => setCategoriesLoading(false));
  }, [open, currency, initialEntry, t.entryLoadError]);

  useEffect(() => {
    if (!categoriesLoading && editorRef.current) {
      editorRef.current.innerHTML = sanitizeRichText(initialEntry?.notes || "");
    }
  }, [categoriesLoading, initialEntry]);

  const categoryById = useMemo(() => new Map(categories.map((item) => [String(item.id), item])), [categories]);
  const total = groups.reduce((sum, group) => sum + group.lines.reduce((subtotal, line) => subtotal + amount(line.income) - amount(line.expense), 0), 0);
  const updateGroup = (groupIndex, changes) => setGroups((old) => old.map((group, index) => index === groupIndex ? { ...group, ...changes } : group));
  const updateLine = (groupIndex, lineIndex, changes) => setGroups((old) => old.map((group, gi) => gi !== groupIndex ? group : { ...group, lines: group.lines.map((line, li) => li === lineIndex ? { ...line, ...changes } : line) }));
  const addGroup = () => {
    const first = categories[0];
    setGroups((old) => [...old, { categoryId: first ? String(first.id) : "", lines: [newLine(currency, String(first?.subcategories?.[0]?.id || ""))] }]);
  };
  const addCategory = async (event, groupIndex) => {
    event.preventDefault();
    if (newName.trim().length < 2) { setError(t.categoryNameRequired); return; }
    if (newFirstSubcategory.trim().length < 2) { setError(t.entryCategoryNeedsSubcategory); return; }
    try {
      const response = await apiRequest("/api/categories/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newName, subcategoryName: newFirstSubcategory }) });
      const value = await response.json(); if (!response.ok) throw new Error();
      const category = { ...value, isDefault: false, subcategories: value.subcategories || [] };
      setCategories((old) => [...old.filter((item) => String(item.id) !== String(category.id)), category]);
      const subId = String(category.subcategories[0]?.id || "");
      setGroups((old) => old.map((group, index) => index === groupIndex ? { ...group, categoryId: String(category.id), lines: group.lines.map((line) => ({ ...line, subcategoryId: subId })) } : group));
      setNewName(""); setNewFirstSubcategory(""); setError(""); notify(t.categoryCreated, "success");
    } catch { setError(t.entrySaveError); }
  };
  const addSubcategory = async (event, groupIndex, lineIndex, categoryId) => {
    event.preventDefault();
    const lineId = groups[groupIndex].lines[lineIndex].id;
    const name = newSubcategories[lineId] || "";
    if (name.trim().length < 2) { setError(t.subcategoryNameRequired); return; }
    try {
      const response = await apiRequest("/api/categories/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoryId, name }) });
      const value = await response.json(); if (!response.ok) throw new Error();
      setCategories((old) => old.map((item) => String(item.id) === String(categoryId) ? { ...item, subcategories: [...item.subcategories.filter((sub) => String(sub.id) !== String(value.id)), value] } : item));
      setGroups((old) => old.map((group) => group.categoryId !== String(categoryId) ? group : {
        ...group, lines: group.lines.map((line) => line.id === lineId ? { ...line, subcategoryId: String(value.id) } : line)
      }));
      setNewSubcategories((old) => ({ ...old, [lineId]: "" })); setError(""); notify(t.subcategoryCreated, "success");
    } catch { setError(t.entrySaveError); }
  };
  const applyConversion = async (groupIndex, lineIndex, field) => {
    const line = groups[groupIndex].lines[lineIndex]; const value = amount(line.foreignAmount); if (!value) { setError(t.enterAmountToConvert); return; }
    try {
      const response = await fetch(`https://api.frankfurter.dev/v2/rates?date=${entryDate}&base=${line.foreignCurrency}&quotes=${currency}`);
      if (!response.ok) throw new Error(); const rates = await response.json(); if (!rates.length) throw new Error();
      updateLine(groupIndex, lineIndex, { [field]: (value * Number(rates[0].rate)).toFixed(2), foreignAmount: "" });
      notify(t.conversionApplied, "success");
    } catch { setError(t.entryConversionError); }
  };
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    const lines = groups.flatMap((group) => group.lines.map((line) => ({ categoryId: Number(group.categoryId), subcategoryId: Number(line.subcategoryId), income: amount(line.income), expense: amount(line.expense), receipt: line.receipt })).filter((line) => line.income || line.expense));
    if (!lines.length) { setError(t.entryAmountRequired); setBusy(false); return; }
    if (lines.some((line) => !line.categoryId || !line.subcategoryId || line.income < 0 || line.expense < 0)) { setError(t.entryValidationError); setBusy(false); return; }
    const form = new FormData(); form.set("date", entryDate); form.set("currency", currency); form.set("notes", editorRef.current?.innerHTML || notes); form.set("lines", JSON.stringify(lines.map(({ receipt, ...line }) => line))); form.set("removeReceiptIds", JSON.stringify(removedReceiptIds));
    lines.forEach((line) => { if (line.receipt) form.append("receipts", line.receipt); });
    try {
      const url = initialEntry ? `/api/entries/${initialEntry.id}/` : "/api/entries/";
      const response = await apiRequest(url, { method: initialEntry ? "PUT" : "POST", body: form });
      const data = await response.json(); if (!response.ok) throw new Error(t.entrySaveError);
      onSaved?.(data.entry); onClose();
    } catch (err) { setError(err.message || t.entrySaveError); }
    finally { setBusy(false); }
  };
  const format = (command, value) => { editorRef.current?.focus(); document.execCommand(command, false, value); setNotes(editorRef.current?.innerHTML || ""); };
  const previewFile = (event, groupIndex, lineIndex) => {
    const file = event.target.files?.[0]; if (!file) return;
    const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : "";
    updateLine(groupIndex, lineIndex, { receipt: file, preview });
    notify(t.attachmentAdded, "success");
  };

  return <TimelineDialog open={open} onClose={onClose} labelledBy="entry-modal-title" closeLabel={t.dismiss} className="entry-dialog">
    <span className="timeline-eyebrow">{t.timelineLabel}</span><h2 id="entry-modal-title">{initialEntry ? t.entryEditTitle : t.entryTitle}</h2><p className="dialog-description">{t.entryIntro}</p>
    {categoriesLoading ? <LoadingSkeleton label={t.categoryLoading} /> : <form className="entry-form" onSubmit={save}>
      <label className="entry-date-field">{t.entryDate}<input type="date" value={entryDate} max={today()} onChange={(event) => setEntryDate(event.target.value)} required /></label>
      <div className="entry-groups">{groups.map((group, groupIndex) => {
        const category = categoryById.get(String(group.categoryId));
        return <section className="entry-group" key={groupIndex}>
          <div className="entry-group-head"><label>{t.entryCategory}<select value={group.categoryId} onChange={(event) => { updateGroup(groupIndex, { categoryId: event.target.value, lines: group.lines.map((line) => ({ ...line, subcategoryId: "" })) }); }} required><option value="" disabled>{t.entryChooseCategory}</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.isDefault ? (t.categoryNames?.[item.key] || item.name) : item.name}</option>)}</select></label>
            <div className="entry-new-category"><input aria-label={t.entryNewCategory} placeholder={t.entryNewCategory} value={newName} onChange={(event) => setNewName(event.target.value)} /><input aria-label={t.entryFirstSubcategory} placeholder={t.entryFirstSubcategory} value={newFirstSubcategory} onChange={(event) => setNewFirstSubcategory(event.target.value)} /><button type="button" onClick={(event) => addCategory(event, groupIndex)} aria-label={t.entryAddCategory}><i className="pi pi-plus" /></button></div>
            {groups.length > 1 && <button className="entry-icon-button" type="button" aria-label={t.entryRemoveCategory} onClick={() => setGroups((old) => old.filter((_, index) => index !== groupIndex))}><i className="pi pi-trash" /></button>}</div>
          {group.lines.map((line, lineIndex) => <div className="entry-line" key={line.id}>
            <div className="entry-subcategory-row">
              <label>{t.entrySubcategory}<select value={line.subcategoryId} onChange={(event) => updateLine(groupIndex, lineIndex, { subcategoryId: event.target.value })} required>
                <option value="" disabled>{t.entryChooseSubcategory}</option>
                {category?.subcategories?.map((item) => <option key={item.id} value={item.id}>{item.isDefault ? (t.subcategoryNames?.[item.key] || item.name) : item.name}</option>)}
              </select></label>
              <div className="entry-inline-create">
                <input aria-label={t.entryNewSubcategory} placeholder={t.entryNewSubcategory} value={newSubcategories[line.id] || ""} onChange={(event) => setNewSubcategories((old) => ({ ...old, [line.id]: event.target.value }))} />
                <button type="button" aria-label={t.entryAddSubcategory} disabled={!category} onClick={(event) => addSubcategory(event, groupIndex, lineIndex, group.categoryId)}><i className="pi pi-plus" /></button>
              </div>
            </div>
            <div className="entry-amounts"><label>{t.entryIncome}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.income} onChange={(event) => updateLine(groupIndex, lineIndex, { income: event.target.value })} placeholder="0.00" /></label><label>{t.entryExpense}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.expense} onChange={(event) => updateLine(groupIndex, lineIndex, { expense: event.target.value })} placeholder="0.00" /></label>{group.lines.length > 1 && <button type="button" className="entry-icon-button entry-remove-line" onClick={() => updateGroup(groupIndex, { lines: group.lines.filter((_, index) => index !== lineIndex) })} aria-label={t.entryRemoveLine}><i className="pi pi-trash" /></button>}</div>
            <div className="entry-convert"><label>{t.entryConvertFrom}<input type="number" min="0" step="0.01" inputMode="decimal" value={line.foreignAmount} onChange={(event) => updateLine(groupIndex, lineIndex, { foreignAmount: event.target.value })} placeholder="0.00" /></label><select aria-label={t.fromCurrency} value={line.foreignCurrency} onChange={(event) => updateLine(groupIndex, lineIndex, { foreignCurrency: event.target.value })}>{currencyCodes.map((code) => <option key={code}>{code}</option>)}</select><button type="button" onClick={() => applyConversion(groupIndex, lineIndex, "expense")} title={t.entryPutInExpense}><i className="pi pi-arrow-down" /></button><button type="button" onClick={() => applyConversion(groupIndex, lineIndex, "income")} title={t.entryPutInIncome}><i className="pi pi-arrow-up" /></button></div>
            <div className="entry-upload-row"><label className="entry-file-button"><i className="pi pi-paperclip" /> {line.receipt?.name || t.entryAttach}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" onChange={(event) => previewFile(event, groupIndex, lineIndex)} /></label><label className="entry-file-button camera"><i className="pi pi-camera" /> {t.entryTakePhoto}<input type="file" accept="image/*" capture="environment" onChange={(event) => previewFile(event, groupIndex, lineIndex)} /></label><span>{t.entryFileLimit}</span></div>
            {line.receipt && <div className="entry-file-preview">{line.preview ? <img src={line.preview} alt={line.receipt.name} /> : <i className="pi pi-file-pdf" />}<span>{line.receipt.name}</span></div>}
          </div>)}
          <button type="button" className="entry-add-line" onClick={() => updateGroup(groupIndex, { lines: [...group.lines, newLine(currency)] })}><i className="pi pi-plus" /> {t.entryAddLine}</button>
        </section>;
      })}</div>
      <div className="entry-add-tools"><button type="button" className="entry-secondary" onClick={addGroup}><i className="pi pi-plus" /> {t.entryAddCategory}</button></div>
      {initialEntry?.receipts?.length > 0 && <div className="entry-existing-receipts"><strong>{t.entryExistingFiles}</strong>{initialEntry.receipts.filter((receipt) => !removedReceiptIds.includes(receipt.id)).map((receipt) => <div className="entry-existing-file" key={receipt.id}>{receipt.contentType?.startsWith("image/") ? <img src={`${API_URL}${receipt.url}`} alt={receipt.name} /> : <i className="pi pi-file-pdf" />}<span>{receipt.name}</span><button type="button" onClick={() => setRemovedReceiptIds((old) => [...old, receipt.id])} aria-label={t.entryRemoveFile}><i className="pi pi-times" /></button></div>)}</div>}
      <div className="entry-notes-field"><span>{t.entryNotes}</span><div className="entry-rich-toolbar" role="toolbar" aria-label={t.entryFormatting}><button type="button" onClick={() => format("bold")} aria-label={t.entryBold}><i className="pi pi-bold" /></button><button type="button" onClick={() => format("italic")} aria-label={t.entryItalic}><i className="pi pi-italic" /></button><button type="button" onClick={() => format("underline")} aria-label={t.entryUnderline}><i className="pi pi-underline" /></button><button type="button" onClick={() => format("insertUnorderedList")} aria-label={t.entryBullets}><i className="pi pi-list" /></button><label title={t.entryTextColor}><i className="pi pi-palette" /><input type="color" defaultValue="#287fb5" onChange={(event) => format("foreColor", event.target.value)} /></label></div><div className="entry-rich-editor" ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={t.entryNotes} data-placeholder={t.entryNotesPlaceholder} onInput={(event) => setNotes(event.currentTarget.innerHTML)} /></div>
      <div className="entry-total"><span>{t.entryTotal}</span><strong>{new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(total)}</strong></div>
      {error && <p className="entry-error" role="alert">{error}</p>}
      <div className="entry-actions"><button className="entry-save" type="submit" disabled={busy}><i className={`pi ${busy ? "pi-spin pi-spinner" : "pi-check"}`} /> {busy ? t.entrySaving : initialEntry ? t.entryUpdate : t.entrySave}</button><button className="entry-cancel" type="button" onClick={onClose}>{t.close}</button></div>
    </form>}
  </TimelineDialog>;
}

export default EntryModal;
