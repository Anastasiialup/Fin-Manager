/*
 * Клієнт API для браузера. Один формат помилок для всього застосунку:
 * сервер повертає { error: { code, message, details } }, а тут це стає ApiError
 * з повідомленням, яке можна одразу показати користувачу.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Options = { method?: string; body?: unknown };

export async function api<T>(url: string, { method = 'GET', body }: Options = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined') {
      window.location.href = '/login';
    }
    const fieldErrors: Record<string, string> = {};
    for (const d of data?.error?.details ?? []) {
      if (d?.path && !fieldErrors[d.path]) fieldErrors[d.path] = d.message;
    }
    throw new ApiError(res.status, data?.error?.message ?? 'Не вдалося виконати запит', fieldErrors);
  }
  return data as T;
}

export const fetcher = <T>(url: string) => api<T>(url);

export async function uploadImage(file: File, kind: 'avatar' | 'goal' | 'attachment'): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`/api/uploads?kind=${kind}`, { method: 'POST', body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Не вдалося завантажити зображення');
  return data.url;
}
