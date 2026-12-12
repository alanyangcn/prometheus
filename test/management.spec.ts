import { describe, it, expect, vi } from 'vitest';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import * as runtimeModule from '../server/runtime';
import worker from '../server/index';

function fixture() {
  const data = new Map<string, string>();
  const env = {
    GO_ON: 'test-only-password', BASE_PATH: 'test-entry', UUID: '90cd4a77-141a-43c9-991b-08263cfe9c10',
    STORAGE: { get: async (key: string) => data.get(key) ?? null, put: async (key: string, value: string) => { data.set(key, value); } },
  };
  async function request(path: string, body?: unknown, cookie?: string, origin?: string, version?: string) {
    const headers: Record<string, string> = { 'User-Agent': 'prometheus-test' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    if (version) headers['X-Config-Version'] = version;
    if (origin) headers.Origin = origin;
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request(`https://example.com${path}`, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env as any, ctx);
    await waitOnExecutionContext(ctx);
    return response;
  }
  return { env, data, request };
}
async function login(f: ReturnType<typeof fixture>) {
  const response = await f.request('/api/login', { password: f.env.GO_ON });
  expect(response.status).toBe(200);
  expect(response.headers.get('Set-Cookie')).toContain('HttpOnly');
  return response.headers.get('Set-Cookie')!.split(';')[0];
}

describe('Authenticated local management', () => {
  it('reports initialization and session status without secrets', async () => {
    const f = fixture();
    expect(await (await f.request('/api/session')).json()).toEqual({ configured: true, authenticated: false, storage: true });
  });
  it('rejects incorrect passwords and unauthenticated management', async () => {
    const f = fixture();
    expect((await f.request('/api/login', { password: 'wrong' })).status).toBe(401);
    expect((await f.request('/api/config')).status).toBe(401);
  });
  it('initializes old STORAGE schema and saves protocol settings', async () => {
    const f = fixture(); const cookie = await login(f);
    const config = await (await f.request('/api/config', undefined, cookie)).json() as Record<string, unknown>;
    expect(config.UUID).toBe(f.env.UUID);
    expect(config.协议类型).toBe('vless');
    expect((await f.request('/api/config', { ...config, 协议类型: 'trojan' }, cookie)).status).toBe(200);
    expect(JSON.parse(f.data.get('config.json')!).协议类型).toBe('trojan');
  });
  it('rejects corrupt config and cross-origin changes', async () => {
    const f = fixture(); const cookie = await login(f);
    expect((await f.request('/api/config', { 协议类型: 'invalid' }, cookie)).status).toBe(400);
    expect((await f.request('/api/config', { 协议类型: 'trojan' }, cookie, 'https://other.example')).status).toBe(403);
  });

  it('roundtrips address lists and supports legacy config URLs', async () => {
    const f = fixture(); const cookie = await login(f);
    expect((await f.request('/api/addresses', { text: 'example.com:443#test' }, cookie)).status).toBe(200);
    expect(await (await f.request('/api/addresses', undefined, cookie)).json()).toEqual({ text: 'example.com:443#test' });
    expect((await f.request('/test-entry/admin/config.json', undefined, cookie)).status).toBe(200);
  });
});

describe('Subscriptions and routing compatibility', () => {
  it('generates authenticated mixed subscriptions with original UUID and address data', async () => {
    const f = fixture(); const cookie = await login(f);
    const config = await (await f.request('/api/config', undefined, cookie)).json() as any;
    config.优选订阅生成.本地IP库.随机IP = false;
    await f.request('/api/config', config, cookie);
    await f.request('/api/addresses', { text: 'example.net:443#test' }, cookie);
    const response = await f.request(`/sub?token=${config.优选订阅生成.TOKEN}`);
    expect(response.status).toBe(200);
    const content = atob(await response.text());
    expect(content).toContain(`vless://${f.env.UUID}@example.net:443`);
    expect(content).toContain('host=example.com');
    expect((await f.request('/sub?token=wrong')).status).not.toBe(200);
  });
  it('redirects unauthenticated prefixed management deep links to login', async () => {
    const f = fixture();
    const env = { ...f.env, ASSETS: { fetch: async () => new Response('<html>local-app</html>', { headers: { 'Content-Type': 'text/html' } }) } };
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request('https://example.com/test-entry/illumination/settings'), env as any, ctx);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/test-entry/spark');
  });
  it('validates proxy checks before making network connections', async () => {
    const f = fixture(); const cookie = await login(f);
    expect((await f.request('/api/proxy-check', { type: 'invalid', address: 'example.com' }, cookie)).status).toBe(400);
    expect((await f.request('/api/proxy-check', { type: 'socks5', address: 'example.com:0' }, cookie)).status).toBe(400);
    expect((await f.request('/api/proxy-check', { type: 'socks5', address: 'example.com:1080' })).status).toBe(401);
  });
});

