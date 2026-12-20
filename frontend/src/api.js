const API_URL = (import.meta.env.VITE_BACKEND_URL || "http://localhost:8000").replace(/\/$/, "");

export async function apiRequest(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrfResponse = await fetch(`${API_URL}/api/auth/csrf/`, { credentials: "include" });
    const csrfData = csrfResponse.ok ? await csrfResponse.json() : {};
    const cookieToken = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1];
    const csrfToken = csrfData.csrfToken || (cookieToken && decodeURIComponent(cookieToken));
    if (csrfToken) headers.set("X-CSRFToken", csrfToken);
  }
  return fetch(`${API_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });
}

export { API_URL };
