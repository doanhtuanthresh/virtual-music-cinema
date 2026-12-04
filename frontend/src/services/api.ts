const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export function getApiBaseUrl(): string {
  return API_URL;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const resp = await fetch(`${API_URL}${path}`, {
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