it('serves development JavaScript without forcing localhost HTTPS', async () => {
  const f = fixture();
  const env = { ...f.env, ASSETS: { fetch: async () => new Response('export const local = true;', { headers: { 'Content-Type': 'text/javascript' } }) } };
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request('http://127.0.0.1:5173/src/main.ts'), env as any, ctx);
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('text/javascript');
});



it('serves scripts at their original path before GO_ON has been configured', async () => {
  const paths: string[] = [];
  const env = { ASSETS: { fetch: async (request: Request) => {
    const path = new URL(request.url).pathname;
    paths.push(path);
    return new Response(path === '/setup' ? '<html>setup</html>' : 'export const app = true;', {
      headers: { 'Content-Type': path === '/setup' ? 'text/html' : 'text/javascript' },
    });
  } } };
  for (const path of ['/src/main.ts', '/@vite/client', '/assets/index.js']) {
    const response = await worker.fetch(new Request(`http://127.0.0.1:5173${path}`), env as any, createExecutionContext());
    expect(response.headers.get('Content-Type')).toBe('text/javascript');
  }
  expect(paths).toEqual(['/src/main.ts', '/@vite/client', '/assets/index.js']);
});

it('protects all tool APIs and rejects cross-origin tool writes', async () => {
  const f = fixture();
  expect((await f.request('/api/tools/converter-check', { baseURL: 'https://example.com' })).status).toBe(401);
  const cookie = await login(f);
  expect((await f.request('/api/tools/converter-check', { baseURL: 'https://example.com' }, cookie, 'https://other.example')).status).toBe(403);
  expect((await f.request('/api/tools/missing', {}, cookie)).status).toBe(404);
});

it('saves optional ECH SNI and an explicitly selected upstream proxy without changing identity', async () => {
  const f = fixture(); const cookie = await login(f);
  const saved = await f.request('/api/config', { ECHConfig: { SNI: null }, gRPCUserAgent: 'custom-client', 反代: { SOCKS5: { 启用: 'https', 账号: 'user:pass@proxy.example:443', 全局: true } } }, cookie);
  expect(saved.status).toBe(200);
  const data = JSON.parse(f.data.get('config.json')!);
  expect(data.ECHConfig.SNI).toBeNull(); expect(data.gRPCUserAgent).toBe('custom-client');
  expect(data.反代.SOCKS5.启用).toBe('https'); expect(data.UUID).toBe(f.env.UUID);
});

it('audits configuration visits, successful saves and resets without recording rejected changes', async () => {
  const f = fixture(); const cookie = await login(f);
  await f.request('/api/config', undefined, cookie);
  await f.request('/api/config', undefined, cookie);
  expect((await f.request('/api/config', { 优选订阅生成: { SUBNAME: 'first' } }, cookie)).status).toBe(200);
  expect((await f.request('/api/config', { 优选订阅生成: { SUBNAME: 'second' } }, cookie)).status).toBe(200);
  expect((await f.request('/api/config', { 协议类型: 'invalid' }, cookie)).status).toBe(400);
  await f.request('/api/addresses', { text: 'example.net:443' }, cookie);
  await f.request('/api/config/reset', {}, cookie);
  const logs = JSON.parse(f.data.get('log.json')!);
  expect(logs.map((log: any) => log.TYPE)).toEqual(['Admin_Login', 'Save_Config', 'Save_Config', 'Save_Custom_IPs', 'Init_Config']);
  expect(JSON.stringify(logs)).not.toContain(f.env.GO_ON);
  expect(JSON.stringify(logs)).not.toContain(cookie);
});

