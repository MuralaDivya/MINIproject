// Centralized in-memory Bearer token and fetch wrapper.
// Auth tokens are kept strictly in JavaScript memory (never localStorage or sessionStorage).

let inMemoryAuthToken: string | null = null;
let unauthorizedListener: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setUnauthorizedListener(listener: (() => void) | null): void {
  unauthorizedListener = listener;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const response = await fetch(input, {
    ...init,
    headers
  });

  if (response.status === 401 && inMemoryAuthToken && unauthorizedListener) {
    unauthorizedListener();
  }

  return response;
}
