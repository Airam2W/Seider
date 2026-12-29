import { useCallback, useEffect, useState } from "react";
import en from "./locales/en.json";
import es from "./locales/es.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import { apiRequest } from "./api";
import Home from "./pages/Home";
import Timeline from "./pages/Timeline";
import Onboarding from "./pages/Onboarding";

const languages = { en, es, ja, ko };

function App() {
  const isTimelineRoute = () =>
    window.location.pathname.endsWith("/timeline") ||
    window.location.hash === "#timeline";
  const [timelinePath, setTimelinePath] = useState(isTimelineRoute);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState(null);
  const [sessionError, setSessionError] = useState("");
  const rootLanguage =
    languages[localStorage.getItem("seider.language") || "en"] || en;

  const verifySession = useCallback(async () => {
    try {
      const response = await apiRequest("/api/auth/session/");
      if (response.ok) {
        const session = await response.json();
        if (!timelinePath) {
          window.location.hash = "timeline";
          setTimelinePath(true);
          return;
        }
        setUser(session.user);
        const remaining = session.expiresAt - Date.now();
        window.sessionExpiryTimer &&
          window.clearTimeout(window.sessionExpiryTimer);
        window.sessionExpiryTimer = window.setTimeout(
          () => {
            window.location.replace(`${import.meta.env.BASE_URL}?login=1`);
          },
          Math.max(0, remaining),
        );
      } else if (response.status === 401 && timelinePath) {
        window.location.replace(`${import.meta.env.BASE_URL}?login=1`);
        return;
      } else if (timelinePath) {
        setSessionError(rootLanguage.sessionVerifyError);
      }
    } catch {
      if (timelinePath) setSessionError(rootLanguage.sessionConnectionError);
    }
    setReady(true);
  }, [timelinePath, rootLanguage]);

  useEffect(() => {
    const checkTimer = window.setTimeout(verifySession, 0);
    return () => window.clearTimeout(checkTimer);
  }, [verifySession]);

  useEffect(() => {
    return () => window.clearTimeout(window.sessionExpiryTimer);
  }, []);

  useEffect(() => {
    const syncRoute = () => setTimelinePath(isTimelineRoute());
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("popstate", syncRoute);
    };
  }, []);

  if (!ready)
    return (
      <div className="session-screen" role="status">
        <span className="session-spinner" />
        <p>{rootLanguage.sessionChecking}</p>
      </div>
    );
  if (timelinePath && sessionError)
    return (
      <div className="session-screen">
        <span className="session-error-icon">!</span>
        <h1>{rootLanguage.sessionUnavailable}</h1>
        <p>{sessionError}</p>
        <button
          className="button button-primary"
          onClick={() => {
            setSessionError("");
            setReady(false);
            verifySession();
          }}
        >
          {rootLanguage.sessionRetry}
        </button>
        <button
          className="session-home-link"
          onClick={() => window.location.assign(import.meta.env.BASE_URL)}
        >
          {rootLanguage.sessionHome}
        </button>
      </div>
    );
  if (timelinePath && user && !user.onboardingCompleted)
    return (
      <Onboarding
        onComplete={(profile) =>
          setUser((previous) => ({ ...previous, ...profile }))
        }
      />
    );
  if (timelinePath && user)
    return (
      <Timeline
        user={user}
        onExpired={() =>
          window.location.replace(`${import.meta.env.BASE_URL}?login=1`)
        }
      />
    );
  return <Home />;
}

export default App;
