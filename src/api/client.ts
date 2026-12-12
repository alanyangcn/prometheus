let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export async function api<T>(path: string, payload?: unknown, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 15_000);
  try {
    return await request<T>(path, payload, controller.signal);
  } catch (error) {
    if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
    if (controller.signal.aborted) throw new DOMException('请求超时，请刷新确认状态', 'TimeoutError');
    if (error instanceof TypeError) throw new Error('网络请求失败，请检查连接');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

async function request<T>(path: string, payload: unknown, signal: AbortSignal): Promise<T> {
  const rawPath = path;
  // Legacy management APIs use the runtime prefix, independently of page route names.
  if (path.startsWith('/admin/')) {
    const base = document.querySelector<HTMLMetaElement>('meta[name=management-base]')?.content;
    if (base) path = base.replace(/\/$/, '') + path;
  }
  const response = await fetch(path, {
    method: payload === undefined ? 'GET' : 'POST',
    signal,
    credentials: 'same-origin',
    headers: payload === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    signal.throwIfAborted();
    if (response.status === 401 && rawPath !== '/api/login') onUnauthorized?.();
    throw new Error(`请求失败 (${response.status})`);
  }
  signal.throwIfAborted();
  if (!response.ok) {
    if (response.status === 401 && rawPath !== '/api/login') onUnauthorized?.();
    const message = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : `请求失败 (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}
