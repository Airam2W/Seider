import { useEffect, useRef, useState } from "react";
import "../App.css";
import "primeicons/primeicons.css";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import { apiRequest } from "../api";
import Icon from "../components/Icon";
import LanguagePicker from "../components/LanguagePicker";
import { ThemeToggle } from "../components/Theme";
import ScrollControls from "../components/ScrollControls";
import { useNotifications } from "../components/Notifications";

const languages = { en, es, ja, ko };
const toolCards = [
  ["spending", "pi-chart-pie"],
  ["compare", "pi-chart-line"],
  ["search", "pi-search"],
  ["future", "pi-sparkles"],
];

function Home() {
  const [language, setLanguage] = useState(
    () => languages[localStorage.getItem("seider.language")] ? localStorage.getItem("seider.language") : "en",
  );
  const languageRef = useRef(language);
  const [modal, setModal] = useState(() =>
    new URLSearchParams(window.location.search).get("login") === "1"
      ? "login"
      : null,
  );
  const notify = useNotifications();
  const setNotice = (message, type = "error") => { if (message) notify(message, type); };
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingSupport, setIsSendingSupport] = useState(false);
  const [supportError, setSupportError] = useState("");
  const dialogRef = useRef(null);
  const t = languages[language] || en;

  useEffect(() => {
    localStorage.setItem("seider.language", language);
    document.documentElement.lang = language;
    document.title = `${t.brand} — ${t.title}`;
  }, [language, t]);

  useEffect(() => {
    if (modal) dialogRef.current?.showModal();
    else if (dialogRef.current?.open) dialogRef.current.close();
  }, [modal]);

  const openAuth = (type) => {
    setNotice("");
    setFieldErrors({});
    setModal(type);
  };

  const changeLanguage = (nextLanguage) => {
    languageRef.current = nextLanguage;
    setLanguage(nextLanguage);
  };

  const submitAuth = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    payload.mode = modal;
    payload.email = payload.email.trim();
    if (payload.name) payload.name = payload.name.trim();
    const nextErrors = {};
    if (modal === "signup" && (!payload.name || payload.name.length < 2))
      nextErrors.name = t.validation.nameLength;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email))
      nextErrors.email = t.validation.email;
    if (!payload.password || payload.password.length < 8)
      nextErrors.password = t.validation.passwordLength;
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors);
      notify(Object.values(nextErrors)[0], "error");
      form.elements[nextErrors.name ? "name" : nextErrors.email ? "email" : "password"]?.focus();
      return;
    }
    setFieldErrors({});
    setNotice("");
    setIsSubmitting(true);
    try {
      const endpoint = modal === "signup" ? "/api/auth/register/" : "/api/auth/login/";
      const response = await apiRequest(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        const errorFields = Object.keys(result.errors || {});
        const feedback = languages[languageRef.current] || en;
        if (errorFields.includes("credentials")) {
          setFieldErrors({ email: feedback.authInvalidCredentials, password: feedback.authInvalidCredentials });
        } else if (response.status === 409 || errorFields.includes("email")) {
          setFieldErrors({ email: response.status === 409 ? feedback.authEmailUsed : feedback.validation.email });
        } else if (errorFields.includes("password")) {
          setFieldErrors({ password: feedback.authWeakPassword });
        } else if (errorFields.includes("name")) {
          setFieldErrors({ name: feedback.validation.nameLength });
        } else {
          setNotice(feedback.authUnknownError);
        }
        if (errorFields.includes("credentials")) notify(feedback.authInvalidCredentials, "error");
        else if (response.status === 409 || errorFields.includes("email")) notify(response.status === 409 ? feedback.authEmailUsed : feedback.validation.email, "error");
        else if (errorFields.includes("password")) notify(feedback.authWeakPassword, "error");
        else if (errorFields.includes("name")) notify(feedback.validation.nameLength, "error");
        return;
      }
      notify((languages[languageRef.current] || en).authSuccess, "success");
      window.location.hash = "timeline";
    } catch {
      setNotice((languages[languageRef.current] || en).backendUnavailable);
    } finally {
      setIsSubmitting(false);
    }
  };

  const copySupportEmail = async () => {
    const email = "airam2ww@gmail.com";
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(email);
      else {
        const field = document.createElement("textarea");
        field.value = email;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error();
      }
      notify(t.supportCopied, "success");
    } catch { notify(t.supportCopyError, "error"); }
  };

  const submitSupport = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    payload.language = language;
    payload.message = payload.message.trim();
    setSupportError("");
    if (payload.message.length < 20) {
      setSupportError(t.messageHint);
      notify(t.messageHint, "error");
      form.elements.message.focus();
      return;
    }
    if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email.trim())) {
      setSupportError(t.validation.email);
      notify(t.validation.email, "error");
      form.elements.email.focus();
      return;
    }
    payload.email = payload.email.trim();
    payload.name = payload.name.trim();
    setNotice("");
    setIsSendingSupport(true);
    try {
      const response = await fetch(
        `${import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"}/api/support/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        setNotice((languages[languageRef.current] || en).supportDeliveryError);
        return;
      }
      setNotice((languages[languageRef.current] || en).supportNotice, "success");
      form.reset();
    } catch {
      setNotice((languages[languageRef.current] || en).backendUnavailable);
    } finally {
      setIsSendingSupport(false);
    }
  };

  return (
    <div className="site-shell">
      <header className="topbar">
        <a href="#home" className="brand" aria-label="Seider home">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Seider logo" width="32" height="32" />
          Seider
        </a>
        <nav className="nav-links" aria-label={t.mainNav}>
          <a href="#why">{t.why}</a>
          <a href="#tools">{t.homeToolsNav}</a>
          <a href="#support">{t.support}</a>
        </nav>
        <div className="nav-actions">
          <LanguagePicker value={language} onChange={changeLanguage} label={t.language} />
          <ThemeToggle t={t} />
          <button
            className="button button-quiet nav-login"
            onClick={() => openAuth("login")}
          >
            {t.login}
          </button>
          <button
            className="button button-small"
            onClick={() => openAuth("signup")}
          >
            {t.getStarted}
          </button>
        </div>
      </header>

      <main id="home">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="status-dot" />
              {t.eyebrow}
            </div>
            <h1>
              {t.title}
              <br />
              <span>{t.titleAccent}</span>
            </h1>
            <p className="hero-description">{t.description}</p>
            <div className="hero-actions">
              <button
                className="button button-primary"
                onClick={() => openAuth("signup")}
              >
                {t.createAccount}
                <Icon name="arrow" size={18} />
              </button>
              <a className="text-link" href="#why">
                {t.discover}
                <i className="pi pi-arrow-down" aria-hidden="true" />
              </a>
            </div>
            <div className="hero-assurance">
              <Icon name="shield" size={17} />
              <span>{t.assurance}</span>
            </div>
          </div>
          <div className="hero-visual" aria-label={t.previewAlt}>
            <div className="visual-glow" />
            <div className="dashboard-card">
              <div className="dash-top">
                <div>
                  <span className="dash-overline">{t.previewLabel}</span>
                  <strong>{t.yourOverview}</strong>
                </div>
                <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Seider logo" width="32" height="32" />
              </div>
              <div className="balance-card">
                <span>{t.totalBalance}</span>
                <strong>
                  $12,840<span>.50</span>
                </strong>
                <div className="balance-change">
                  <span><i className="pi pi-arrow-up-right" aria-hidden="true" /> 8.2%</span> {t.thisMonth}
                </div>
                <div className="balance-chart">
                  <svg
                    viewBox="0 0 400 96"
                    preserveAspectRatio="none"
                    role="presentation"
                  >
                    <defs>
                      <linearGradient
                        id="chartFill"
                        x1="0"
                        x2="0"
                        y1="0"
                        y2="1"
                      >
                        <stop
                          offset="0"
                          stopColor="#a7d9ff"
                          stopOpacity=".36"
                        />
                        <stop offset="1" stopColor="#a7d9ff" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0 75 C28 70 30 56 58 64 S96 44 120 52 S156 61 180 43 S218 51 244 32 S278 50 305 29 S344 39 370 16 S390 21 400 8 V96 H0Z"
                      fill="url(#chartFill)"
                    />
                    <path
                      d="M0 75 C28 70 30 56 58 64 S96 44 120 52 S156 61 180 43 S218 51 244 32 S278 50 305 29 S344 39 370 16 S390 21 400 8"
                      fill="none"
                      stroke="#62b7f1"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
              <div className="dash-row">
                <div className="dash-row-head">
                  <strong>{t.recentActivity}</strong>
                  <span>{t.viewAll} <i className="pi pi-arrow-right" aria-hidden="true" /></span>
                </div>
                <div className="activity">
                  <span className="activity-icon food"><i className="pi pi-shopping-cart" aria-hidden="true" /></span>
                  <span>
                    <b>{t.groceries}</b>
                    <small>{t.today}</small>
                  </span>
                  <strong className="negative">−$64.20</strong>
                </div>
                <div className="activity">
                  <span className="activity-icon income"><i className="pi pi-arrow-down-left" aria-hidden="true" /></span>
                  <span>
                    <b>{t.salary}</b>
                    <small>{t.yesterday}</small>
                  </span>
                  <strong className="positive">+$2,400.00</strong>
                </div>
                <div className="activity">
                  <span className="activity-icon home-icon"><i className="pi pi-home" aria-hidden="true" /></span>
                  <span>
                    <b>{t.housing}</b>
                    <small>{t.dateExample}</small>
                  </span>
                  <strong className="negative">−$950.00</strong>
                </div>
              </div>
            </div>
            <div className="floating-note">
              <span className="note-icon">
                <Icon name="chart" size={17} />
              </span>
              <span>
                <b>{t.spendingInsight}</b>
                <small>{t.spendingInsightText}</small>
              </span>
              <span className="note-check"><i className="pi pi-check" aria-hidden="true" /></span>
            </div>
            <div className="visual-caption"><span /> {t.previewCaption}</div>
          </div>
        </section>

        <section className="trust-strip" aria-label={t.principles}>
          <span>{t.principles}</span>
          <div>
            <Icon name="shield" size={17} />
            {t.privateByDesign}
          </div>
          <div>
            <Icon name="layers" size={17} />
            {t.yourFinancesOrganized}
          </div>
          <div>
            <Icon name="chart" size={17} />
            {t.insightsThatMakeSense}
          </div>
        </section>

        <section className="features-section" id="why">
          <div className="section-heading">
            <span className="eyebrow">{t.whyEyebrow}</span>
            <h2>{t.whyTitle}</h2>
            <p>{t.whyDescription}</p>
          </div>
          <div className="feature-grid">
            <article className="feature-card">
              <span className="feature-icon blue">
                <Icon name="layers" />
              </span>
              <h3>{t.featureOrganize}</h3>
              <p>{t.featureOrganizeText}</p>
            </article>
            <article className="feature-card">
              <span className="feature-icon green">
                <Icon name="chart" />
              </span>
              <h3>{t.featureUnderstand}</h3>
              <p>{t.featureUnderstandText}</p>
            </article>
            <article className="feature-card">
              <span className="feature-icon lavender">
                <Icon name="shield" />
              </span>
              <h3>{t.featureInControl}</h3>
              <p>{t.featureInControlText}</p>
            </article>
          </div>
        </section>

        <section className="home-tools-section" id="tools">
          <div className="section-heading">
            <span className="eyebrow">{t.homeToolsEyebrow}</span>
            <h2>{t.homeToolsTitle}</h2>
            <p>{t.homeToolsDescription}</p>
          </div>
          <div className="home-tools-grid">
            {toolCards.map(([key, icon]) => <article className="home-tool-card" key={key}>
              <span className="home-tool-icon"><i className={`pi ${icon}`} aria-hidden="true" /></span>
              <h3>{t[`homeTool_${key}`]}</h3>
              <p>{t[`homeTool_${key}Text`]}</p>
            </article>)}
          </div>
          <p className="home-tools-note"><i className="pi pi-info-circle" aria-hidden="true" /> {t.homeForecastNote}</p>
        </section>

        <section className="home-start-section" id="how">
          <div className="home-start-heading">
            <span className="eyebrow">{t.homeStartEyebrow}</span>
            <h2>{t.homeStartTitle}</h2>
            <p>{t.homeStartDescription}</p>
          </div>
          <ol className="home-steps">
            {["setup", "record", "review"].map((key, index) => <li key={key}>
              <span className="home-step-number">{String(index + 1).padStart(2, "0")}</span>
              <div><h3>{t[`homeStep_${key}`]}</h3><p>{t[`homeStep_${key}Text`]}</p></div>
            </li>)}
          </ol>
          <button className="button button-primary" onClick={() => openAuth("signup")}>
            {t.createAccount} <Icon name="arrow" size={18} />
          </button>
        </section>

        <section className="support-section" id="support">
          <div className="support-copy">
            <span className="eyebrow">{t.supportEyebrow}</span>
            <h2>{t.supportTitle}</h2>
            <p>{t.supportDescription}</p>
            <div className="support-contact-row">
            <a className="support-email" href="mailto:airam2ww@gmail.com">
              <span className="email-icon">
                <Icon name="mail" />
              </span>
              <span>
                <small>{t.directSupport}</small>
                <b>airam2ww@gmail.com</b>
              </span>
              <Icon name="arrow" size={17} />
            </a>
            <button type="button" className="support-copy-btn" onClick={copySupportEmail} aria-label={t.copySupport} title={t.copySupport}><i className="pi pi-copy" aria-hidden="true" /> <span>{t.copySupport}</span></button>
            </div>
          </div>
          <form className="support-form" onSubmit={submitSupport} noValidate>
            <h3>{t.sendNote}</h3>
            <p>{t.sendNoteDescription}</p>
            <label>
              {t.nameOptional}
              <input
                name="name"
                maxLength="100"
                autoComplete="name"
                placeholder={t.namePlaceholder}
              />
            </label>
            <label>
              {t.emailOptional}
              <input
                name="email"
                type="email"
                maxLength="254"
                autoComplete="email"
                placeholder="you@example.com"
                onChange={() => supportError && setSupportError("")}
              />
            </label>
            <label>
              {t.messageLabel}
              <textarea
                name="message"
                required
                minLength="20"
                maxLength="3000"
                rows="4"
                placeholder={t.messagePlaceholder}
                onChange={() => supportError && setSupportError("")}
              />
              <span className={`field-hint ${supportError ? "support-error" : ""}`} role={supportError ? "alert" : undefined}>{supportError || t.messageHint}</span>
            </label>
            <button className="button button-primary" type="submit" disabled={isSendingSupport}>
              {isSendingSupport ? <><i className="pi pi-spin pi-spinner" aria-hidden="true" />{t.sendingMessage}</> : <>{t.sendMessage}<Icon name="arrow" size={17} /></>}
            </button>
          </form>
        </section>
      </main>

      <ScrollControls topLabel={t.timeline.scrollTop} bottomLabel={t.timeline.scrollBottom} className="home-scroll-controls" showAtTop={false} />
      <footer className="footer">
        <a href="#home" className="brand">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Seider logo" width="32" height="32" />
          Seider
        </a>
        <span>{t.footerTagline}</span>
        <a href="mailto:airam2ww@gmail.com">{t.contact}</a>
        <small>© {new Date().getFullYear()} Seider</small>
      </footer>

      <dialog
        className="auth-dialog"
        ref={dialogRef}
        onCancel={(event) => event.preventDefault()}
        onClose={() => setModal(null)}
      >
        <button
          className="dialog-close"
          aria-label={t.close}
          onClick={() => setModal(null)}
        >
          <Icon name="close" />
        </button>
        <div className="dialog-brand">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Seider logo" width="20" height="20" />
          Seider
        </div>
        <span className="eyebrow">
          {modal === "signup" ? t.createYourAccount : t.welcomeBack}
        </span>
        <h2>{modal === "signup" ? t.joinSeider : t.loginTitle}</h2>
        <p className="dialog-intro">
          {modal === "signup" ? t.signupDescription : t.loginDescription}
        </p>
        <form className="auth-form" onSubmit={submitAuth} noValidate>
          {modal === "signup" && (
            <Field
              label={t.name}
              name="name"
              type="text"
              autoComplete="name"
              minLength={2}
              maxLength={80}
              required
              messages={t.validation}
              externalError={fieldErrors.name}
              passwordMessages={t}
              onExternalErrorClear={(name) => setFieldErrors((previous) => ({ ...previous, [name]: "" }))}
            />
          )}
          <Field
            label={t.email}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            messages={t.validation}
            externalError={fieldErrors.email}
            passwordMessages={t}
            onExternalErrorClear={(name) => setFieldErrors((previous) => ({ ...previous, [name]: "" }))}
          />
          <Field
            label={t.password}
            name="password"
            type="password"
            autoComplete={
              modal === "signup" ? "new-password" : "current-password"
            }
            minLength={8}
            maxLength={128}
            required
            messages={t.validation}
            hint={modal === "signup" ? t.passwordHint : undefined}
            externalError={fieldErrors.password}
            passwordMessages={t}
            onExternalErrorClear={(name) => setFieldErrors((previous) => ({ ...previous, [name]: "" }))}
          />
          <button className="button button-primary auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? <><i className="pi pi-spin pi-spinner" aria-hidden="true" />{modal === "signup" ? t.creatingAccount : t.signingIn}</> : <>{modal === "signup" ? t.createAccount : t.login}<Icon name="arrow" size={18} /></>}
          </button>
        </form>
        <div className="auth-switch">
          {modal === "signup" ? t.haveAccount : t.needAccount}
          <button
            disabled={isSubmitting}
            onClick={() => openAuth(modal === "signup" ? "login" : "signup")}
          >
            {modal === "signup" ? t.login : t.signUp}
          </button>
        </div>
        <small className="auth-privacy">
          <Icon name="lock" size={14} />
          {t.authPrivacy}
        </small>
      </dialog>
    </div>
  );
}

function Field({
  label,
  name,
  type,
  autoComplete,
  required,
  minLength,
  maxLength,
  messages,
  hint,
  externalError,
  passwordMessages,
  onExternalErrorClear,
}) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const trimmed = value.trim();
  let validationError = "";
  if (touched && !trimmed) validationError = messages.required;
  else if (
    touched &&
    type === "email" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)
  )
    validationError = messages.email;
  else if (touched && minLength && value.length < minLength)
    validationError = name === "name" ? messages.nameLength : messages.passwordLength;
  const error = externalError || validationError;
  const valid = touched && !error && !!trimmed;
  return (
    <label
      className={`field ${focused ? "is-focused" : ""} ${error ? "has-error" : ""} ${valid ? "is-valid" : ""}`}
    >
      <span>
        {label}
        <i> *</i>
      </span>
      <span className={`field-input-wrap ${type === "password" ? "has-password-toggle" : ""}`}>
        <input
          name={name}
          type={type === "password" && passwordVisible ? "text" : type}
          value={value}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          aria-invalid={!!error}
          aria-describedby={`${name}-error`}
          onChange={(e) => {
            setValue(e.target.value);
            if (externalError) onExternalErrorClear?.(name);
          }}
          onBlur={() => {
            setTouched(true);
            setFocused(false);
          }}
          onFocus={() => setFocused(true)}
        />
        {type === "password" && <button className="password-toggle" type="button" aria-label={passwordVisible ? passwordMessages.hidePassword : passwordMessages.showPassword} title={passwordVisible ? passwordMessages.hidePassword : passwordMessages.showPassword} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((visible) => !visible)}><i className={`pi ${passwordVisible ? "pi-eye-slash" : "pi-eye"}`} aria-hidden="true"/></button>}
      </span>
      {hint && <small className="field-hint">{hint}</small>}
      <small className="field-error" id={`${name}-error`} aria-live="polite" role={error ? "alert" : undefined}>
        {error}
      </small>
    </label>
  );
}


export default Home;
