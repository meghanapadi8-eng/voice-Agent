const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") ?? "";

export function apiUrl(path: string) {
  return `${apiBaseUrl}${path}`;
}

export function liveSocketUrl() {
  if (apiBaseUrl) {
    const backend = new URL(apiBaseUrl, window.location.href);
    backend.protocol = backend.protocol === "https:" ? "wss:" : "ws:";
    backend.pathname = "/live";
    return backend.toString();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/live`;
}
