import { it, expect } from 'vitest';
import { createRuntime } from '../server/runtime';
it('redacts subscription tokens before storing request logs', async () => {
  const data = new Map<string, string>();
  const env = { STORAGE: { get: async (key: string) => data.get(key) || null, put: async (key: string, value: string) => { data.set(key, value); } } };
  const runtime = createRuntime();
  await runtime.recordLog(env, new Request('https://example.com/sub?token=private-value'), '127.0.0.1', 'Get_SUB', { TG: { 启用: false } });
  const logs = JSON.parse(data.get('log.json')!);
  expect(logs).toHaveLength(1);
  expect(logs[0].URL).not.toContain('private-value');
});

function logFixture(overrides: Record<string, string> = {}) {
  const data = new Map<string, string>();
  const env = { ...overrides, STORAGE: { get: async (key: string) => data.get(key) ?? null, put: async (key: string, value: string) => { data.set(key, value); } } };
  const runtime = createRuntime();
  const request = new Request('https://example.com/api/config', { headers: { 'User-Agent': 'test-browser' } });
  return { data, env, runtime, request, logs: () => JSON.parse(data.get('log.json') || '[]') };
}
it('deduplicates management visits but retains every successful mutation', async () => {
  const f = logFixture();
  for (const type of ['Admin_Login', 'Admin_Login', 'Save_Config', 'Save_Config', 'Save_Custom_IPs', 'Save_Custom_IPs', 'Init_Config', 'Init_Config']) {
    await f.runtime.recordLog(f.env, f.request, '192.0.2.1', type, {});
  }
  expect(f.logs().map((log: any) => log.TYPE)).toEqual(['Admin_Login', 'Save_Config', 'Save_Config', 'Save_Custom_IPs', 'Save_Custom_IPs', 'Init_Config', 'Init_Config']);
});
it('records a new visit after the deduplication window expires', async () => {
  const f = logFixture();
  await f.runtime.recordLog(f.env, f.request, '192.0.2.1', 'Admin_Login', {});
  const logs = f.logs(); logs[0].TIME = Date.now() - 31 * 60 * 1000;
  f.data.set('log.json', JSON.stringify(logs));
  await f.runtime.recordLog(f.env, f.request, '192.0.2.1', 'Admin_Login', {});
  expect(f.logs()).toHaveLength(2);
});
it('respects OFF_LOG and notification-only events', async () => {
  for (const off of ['true', '1']) {
    const f = logFixture({ OFF_LOG: off });
    await f.runtime.recordLog(f.env, f.request, '192.0.2.1', 'Save_Config', {});
    expect(f.data.has('log.json')).toBe(false);
  }
  const f = logFixture();
  await f.runtime.recordLog(f.env, f.request, '192.0.2.1', 'Get_Best_SUB', {}, false);
  expect(f.data.has('log.json')).toBe(false);
});
it('trims oversized UTF-8 logs to 256 KiB while retaining newest entries', async () => {
  const f = logFixture();
  const filler = '日'.repeat(40000);
  const existing = Array.from({ length: 40 }, (_, index) => ({ TYPE: 'Save_Config', IP: '192.0.2.1', UA: `${index}-${filler}`, TIME: index }));
  f.data.set('log.json', JSON.stringify(existing));
  await f.runtime.recordLog(f.env, f.request, '192.0.2.9', 'Init_Config', {});
  const raw = f.data.get('log.json')!;
  expect(new TextEncoder().encode(raw).byteLength).toBeLessThanOrEqual(256 * 1024);
  const saved = JSON.parse(raw);
  expect(saved.at(-1).TYPE).toBe('Init_Config');
  expect(saved.length).toBeLessThan(41);
});

it('bounds the stored user agent and keeps only the latest 200 entries', async () => {
  const f = logFixture();
  f.data.set('log.json', JSON.stringify(Array.from({ length: 200 }, (_, TIME) => ({ TIME }))));
  const request = new Request(f.request.url, { headers: { 'User-Agent': 'x'.repeat(2000) } });
  await f.runtime.recordLog(f.env, request, '192.0.2.1', 'Save_Config', {});
  const logs = f.logs();
  expect(logs).toHaveLength(200);
  expect(logs[0].TIME).toBe(1);
  expect(logs.at(-1).UA).toHaveLength(512);
});
