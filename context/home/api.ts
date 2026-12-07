import { CONFIG } from "../../config";

export const apiHeaders = (): Record<string, string> => ({
  "Content-Type": "application/json",
  "x-api-key": CONFIG.BACKEND_API_KEY,
});

interface ApiInit extends Omit<RequestInit, "headers" | "signal"> {
  timeoutMs?: number;
}

// fetch wrapper: base URL + api key headers + optional timeout (covers time-to-response)
export async function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const { timeoutMs, ...rest } = init;
  const controller = new AbortController();
  const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    return await fetch(`${CONFIG.API_URL}/api/${path}`, {
      ...rest,
      headers: apiHeaders(),
      signal: controller.signal,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Throws an Error using the server's message when it sent one
export async function throwApiError(res: Response, fallback: string): Promise<never> {
  const txt = await res.text();
  let message = `${fallback}: ${res.status}`;
  try {
    const json = JSON.parse(txt);
    if (json.message) message = json.message;
    if (json.statusMessage) message = json.statusMessage;
  } catch (e) {}
  throw new Error(message);
}

// { statusMessage, deviceResponse: { [controllerId]: { status: "Success" | "Failed", ... } } }
export async function sendPortChange(payload: unknown): Promise<any> {
  const res = await apiFetch("portchange", { method: "POST", body: JSON.stringify(payload) });
  if (!res.ok) throw new Error(`Server returned status ${res.status}`);
  return res.json().catch(() => ({}));
}