it('serves the network deep link only after login and keeps the public homepage separate', async () => {
  const f = fixture(); const cookie = await login(f);
  const env = { ...f.env, ASSETS: { fetch: async (request: Request) => new Response(`<html><head></head><body>${new URL(request.url).pathname}</body></html>`, { headers: { 'Content-Type': 'text/html' } }) } };
  async function page(path: string, session?: string) {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request(`https://example.com${path}`, { headers: session ? { Cookie: session, 'User-Agent': 'prometheus-test' } : {} }), env as any, ctx);
    await waitOnExecutionContext(ctx); return response;
  }
  const anonymous = await page('/test-entry/illumination/network');
  expect(anonymous.status).toBe(302); expect(anonymous.headers.get('Location')).toBe('/test-entry/spark');
  const authorized = await page('/test-entry/illumination/network', cookie);
  expect(authorized.status).toBe(200);
  expect(authorized.headers.get('X-Frame-Options')).toBe('DENY');
  expect(authorized.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(authorized.headers.get('X-Content-Type-Options')).toBe('nosniff');
  const html = await authorized.text(); expect(html).toContain('/admin.html'); expect(html).toContain('content="/test-entry/"');
  const home = await page('/'); expect(home.status).toBe(200);
  expect(home.headers.get('X-Frame-Options')).toBe('DENY');
  expect(home.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(await home.text()).toContain('/index.html');
  expect((await page('/wrong/illumination/network')).status).toBe(404);
});

it('skips tunnel runtime initialization on health, homepage, assets and anonymous login routes', async () => {
  const spy = vi.spyOn(runtimeModule, 'createRuntime');
  try {
    const f = fixture();
    const env = { ...f.env, ASSETS: { fetch: async (req: Request) => new Response(`<html><head></head><body>${new URL(req.url).pathname}</body></html>`, { headers: { 'Content-Type': 'text/html' } }) } };
    for (const path of ['/api/health', '/', '/favicon.svg', '/test-entry/spark', '/unknown-probe']) {
      const ctx = createExecutionContext();
      const response = await worker.fetch(new Request(`https://example.com${path}`), env as any, ctx);
      await waitOnExecutionContext(ctx);
      expect([200, 404]).toContain(response.status);
    }
    expect(spy).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});

it('accepts valid auth cookie alongside stale duplicate cookies and recovers from corrupt KV records', async () => {
  const f = fixture();
  const validCookie = await login(f);
  const combinedCookie = `auth=stale-path-token; ${validCookie}`;
  f.data.set('config.json', JSON.stringify({ 协议类型: 'trojan' }));
  const configRes = await f.request('/api/config', undefined, combinedCookie);
  expect(configRes.status).toBe(200);
  const config = await configRes.json() as any;
  expect(config.协议类型).toBe('trojan');
  expect(config.反代.PROXYIP).toBe('auto');
  expect((await f.request('/api/config', { 反代: { SOCKS5: { 启用: 'gopher' } } }, combinedCookie)).status).toBe(400);
  f.data.set('log.json', '{corrupt-json');
  const logsRes = await f.request('/api/logs', undefined, combinedCookie);
  expect(logsRes.status).toBe(200);
  expect(await logsRes.json()).toEqual([]);
});

it('encodes UTF-8 external subscription links safely, falls back when HOSTS is empty, and validates HOSTS/SUBUpdateTime', async () => {
  const f = fixture();
  const cookie = await login(f);
  const config = await (await f.request('/api/config', undefined, cookie)).json() as any;
  expect((await f.request('/api/config', { HOSTS: [] }, cookie)).status).toBe(400);
  expect((await f.request('/api/config', { HOSTS: ['bad host.example'] }, cookie)).status).toBe(400);
  expect((await f.request('/api/config', { 优选订阅生成: { SUBUpdateTime: 0 } }, cookie)).status).toBe(400);

  // Simulate legacy KV record with empty HOSTS and raw UTF-8 + unescaped % in ADD.txt
  f.data.set('config.json', JSON.stringify({ ...config, HOSTS: [], 优选订阅生成: { ...config.优选订阅生成, 本地IP库: { ...config.优选订阅生成.本地IP库, 随机IP: false } } }));
  f.data.set('ADD.txt', [
    'vmess://eyJhZGQiOiIyMDMuMC4xMTMuMSIsInBzIjoi6aaZ5riv节点\"}#香港 50%',
    'example.net:443#优选节点',
  ].join('\n'));
  const subRes = await f.request(`/sub?token=${config.优选订阅生成.TOKEN}&b64`);
  expect(subRes.status).toBe(200);
  const rawB64 = await subRes.text();
  const decoded = new TextDecoder().decode(Uint8Array.from(atob(rawB64), c => c.charCodeAt(0)));
  expect(decoded).toContain('节点');
  expect(decoded).toContain('host=example.com');
  expect(decoded).not.toContain('undefined');
});

it('accepts signed session cookies on proxied admin routes and enforces SSRF, CSRF and POST rules', async () => {
  const f = fixture();
  const cookie = await login(f);

  // POST /api/config returns saved config object directly
  const savedRes = await f.request('/api/config', { 优选订阅生成: { SUBNAME: 'saved-inline' } }, cookie);
  expect(savedRes.status).toBe(200);
  const savedBody = await savedRes.json() as any;
  expect(savedBody.success).toBe(true);
  expect(savedBody.config?.优选订阅生成?.SUBNAME).toBe('saved-inline');

  // SSRF validation on config URLs
  expect((await f.request('/api/config', { 订阅转换配置: { SUBAPI: 'http://127.0.0.1:8080' } }, cookie)).status).toBe(400);
  expect((await f.request('/api/config', { 订阅转换配置: { SUBCONFIG: 'http://169.254.169.254/latest' } }, cookie)).status).toBe(400);
  expect((await f.request('/api/config', { 优选订阅生成: { SUB: 'http://localhost:3000' } }, cookie)).status).toBe(400);

  // GET state mutation rejected
  expect((await f.request('/logout', undefined, cookie)).status).toBe(405);
  expect((await f.request('/test-entry/admin/init', undefined, cookie)).status).toBe(405);

  // Sec-Fetch-Site cross-site write without Origin header rejected
  const crossSiteCtx = createExecutionContext();
  const crossSiteRes = await worker.fetch(new Request('https://example.com/api/config', {
    method: 'POST',
    headers: { Cookie: cookie, 'User-Agent': 'prometheus-test', 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ 优选订阅生成: { SUBNAME: 'csrf' } }),
  }), f.env as any, crossSiteCtx);
  await waitOnExecutionContext(crossSiteCtx);
  expect(crossSiteRes.status).toBe(403);

  // Signed session cookie works on /test-entry/admin/getADDAPI (rejecting non-public URL with 400, not 302 login redirect)
  const addApiRes = await f.request('/test-entry/admin/getADDAPI?url=http://127.0.0.1/list.txt', undefined, cookie);
  expect(addApiRes.status).toBe(400);

  // Unauthenticated /locations is rejected with 401
  expect((await f.request('/locations')).status).toBe(401);
});

describe('Configuration storage failures', () => {
  it.each(['', '{', 'null', '[]'])('preserves malformed config %j until explicit reset', async raw => {
    const f = fixture(), cookie = await login(f);
    f.data.set('config.json', raw);
    for (const payload of [undefined, { 协议类型: 'trojan' }]) {
      expect((await f.request('/api/config', payload, cookie)).status).toBe(503);
      expect(f.data.get('config.json')).toBe(raw);
    }
    expect((await f.request('/api/config/reset', {}, cookie)).status).toBe(200);
    expect(JSON.parse(f.data.get('config.json')!).协议类型).toBe('vless');
  });

  it('does not write defaults on read failure or rejected first save', async () => {
    const f = fixture(), cookie = await login(f);
    expect((await f.request('/api/config', { unknown: 1 }, cookie)).status).toBe(400);
    f.env.STORAGE.get = async () => { throw new Error('internal'); };
    expect((await f.request('/api/config', {}, cookie)).status).toBe(503);
    expect(f.data.has('config.json')).toBe(false);
  });

  it('reports failed initialization, save and reset without logging success', async () => {
    const f = fixture(), cookie = await login(f);
    const put = f.env.STORAGE.put;
    f.env.STORAGE.put = async (key, value) => {
      if (key === 'config.json') throw new Error('internal');
      await put(key, value);
    };
    expect((await f.request('/api/config', undefined, cookie)).status).toBe(503);
    f.data.set('config.json', JSON.stringify({ 协议类型: 'vless' }));
    for (const path of ['/api/config', '/api/config/reset']) {
      const response = await f.request(path, { 协议类型: 'trojan' }, cookie);
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain('internal');
    }
    expect(f.data.get('log.json')).not.toMatch(/Save_Config|Init_Config/);
  });
});

describe('Management KV budget', () => {
  it('uses a single read and no writes for unchanged or stale saves', async () => {
    const f = fixture(), cookie = await login(f);
    const initial = await f.request('/api/config', undefined, cookie);
    const version = initial.headers.get('X-Config-Version')!;
    expect(version).toBeTruthy();
    const save = (name: string, v: string) => f.request('/api/config', { 优选订阅生成: { SUBNAME: name } }, cookie, undefined, v);
    const first = await save('first', version);
    expect(first.status).toBe(200);
    const next = first.headers.get('X-Config-Version')!;
    expect(next).not.toBe(version);
    const get = vi.spyOn(f.env.STORAGE, 'get');
    const put = vi.spyOn(f.env.STORAGE, 'put');
    const repeat = await save('first', next);
    expect(repeat.status).toBe(200);
    expect(repeat.headers.get('X-Config-Version')).toBe(next);
    expect((await save('stale', version)).status).toBe(409);
    expect(get.mock.calls).toEqual([['config.json'], ['config.json']]);
    expect(put).not.toHaveBeenCalled();
    expect(JSON.parse(f.data.get('config.json')!).优选订阅生成.SUBNAME).toBe('first');
  });

  it('rejects oversized UTF-8 input before any KV access', async () => {
    const f = fixture(), cookie = await login(f);
    const get = vi.spyOn(f.env.STORAGE, 'get');
    const put = vi.spyOn(f.env.STORAGE, 'put');
    for (const path of ['/api/config', '/api/addresses']) {
      expect((await f.request(path, { text: '日'.repeat(350000) }, cookie)).status).toBe(413);
    }
    expect(get).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('distinguishes unavailable storage from empty and damaged logs without exposing errors', async () => {
    const f = fixture(), cookie = await login(f);
    const logs = () => f.request('/api/logs?strict=1', undefined, cookie);
    f.data.delete('log.json');
    expect(await (await logs()).json()).toEqual([]);
    f.data.set('log.json', 'broken');
    expect((await logs()).status).toBe(500);
    f.env.STORAGE.get = f.env.STORAGE.put = async () => { throw new Error('internal'); };
    for (const response of [await logs(), await f.request('/api/addresses', undefined, cookie),
      await f.request('/api/addresses', { text: 'test' }, cookie)]) {
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain('internal');
    }
  });
});

it('limits streaming request bytes across chunks and decodes split UTF-8', async () => {
  const { limitedText } = await import('../server/api/request-body');
  const bytes = new TextEncoder().encode('日');
  const stream = (extra: number) => new Request('https://example.com/', {
    method: 'POST',
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024 - bytes.length + extra));
        controller.enqueue(bytes.slice(0, 1));
        controller.enqueue(bytes.slice(1));
        controller.close();
      },
    }),
  });
  expect((await limitedText(stream(0))).endsWith('日')).toBe(true);
  await expect(limitedText(stream(1))).rejects.toThrow('1 MiB');
});

