import { createPinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { useConfigStore } from '../src/stores/config';
import { useSessionStore } from '../src/stores/session';
import { api } from '../src/api/client';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function delayedFetch() {
  const replies: ((response: Response) => void)[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(resolve => replies.push(resolve)));
  return replies;
}

it('ignores late responses after clear and preserves the new pending request', async () => {
  const replies = delayedFetch();
  const store = useConfigStore(createPinia());
  const old = store.load();
  store.clear();
  const current = store.load();
  replies[0](Response.json({ old: true }));
  await expect(old).rejects.toMatchObject({ name: 'AbortError' });
  expect(store.data).toBeNull();
  const shared = store.load();
  expect(replies).toHaveLength(2);
  replies[1](Response.json({ current: true }));
  await Promise.all([current, shared]);
  expect(store.data).toEqual({ current: true });
});

it.each(['save', 'reset'])('%s supersedes reads and excludes concurrent writes', async operation => {
  const replies = delayedFetch();
  const store = useConfigStore(createPinia());
  const old = store.load();
  const write = operation === 'save' ? store.save({}) : store.reset();
  await expect(store.save({})).rejects.toThrow('正在保存');
  const read = store.load(true);
  const config = { current: true };
  replies[1](Response.json(operation === 'save' ? { config } : config));
  await write;
  expect(await read).toEqual(config);
  replies[0](Response.json({ old: true }));
  await expect(old).rejects.toMatchObject({ name: 'AbortError' });
  expect(store.data).toEqual(config);
});

it('distinguishes cancellation, timeout and network errors without retrying', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) =>
    new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error()))));
  const controller = new AbortController();
  const read = api('/api/config', undefined, controller.signal);
  controller.abort();
  await expect(read).rejects.toMatchObject({ name: 'AbortError' });
  const write = api('/api/config', {});
  vi.advanceTimersByTime(15000);
  await expect(write).rejects.toMatchObject({ name: 'TimeoutError' });
  fetchMock.mockRejectedValueOnce(new TypeError());
  await expect(api('/api/config')).rejects.toThrow('网络');
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it('does not restore an invalidated session from a late refresh', async () => {
  const replies = delayedFetch();
  const session = useSessionStore(createPinia());
  const current = session.refresh();
  session.invalidate();
  replies[0](Response.json({ authenticated: true, storage: true, configured: true }));
  await expect(current).rejects.toMatchObject({ name: 'AbortError' });
  expect(session.state.authenticated).toBe(false);
  expect(session.loaded).toBe(false);
});

it('sends the loaded version and refreshes on next load after a conflict', async () => {
  const store = useConfigStore(createPinia());
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ old: true }, { headers: { 'X-Config-Version': 'v1' } }))
    .mockResolvedValueOnce(Response.json({ error: '配置版本已变化' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ latest: true }));
  await store.load();
  await expect(store.save({})).rejects.toThrow('配置版本已变化');
  expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({ 'X-Config-Version': 'v1' });
  expect(store.data).toEqual({ old: true });
  expect(await store.load()).toEqual({ latest: true });
});
