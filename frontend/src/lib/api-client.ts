import axios from "axios";

const configuredApiUrl = import.meta.env.VITE_API_BASE_URL?.trim();

function normalizeApiBaseUrl(value: string | undefined): string {
  if (!value) return "/api";
  const normalized = value.replace(/\/+$/, "");
  return normalized.endsWith("/api") ? normalized : `${normalized}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(configuredApiUrl);
export const AUTH_STORAGE_KEY = "krikbuzz-live-session";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 12_000,
});

apiClient.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const rawSession = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (rawSession) {
      try {
        const token = (JSON.parse(rawSession) as { token?: unknown }).token;
        if (typeof token === "string" && token.length > 0) {
          config.headers.set("Authorization", `Bearer ${token}`);
        }
      } catch {
        window.localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      typeof window !== "undefined"
    ) {
      const requestUrl = error.config?.url ?? "";
      if (!requestUrl.includes("/auth/login") && !requestUrl.includes("/auth/signup")) {
        window.localStorage.removeItem(AUTH_STORAGE_KEY);
        window.dispatchEvent(new Event("krikbuzz:auth-expired"));
      }
    }
    return Promise.reject(error);
  },
);

export function getSocketNamespaceUrl(): string {
  const apiUrl = new URL(API_BASE_URL, window.location.origin);
  const prefix = apiUrl.pathname.replace(/\/api\/?$/, "").replace(/\/$/, "");
  apiUrl.pathname = `${prefix}/ws` || "/ws";
  apiUrl.search = "";
  apiUrl.hash = "";
  return apiUrl.toString().replace(/\/$/, "");
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { message?: unknown } | undefined)
      ?.message;
    if (typeof message === "string" && message.trim()) return message;
    if (!error.response) return "Could not reach the match server. Try again.";
  }
  return fallback;
}