describe('Management version checks and derived fields', () => {
  it('returns the same derived link and path as a fresh read without a second config read', async () => {
    const f = fixture(), cookie = await login(f);
    const first = await f.request('/api/config', undefined, cookie);
    const get = vi.spyOn(f.env.STORAGE, 'get');
    const response = await f.request('/api/config', { PATH: '/changed', 协议类型: 'trojan', 优选订阅生成: { SUBNAME: 'new' } },
      cookie, undefined, first.headers.get('X-Config-Version')!);
    expect(response.status).toBe(200);
    expect(get.mock.calls.filter(([key]) => key === 'config.json')).toHaveLength(1);
    const { config } = await response.json() as { config: { LINK: string; 完整节点路径: string } };
    expect(config.LINK).toMatch(/^trojan:.*#new$/);
    expect(config.完整节点路径).toBe('/changed');
    const fresh = await f.request('/api/config', undefined, cookie);
    expect(await fresh.json()).toMatchObject({ LINK: config.LINK, 完整节点路径: config.完整节点路径 });
    expect(fresh.headers.get('X-Config-Version')).toBe(response.headers.get('X-Config-Version'));
  });

  it('checks reset versions before changing storage even with absent or damaged config', async () => {
    const f = fixture(), cookie = await login(f);
    const version = async () => (await (await f.request('/api/config?versionOnly=1', undefined, cookie)).json() as {version:string}).version;
    const put = vi.spyOn(f.env.STORAGE, 'put');
    const empty = await version();
    f.data.set('config.json', '{broken');
    const damaged = await version();
    expect((await f.request('/api/config/reset', {}, cookie, undefined, empty)).status).toBe(409);
    expect(put).not.toHaveBeenCalled();
    expect(f.data.get('config.json')).toBe('{broken');
    const reset = await f.request('/api/config/reset', {}, cookie, undefined, damaged);
    expect(reset.status).toBe(200);
    expect(reset.headers.get('X-Config-Version')).toBe(await version());
    put.mockClear();
    expect((await f.request('/api/config/reset', {}, cookie, undefined, damaged)).status).toBe(409);
    expect(put).not.toHaveBeenCalled();
  });

  it('rejects stale address lists and skips identical writes and their logs', async () => {
    const f = fixture(), cookie = await login(f);
    const initial = await f.request('/api/addresses', undefined, cookie);
    const before = initial.headers.get('X-Config-Version')!;
    const save = (text: string, version: string) => f.request('/api/addresses', { text }, cookie, undefined, version);
    const saved = await save('one.example', before);
    const after = saved.headers.get('X-Config-Version')!;
    expect(after).toBeTruthy();
    expect(after).not.toBe(before);
    const put = vi.spyOn(f.env.STORAGE, 'put');
    expect((await save('two.example', before)).status).toBe(409);
    expect((await save('one.example', after)).status).toBe(200);
    expect(put).not.toHaveBeenCalled();
    expect(f.data.get('ADD.txt')).toBe('one.example');
  });
});

it('restores a portable backup through the versioned API without replacing instance identity', async () => {
  const { portableConfig, previewBackup } = await import('../src/features/configuration/backup');
  const f = fixture(), cookie = await login(f);
  const load = async () => {
    const response = await f.request('/api/config', undefined, cookie);
    return { version: response.headers.get('X-Config-Version')!, config: await response.json() as import('../shared/config').Configuration };
  };
  const initial = await load();
  const backup = portableConfig(initial.config);
  expect((await f.request('/api/config', { PATH: '/changed' }, cookie, undefined, initial.version)).status).toBe(200);
  const current = await load();
  const preview = previewBackup(backup, current.config);
  expect(preview.changes).toEqual(['节点设置']);
  const restore = await f.request('/api/config', preview.patch, cookie, undefined, current.version);
  expect(restore.status).toBe(200);
  const restored = await load();
  expect(restored.config.PATH).toBe(initial.config.PATH);
  expect(restored.config.UUID).toBe(f.env.UUID);
  expect(restored.config.优选订阅生成).toEqual(initial.config.优选订阅生成);
});
