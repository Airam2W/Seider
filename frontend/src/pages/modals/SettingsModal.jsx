import { useEffect, useRef, useState } from "react";
import TimelineDialog from "./TimelineDialog";
import LanguagePicker from "../../components/LanguagePicker";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import { goals, goalLabel } from "../goalOptions";
import { supportedCurrencies } from "./currencies";
import { apiRequest } from "../../api";
import {
  useNotifications,
  queueNotification,
} from "../../components/Notifications";

function SettingsModal({
  open,
  onClose,
  user,
  name,
  onNameChange,
  onNameUpdated,
  onAccountDeleted,
  onEntriesDeleted,
  t,
  language,
  currency,
  onLanguageChange,
  onCurrencyChange,
  goal,
  onGoalChange,
  onSaveGoal,
  saving,
  onSubmit,
}) {
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const pendingNames = useRef({});
  const [namesChanged, setNamesChanged] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [firstSubcategory, setFirstSubcategory] = useState("");
  const [newSubs, setNewSubs] = useState({});
  const [busy, setBusy] = useState("");
  const notify = useNotifications();
  const setNotice = (message) => {
    if (message) notify(message, "success");
  };
  const setError = (message) => {
    if (message) notify(message, "error");
  };
  const [confirmTarget, setConfirmTarget] = useState("");
  const [entriesPassword, setEntriesPassword] = useState("");
  const [entriesPhrase, setEntriesPhrase] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [accountPhrase, setAccountPhrase] = useState("");

  const loadCategories = async () => {
    const response = await apiRequest("/api/categories/");
    if (!response.ok) throw new Error();
    const data = await response.json();
    setCategories((data.categories || []).map((category) => ({
      ...category,
      name: pendingNames.current[`category-${category.id}`]?.name ?? category.name,
      subcategories: category.subcategories.map((sub) => ({
        ...sub, name: pendingNames.current[`subcategory-${sub.id}`]?.name ?? sub.name,
      })),
    })));
  };
  useEffect(() => {
    if (!open) return;
    setError("");
    setNotice("");
    loadCategories().catch(() => setError(t.categoryLoadError)).finally(() => setCategoriesLoading(false));
  }, [open, t.categoryLoadError]);

  const changeCategory = (categoryId, changes) => {
    pendingNames.current[`category-${categoryId}`] = { targetType: "category", categoryId, ...changes };
    setNamesChanged(true);
    setCategories((old) =>
      old.map((item) =>
        String(item.id) === String(categoryId) ? { ...item, ...changes } : item,
      ),
    );
  };
  const changeSubcategory = (categoryId, subId, changes) => {
    pendingNames.current[`subcategory-${subId}`] = { targetType: "subcategory", categoryId, subcategoryId: subId, ...changes };
    setNamesChanged(true);
    setCategories((old) =>
      old.map((item) =>
        String(item.id) === String(categoryId)
          ? {
              ...item,
              subcategories: item.subcategories.map((sub) =>
                String(sub.id) === String(subId) ? { ...sub, ...changes } : sub,
              ),
            }
          : item,
      ),
    );
  };

  const saveCategoryChanges = async () => {
    const changes = Object.entries(pendingNames.current);
    if (changes.some(([, item]) => item.name.trim().length < 2)) {
      setError(t.categoryNameRequired);
      return;
    }
    setBusy("save-categories");
    try {
      for (const [key, item] of changes) {
        const response = await apiRequest("/api/categories/", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        if (!response.ok) throw new Error();
        delete pendingNames.current[key];
      }
      await loadCategories();
      setNotice(t.categoryChangesSaved);
    } catch {
      setError(t.categoryActionError);
    } finally {
      setNamesChanged(Object.keys(pendingNames.current).length > 0);
      setBusy("");
    }
  };
  const addCategory = async (event) => {
    event.preventDefault();
    setError("");
    if (newCategory.trim().length < 2) {
      setError(t.categoryNameRequired);
      return;
    }
    if (firstSubcategory.trim().length < 2) {
      setError(t.categoryNeedsSubcategory);
      return;
    }
    setBusy("create-category");
    try {
      const response = await apiRequest("/api/categories/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCategory,
          subcategoryName: firstSubcategory,
        }),
      });
      if (!response.ok) throw new Error();
      await loadCategories();
      setNewCategory("");
      setFirstSubcategory("");
      setNotice(t.categoryCreated);
    } catch {
      setError(t.categoryActionError);
    } finally {
      setBusy("");
    }
  };
  const addSubcategory = async (categoryId) => {
    const nameValue = newSubs[categoryId] || "";
    if (nameValue.trim().length < 2) {
      setError(t.subcategoryNameRequired);
      return;
    }
    setBusy(`add-sub-${categoryId}`);
    setError("");
    try {
      const response = await apiRequest("/api/categories/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId, name: nameValue }),
      });
      if (!response.ok) throw new Error();
      await loadCategories();
      setNewSubs((old) => ({ ...old, [categoryId]: "" }));
      setNotice(t.subcategoryCreated);
    } catch {
      setError(t.categoryActionError);
    } finally {
      setBusy("");
    }
  };
  const saveName = async (event) => {
    event.preventDefault();
    setError("");
    setBusy("name");
    try {
      const response = await apiRequest("/api/profile/", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) throw new Error();
      onNameChange(name.trim());
      onNameUpdated?.(name.trim());
      setNotice(t.profileSaved);
    } catch {
      setError(t.profileSaveError);
    } finally {
      setBusy("");
    }
  };
  const removeCategoryItem = async (
    categoryId,
    targetType,
    subcategoryId = null,
  ) => {
    const key = `${targetType}-${subcategoryId || categoryId}`;
    setBusy(key);
    setError("");
    try {
      const response = await apiRequest("/api/categories/", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, categoryId, subcategoryId }),
      });
      if (!response.ok) throw new Error();
      if (targetType === "category") {
        for (const [pendingKey, item] of Object.entries(pendingNames.current)) {
          if (String(item.categoryId) === String(categoryId)) delete pendingNames.current[pendingKey];
        }
      } else {
        delete pendingNames.current[`subcategory-${subcategoryId}`];
      }
      setNamesChanged(Object.keys(pendingNames.current).length > 0);
      await loadCategories();
      setConfirmTarget("");
      setNotice(
        targetType === "category" ? t.categoryDeleted : t.subcategoryDeleted,
      );
    } catch {
      setError(
        targetType === "subcategory"
          ? t.subcategoryDeleteError
          : t.categoryDeleteError,
      );
    } finally {
      setBusy("");
    }
  };
  const destructiveAction = async (event, type) => {
    event.preventDefault();
    setBusy(type);
    setError("");
    const isEntries = type === "entries";
    const phrase = isEntries ? entriesPhrase : accountPhrase;
    const password = isEntries ? entriesPassword : accountPassword;
    const expected = isEntries ? "DELETE ENTRIES" : "DELETE MY ACCOUNT";
    if (phrase.trim() !== expected) {
      setError(
        isEntries ? t.deleteEntriesPhraseError : t.deleteAccountPhraseError,
      );
      setBusy("");
      return;
    }
    try {
      const response = await apiRequest(
        isEntries ? "/api/account/delete-entries/" : "/api/account/delete/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password, confirmation: phrase.trim() }),
        },
      );
      if (!response.ok) throw new Error();
      if (isEntries) {
        setEntriesPassword("");
        setEntriesPhrase("");
        setConfirmTarget("");
        setNotice(t.entriesDeleted);
        onEntriesDeleted?.();
      } else {
        queueNotification(t.accountDeleted);
        onAccountDeleted?.();
        window.location.replace(import.meta.env.BASE_URL);
      }
    } catch {
      setError(isEntries ? t.deleteEntriesError : t.deleteAccountError);
    } finally {
      setBusy("");
    }
  };

  return (
    <TimelineDialog
      open={open}
      onClose={onClose}
      labelledBy="settings-modal-title"
      closeLabel={t.dismiss}
      className="settings-dialog"
    >
      <span className="timeline-eyebrow">SEIDER</span>
      <h2 id="settings-modal-title">{t.settingsTitle}</h2>
      <p className="dialog-description">{t.settingsIntro}</p>
      <div className="preferences-form settings-preferences">
        <section
          className="settings-section-card"
          aria-labelledby="settings-personalInformation"
        >
          <h3 id="settings-personalInformation">{t.personalInformation}</h3>
          <label>
            {t.profileName}
            <input
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </label>
          <label>
            {t.profileEmail}
            <input value={user.email || ""} disabled />
          </label>
          <button
            type="button"
            className="timeline-primary-button"
            onClick={saveName}
            disabled={busy === "name"}
          >
            <i
              className={`pi ${busy === "name" ? "pi-spin pi-spinner" : "pi pi-check"}`}
            />{" "}
            {t.saveProfile}
          </button>
        </section>
        <section className="settings-section-card" aria-labelledby="settings-goal">
          <h3 id="settings-goal">{t.onboardingSection}</h3>
          <label>{t.onboardGoalTitle}
            <select value={goal} onChange={(event) => onGoalChange(event.target.value)}>
              {goals.map((value) => <option key={value} value={value}>{goalLabel(t, value)}</option>)}
            </select>
          </label>
          <p>{t.settingsGoalNote}</p>
          <button type="button" className="timeline-primary-button" disabled={busy === "goal"} onClick={async () => {
            setBusy("goal");
            try { await onSaveGoal(); } finally { setBusy(""); }
          }}><i className={`pi ${busy === "goal" ? "pi-spin pi-spinner" : "pi-check"}`} /> {t.saveOnboarding}</button>
        </section>
        <section
          className="settings-section-card category-settings"
          aria-labelledby="settings-categoriesSection"
        >
          <h3 id="settings-categoriesSection">{t.categoriesSection}</h3>
          <p className="settings-section-intro">{t.categoriesSettingsIntro}</p>
          <div className="settings-category-create">
            <input
              aria-label={t.entryNewCategory}
              placeholder={t.entryNewCategory}
              value={newCategory}
              onChange={(event) => setNewCategory(event.target.value)}
            />
            <input
              aria-label={t.entryFirstSubcategory}
              placeholder={t.entryFirstSubcategory}
              value={firstSubcategory}
              onChange={(event) => setFirstSubcategory(event.target.value)}
            />
            <button
              type="button"
              onClick={addCategory}
              disabled={busy === "create-category"}
            >
              <i className="pi pi-plus" /> {t.addCategory}
            </button>
          </div>
          {categoriesLoading && <LoadingSkeleton label={t.categoryLoading || t.sessionChecking || t.categoriesSection} rows={2} />}
          <div className="settings-category-list">
            {categories.map((category) => (
              <section className="settings-category-card" key={category.id}>
                <div className="settings-category-row">
                  <label>
                    {t.entryCategory}
                    <input
                      value={category.name}
                      onChange={(event) =>
                        changeCategory(category.id, {
                          name: event.target.value,
                        })
                      }
                      maxLength={80}
                    />
                  </label>
                  <button
                    type="button"
                    className="settings-danger-icon"
                    onClick={() =>
                      setConfirmTarget(
                        confirmTarget === `category-${category.id}`
                          ? ""
                          : `category-${category.id}`,
                      )
                    }
                  >
                    <i className="pi pi-trash" /> {t.delete}
                  </button>
                </div>
                {confirmTarget === `category-${category.id}` && (
                  <div className="settings-inline-confirm">
                    <span>{t.categoryDeleteConfirm}</span>
                    <button
                      type="button"
                      onClick={() =>
                        removeCategoryItem(category.id, "category")
                      }
                    >
                      {t.confirmDelete}
                    </button>
                    <button type="button" onClick={() => setConfirmTarget("")}>
                      {t.cancel}
                    </button>
                  </div>
                )}
                <div className="settings-subcategory-list">
                  {category.subcategories.map((subcategory) => (
                    <div
                      className="settings-subcategory-row"
                      key={subcategory.id}
                    >
                      <label>
                        {t.entrySubcategory}
                        <input
                          value={subcategory.name}
                          onChange={(event) =>
                            changeSubcategory(category.id, subcategory.id, {
                              name: event.target.value,
                            })
                          }
                          maxLength={80}
                        />
                      </label>
                      <button
                        type="button"
                        className="settings-danger-icon"
                        aria-label={`${t.delete}: ${subcategory.name}`}
                        disabled={category.subcategories.length <= 1}
                        title={
                          category.subcategories.length <= 1
                            ? t.categoryKeepOne
                            : t.delete
                        }
                        onClick={() =>
                          setConfirmTarget(
                            confirmTarget === `subcategory-${subcategory.id}`
                              ? ""
                              : `subcategory-${subcategory.id}`,
                          )
                        }
                      >
                        <i className="pi pi-trash" />
                      </button>
                      {confirmTarget === `subcategory-${subcategory.id}` && (
                        <div className="settings-inline-confirm">
                          <span>{t.subcategoryDeleteConfirm}</span>
                          <button
                            type="button"
                            onClick={() =>
                              removeCategoryItem(
                                category.id,
                                "subcategory",
                                subcategory.id,
                              )
                            }
                          >
                            {t.confirmDelete}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTarget("")}
                          >
                            {t.cancel}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  <div className="settings-add-subcategory">
                    <input
                      aria-label={t.entryNewSubcategory}
                      placeholder={t.entryNewSubcategory}
                      value={newSubs[category.id] || ""}
                      onChange={(event) =>
                        setNewSubs((old) => ({
                          ...old,
                          [category.id]: event.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      disabled={busy === `add-sub-${category.id}`}
                      onClick={() => addSubcategory(category.id)}
                    >
                      <i
                        className={`pi ${busy === `add-sub-${category.id}` ? "pi-spin pi-spinner" : "pi-plus"}`}
                      />{" "}
                      {t.entryAddSubcategory}
                    </button>
                  </div>
                </div>
              </section>
            ))}
          </div>
          <button type="button" className="timeline-primary-button" disabled={!namesChanged || busy === "save-categories"} onClick={saveCategoryChanges}>
            <i className={`pi ${busy === "save-categories" ? "pi-spin pi-spinner" : "pi-check"}`} /> {t.saveCategories}
          </button>
        </section>
        <section
          className="settings-section-card"
          aria-labelledby="settings-preferencesSection"
        >
          <h3 id="settings-preferencesSection">{t.preferencesSection}</h3>
          <div className="settings-language-field"><span>{t.language}</span>
            <LanguagePicker value={language} onChange={onLanguageChange} label={t.language} />
          </div>
          <label>
            {t.baseCurrency}
            <select
              value={currency}
              onChange={(event) => onCurrencyChange(event.target.value)}
            >
              {supportedCurrencies.map(({ code }) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <button
            className="timeline-primary-button"
            type="button"
            onClick={onSubmit}
            disabled={saving}
          >
            {t.saveSettings}
          </button>
        </section>
        <section
          className="settings-section-card danger-zone"
          aria-labelledby="settings-dangerZone"
        >
          <h3 id="settings-dangerZone">{t.dangerZone}</h3>
          <p className="settings-section-intro">{t.dangerZoneWarning}</p>
          <section className="danger-action">
            <div>
              <strong>{t.deleteEntriesTitle}</strong>
              <p>{t.deleteEntriesDescription}</p>
            </div>
            <button
              type="button"
              className="settings-danger-button"
              onClick={() =>
                setConfirmTarget(confirmTarget === "entries" ? "" : "entries")
              }
            >
              <i className="pi pi-trash" /> {t.deleteEntriesTitle}
            </button>
            {confirmTarget === "entries" && (
              <form
                className="danger-confirm-form"
                onSubmit={(event) => destructiveAction(event, "entries")}
              >
                <p>
                  {t.deleteEntriesConfirmation.replace(
                    "{phrase}",
                    "DELETE ENTRIES",
                  )}
                </p>
                <label>
                  {t.profilePassword}
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={entriesPassword}
                    onChange={(event) => setEntriesPassword(event.target.value)}
                    required
                  />
                </label>
                <label>
                  {t.confirmationPhrase}
                  <input
                    value={entriesPhrase}
                    onChange={(event) => setEntriesPhrase(event.target.value)}
                    required
                  />
                </label>
                <button type="submit" disabled={busy === "entries"}>
                  {busy === "entries" ? t.processing : t.confirmDelete}
                </button>
              </form>
            )}
          </section>
          <section className="danger-action">
            <div>
              <strong>{t.deleteAccountTitle}</strong>
              <p>{t.deleteAccountDescription}</p>
            </div>
            <button
              type="button"
              className="settings-danger-button"
              onClick={() =>
                setConfirmTarget(confirmTarget === "account" ? "" : "account")
              }
            >
              <i className="pi pi-exclamation-triangle" />{" "}
              {t.deleteAccountTitle}
            </button>
            {confirmTarget === "account" && (
              <form
                className="danger-confirm-form"
                onSubmit={(event) => destructiveAction(event, "account")}
              >
                <p>
                  {t.deleteAccountConfirmation.replace(
                    "{phrase}",
                    "DELETE MY ACCOUNT",
                  )}
                </p>
                <label>
                  {t.profilePassword}
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={accountPassword}
                    onChange={(event) => setAccountPassword(event.target.value)}
                    required
                  />
                </label>
                <label>
                  {t.confirmationPhrase}
                  <input
                    value={accountPhrase}
                    onChange={(event) => setAccountPhrase(event.target.value)}
                    required
                  />
                </label>
                <button type="submit" disabled={busy === "account"}>
                  {busy === "account" ? t.processing : t.confirmDelete}
                </button>
              </form>
            )}
          </section>
        </section>
      </div>
    </TimelineDialog>
  );
}

export default SettingsModal;
