import { frontendEnv } from '../config/env';

export function getApiBaseUrl(): string {
  return frontendEnv.apiUrl;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  if (frontendEnv.missingRequired.length > 0 || !frontendEnv.apiUrl) {
    throw new Error(
      `Frontend is misconfigured: missing ${frontendEnv.missingRequired.join(', ') || 'VITE_API_URL'}.`
    );
  }

  const { token, headers, ...rest } = options;
  const resp = await fetch(`${frontendEnv.apiUrl}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || `Request failed (${resp.status})`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = data.code;
    err.status = resp.status;
    throw err;
  }
  return data as T;
}
