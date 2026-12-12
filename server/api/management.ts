import { BodyTooLarge, limitedText } from './request-body';
import { tools } from './tools';
import { isPublicHttpUrl } from '../../shared/tools';
import type { WorkerEnv } from '../env';
import type { TunnelRuntime } from '../types';
import type { Configuration, JsonValue } from '../../shared/config';
import { administrator, authenticated, authToken, cookie, equals, identity, type RuntimeSource } from '../auth/session';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function json(value: unknown, status = 200, headers?: HeadersInit): Response {
  const response = Response.json(value, { status, headers });
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}
function object(value: unknown): value is Configuration {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
const aliases: Record<string, string> = {
  '/admin/config.json': '/api/config', '/admin/ADD.txt': '/api/addresses',
  '/admin/log.json': '/api/logs', '/admin/init': '/api/config/reset',
};
function validateShape(value: JsonValue, model: JsonValue, location = 'config'): void {
  if (value === null && ['config.ECHConfig.SNI', 'config.TLS分片', 'config.优选订阅生成.SUB', 'config.反代.SOCKS5.启用'].includes(location)) return;
  if (Array.isArray(model)) {
    if (!Array.isArray(value) || value.some(x => typeof x !== 'string')) throw new Error(`${location} 必须是字符串数组`);
  } else if (object(model)) {
    if (!object(value)) throw new Error(`${location} 必须是对象`);
    for (const [key, item] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key) || !(key in model)) throw new Error(`${location}.${key} 不受支持`);
      validateShape(item, model[key], `${location}.${key}`);
    }
  } else if (model !== null && typeof value !== typeof model) throw new Error(`${location} 类型不正确`);
  else if (model === null && value !== null && !['string', 'boolean'].includes(typeof value)) throw new Error(`${location} 类型不正确`);
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${location} 数值不正确`);
}
function merge(base: Configuration, update: Configuration): Configuration {
  // Keep the original reference for unchanged branches, including string arrays.
  let result = base;
  for (const [key, value] of Object.entries(update)) {
    const previous = base[key];
    const next = object(value) && object(previous) ? merge(previous, value) : value;
    if (next === previous) continue;
    if (Array.isArray(next) && Array.isArray(previous) && next.length === previous.length &&
        next.every((item, index) => item === previous[index])) continue;
    if (result === base) result = { ...base };
    result[key] = next;
  }
  return result;
}
function validateConfig(update: Configuration, baseline: Configuration): void {
  validateShape(update, baseline);
  const preferred = object(update.优选订阅生成) ? update.优选订阅生成 : {};
  const pool = object(preferred.本地IP库) ? preferred.本地IP库 : {};
  if (pool.随机数量 !== undefined && (!Number.isInteger(pool.随机数量) || Number(pool.随机数量) < 1 || Number(pool.随机数量) > 1024)) throw new Error('随机数量必须为 1–1024');
  if (pool.指定端口 !== undefined && (pool.指定端口 !== -1 && (!Number.isInteger(pool.指定端口) || Number(pool.指定端口) < 1 || Number(pool.指定端口) > 65535))) throw new Error('端口必须为 -1 或 1–65535');
  if (preferred.SUBUpdateTime !== undefined && (!Number.isInteger(preferred.SUBUpdateTime) || Number(preferred.SUBUpdateTime) < 1 || Number(preferred.SUBUpdateTime) > 720)) throw new Error('订阅更新间隔必须为 1–720 小时');
  if (Array.isArray(update.HOSTS) && (update.HOSTS.length === 0 || update.HOSTS.some(h => typeof h !== 'string' || !h.trim() || /[\s/?#\\]/.test(h)))) throw new Error('HOSTS 至少包含一个有效域名');
  if (update.协议类型 !== undefined && !['vless', 'trojan', 'ss'].includes(String(update.协议类型))) throw new Error('不支持的协议');
  if (update.传输协议 !== undefined && !['ws', 'grpc', 'xhttp'].includes(String(update.传输协议))) throw new Error('不支持的传输协议');
  if (update.SS && object(update.SS) && update.SS.加密方式 !== undefined && !['aes-128-gcm', 'aes-256-gcm'].includes(String(update.SS.加密方式))) throw new Error('不支持的 Shadowsocks 加密算法');
  const reverse = object(update.反代) ? update.反代 : {};
  const socks5 = object(reverse.SOCKS5) ? reverse.SOCKS5 : {};
  if (socks5.启用 !== undefined && socks5.启用 !== null && socks5.启用 !== false && !['socks5', 'http', 'https', 'turn', 'sstp'].includes(String(socks5.启用).toLowerCase())) {
    throw new Error('不支持的上游代理协议');
  }
  if (typeof preferred.SUB === 'string' && preferred.SUB.trim()) {
    const rawSub = preferred.SUB.trim().replace(/^sub:\/\//i, 'https://').split('#')[0].split('?')[0];
    const subUrl = /^https?:\/\//i.test(rawSub) ? rawSub : `https://${rawSub}`;
    if (!isPublicHttpUrl(subUrl)) throw new Error('优选订阅生成器地址无效');
  }
  const conversion = object(update.订阅转换配置) ? update.订阅转换配置 : {};
  if (typeof conversion.SUBAPI === 'string' && conversion.SUBAPI.trim() && !isPublicHttpUrl(conversion.SUBAPI.trim())) {
    throw new Error('订阅转换后端地址必须为公共 HTTP/HTTPS 地址');
  }
  if (typeof conversion.SUBCONFIG === 'string' && conversion.SUBCONFIG.trim() && !isPublicHttpUrl(conversion.SUBCONFIG.trim())) {
    throw new Error('订阅转换配置地址必须为公共 HTTP/HTTPS 地址');
  }
}

async function runProxyCheck(runtime: TunnelRuntime, request: Request, protocol: string, address: string): Promise<Response> {
  const startTime = Date.now();
  let result: Record<string, unknown>;
  try {
    const parsed = await runtime.parseProxyAddress(address, runtime.proxyDefaultPort(protocol));
    const { username, hostname, port } = parsed;
    const masked = username ? `${username}:***@${hostname}:${port}` : `${hostname}:${port}`;
    try {
      const checkHost = 'cloudflare.com';
      const checkPort = 443;
      const tcpConnector = runtime.创建请求TCP连接器(request);
      let tcpSocket: { close?: () => Promise<void> | void } | null = null;
      let tlsSocket: { handshake: () => Promise<void>; write: (d: Uint8Array) => Promise<void>; read: () => Promise<Uint8Array | null>; close: () => void } | null = null;
      try {
        tcpSocket = protocol === 'socks5'
          ? await runtime.socks5Connect(checkHost, checkPort, new Uint8Array(0), tcpConnector, parsed)
          : protocol === 'turn'
            ? await runtime.turnConnect(parsed, checkHost, checkPort, tcpConnector)
            : protocol === 'sstp'
              ? await runtime.sstpConnect(parsed, checkHost, checkPort, tcpConnector)
              : (protocol === 'https' && runtime.isIPHostname(hostname)
                ? await runtime.httpsConnect(checkHost, checkPort, new Uint8Array(0), tcpConnector, parsed)
                : await runtime.httpConnect(checkHost, checkPort, new Uint8Array(0), protocol === 'https', tcpConnector, parsed));
        if (!tcpSocket) throw new Error('无法连接到代理服务器');
        tlsSocket = new runtime.TlsClient(tcpSocket, { serverName: checkHost, insecure: true });
        await tlsSocket!.handshake();
        await tlsSocket!.write(textEncoder.encode(`GET /cdn-cgi/trace HTTP/1.1\r\nHost: ${checkHost}\r\nUser-Agent: Mozilla/5.0\r\nConnection: close\r\n\r\n`));
        let responseBuffer = new Uint8Array(0);
        let headerEndIndex = -1;
        let contentLength: number | null = null;
        let chunked = false;
        const maxResponseBytes = 64 * 1024;
        while (responseBuffer.length < maxResponseBytes) {
          const value = await tlsSocket!.read();
          if (!value) break;
          if (value.byteLength === 0) continue;
          responseBuffer = runtime.拼接字节数据(responseBuffer, value);
          if (headerEndIndex === -1) {
            const crlfcrlf = responseBuffer.findIndex((_, i) => i < responseBuffer.length - 3 && responseBuffer[i] === 0x0d && responseBuffer[i + 1] === 0x0a && responseBuffer[i + 2] === 0x0d && responseBuffer[i + 3] === 0x0a);
            if (crlfcrlf !== -1) {
              headerEndIndex = crlfcrlf + 4;
              const headers = textDecoder.decode(responseBuffer.slice(0, headerEndIndex));
              const statusLine = headers.split('\r\n')[0] || '';
              const statusMatch = statusLine.match(/HTTP\/\d\.\d\s+(\d+)/);
              const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : NaN;
              if (!Number.isFinite(statusCode) || statusCode < 200 || statusCode >= 300) throw new Error(`代理检测请求失败: ${statusLine || '无效响应'}`);
              const lengthMatch = headers.match(/\r\nContent-Length:\s*(\d+)/i);
              if (lengthMatch) contentLength = parseInt(lengthMatch[1], 10);
              chunked = /\r\nTransfer-Encoding:\s*chunked/i.test(headers);
            }
          }
          if (headerEndIndex !== -1 && contentLength !== null && responseBuffer.length >= headerEndIndex + contentLength) break;
          if (headerEndIndex !== -1 && chunked && textDecoder.decode(responseBuffer).includes('\r\n0\r\n\r\n')) break;
        }
        if (headerEndIndex === -1) throw new Error('代理检测响应头过长或无效');
        const responseText = textDecoder.decode(responseBuffer);
        const ip = responseText.match(/(?:^|\n)ip=(.*)/)?.[1];
        const loc = responseText.match(/(?:^|\n)loc=(.*)/)?.[1];
        if (!ip || !loc) throw new Error('代理检测响应无效');
        result = { success: true, proxy: `${protocol}://${masked}`, ip, loc, responseTime: Date.now() - startTime };
      } finally {
        try {
          if (tlsSocket) tlsSocket.close();
          else await tcpSocket?.close?.();
        } catch {}
      }
    } catch (error) {
      result = { success: false, error: error instanceof Error ? error.message : String(error), proxy: `${protocol}://${masked}`, responseTime: Date.now() - startTime };
    }
  } catch (err) {
    const maskedRaw = String(address || '').replace(/:[^@/]*@/, ':***@');
    result = { success: false, error: err instanceof Error ? err.message : String(err), proxy: `${protocol}://${maskedRaw}`, responseTime: Date.now() - startTime };
  }
  return json(result, 200);
}
async function body(request: Request): Promise<unknown> {
  const text = await limitedText(request);
  try { return JSON.parse(text); }
  catch { throw new Error('请求 JSON 格式错误'); }
}

async function revision(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(raw));
  return '"' + btoa(String.fromCharCode(...new Uint8Array(digest))) + '"';
}

export async function management(request: Request, env: WorkerEnv, runtimeSource: RuntimeSource, ctx: ExecutionContext): Promise<Response | null> {
  const url = new URL(request.url);
  const originalPath = url.pathname;
  const path = aliases[originalPath] || originalPath;
  const write = !['GET', 'HEAD'].includes(request.method);
  if (write) {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return json({ error: '拒绝跨站请求' }, 403);
    const secFetchSite = request.headers.get('Sec-Fetch-Site');
    if (!origin && secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') return json({ error: '拒绝跨站请求' }, 403);
    if (!['POST', 'PUT'].includes(request.method)) return json({ error: '不支持此方法' }, 405);
  }
  if (path === '/api/session') return json({ configured: !!administrator(env), authenticated: await authenticated(runtimeSource, request, env), storage: !!env.STORAGE });
  if (path === '/api/login' || (originalPath === '/login' && write)) {
    const missing = [...(!administrator(env) ? ['GO_ON'] : []), ...(!env.STORAGE ? ['STORAGE'] : [])];
    if (missing.length) return json({ error: `请先配置 ${missing.join(' 和 ')}` }, 503);
    if (!write) return json({ error: '请使用 POST' }, 405);
    let password: unknown;
    try {
      if ((request.headers.get('Content-Type') || '').includes('application/json')) {
        const data = await body(request);
        password = object(data) ? data.password : null;
      } else password = new URLSearchParams(await limitedText(request)).get('password');
    } catch (error) {
      if (error instanceof BodyTooLarge) return json({ error: error.message }, 413);
      return json({ error: '无效的登录请求' }, 400);
    }
    if (typeof password !== 'string' || !equals(password, administrator(env).replace(/[\r\n]/g, ''))) return json({ error: '密码错误' }, 401);
    const runtime: TunnelRuntime = typeof runtimeSource === 'function' ? runtimeSource() : runtimeSource;
    ctx.waitUntil(runtime.recordLog(env, request, request.headers.get('CF-Connecting-IP') || 'unknown', 'Admin_Login').catch(() => {}));
    return json({ success: true }, 200, { 'Set-Cookie': cookie(request, await authToken(runtimeSource, request, env)) });
  }
  if (path === '/api/logout' || originalPath === '/logout') {
    if (!write) return json({ error: '请使用 POST' }, 405);
    return json({ success: true }, 200, { 'Set-Cookie': cookie(request, '') });
  }
  const known = ['/api/config', '/api/config/reset', '/api/addresses', '/api/logs', '/api/proxy-check', '/admin/check', '/admin/getADDAPI', '/locations'];
  if (!known.includes(path) && !path.startsWith('/api/tools/')) return null;
  if (!await authenticated(runtimeSource, request, env)) return json({ error: '请先登录' }, 401);
  if (path === '/locations') {
    const upstream = await fetch('https://speed.cloudflare.com/locations', {
      headers: { Referer: 'https://speed.cloudflare.com/' },
      signal: AbortSignal.timeout(5000),
      cf: { cacheTtl: 3600, cacheEverything: true },
    } as RequestInit);
    return new Response(upstream.body, { status: upstream.status, headers: { 'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (!env.STORAGE) return json({ error: '请绑定 STORAGE 命名空间' }, 503);
  const runtime: TunnelRuntime = typeof runtimeSource === 'function' ? runtimeSource() : runtimeSource;
  const id = await identity(runtime, env, url.hostname);
  const record = (event: string) => {
    ctx.waitUntil(runtime.recordLog(env, request, request.headers.get('CF-Connecting-IP') || 'unknown', event).catch(() => {}));
  };
  try {
    if (path.startsWith('/api/tools/')) return tools(request, env, runtime, ctx);
    if (path === '/api/proxy-check') {
      if (!write) return json({ error: '请使用 POST' }, 405);
      const data = await body(request);
      if (!object(data) || !['socks5', 'http', 'https', 'turn', 'sstp'].includes(String(data.type)) || typeof data.address !== 'string') throw new Error('无效的代理设置');
      const parsed = runtime.parseProxyAddress(data.address, runtime.proxyDefaultPort(String(data.type)));
      if (!parsed.hostname || !Number.isInteger(parsed.port) || parsed.port < 1 || parsed.port > 65535) throw new Error('代理地址或端口无效');
      return runProxyCheck(runtime, request, String(data.type), data.address);
    }
    if (path === '/admin/check') {
      const protocol = ['socks5', 'http', 'https', 'turn', 'sstp'].find(type => url.searchParams.has(type)) || null;
      if (!protocol) return json({ error: '缺少代理参数' }, 400);
      return runProxyCheck(runtime, request, protocol, url.searchParams.get(protocol) || '');
    }
    if (path === '/admin/getADDAPI') {
      const targetUrl = url.searchParams.get('url');
      if (!targetUrl) return json({ success: false, data: [] }, 403);
      if (!isPublicHttpUrl(targetUrl)) throw new Error('需要公共 HTTP/HTTPS 地址');
      const uid = await runtime.hashIdentity(id.uuid + id.host);
      const fetched = await runtime.fetchAddressSources([targetUrl], url.searchParams.get('port') || '443', uid);
      const list = (fetched[0].length > 0 ? fetched[0] : fetched[1]).map((item: string) =>
        item.replace(/#(.+)$/, (_: string, remark: string) => {
          try { return '#' + decodeURIComponent(remark); } catch { return '#' + remark; }
        }),
      );
      return json({ success: true, data: list }, 200);
    }
    if (path === '/api/config' || path === '/api/config/reset') {
      const reset = path === '/api/config/reset';
      if (reset && !write) return json({ error: '请使用 POST' }, 405);
      const update = write && !reset ? await body(request) : undefined;
      if (write && !reset && !object(update)) throw new Error('配置必须是对象');
      const expected = request.headers.get('X-Config-Version');
      let config: Configuration;
      try {
        const versionOnly = !write && url.searchParams.get('versionOnly') === '1';
        if (versionOnly || (reset && expected)) {
          const current = await env.STORAGE.get('config.json');
          const currentVersion = current === null ? 'missing' : await revision(current);
          if (versionOnly) return json({ version: currentVersion });
          if (currentVersion !== expected) {
            return json({ error: '配置已变化，未执行重置。请先重新加载并核对配置。' }, 409);
          }
        }
        config = await runtime.readConfig(env, id.host, id.uuid, request.headers.get('User-Agent') || 'null',
          reset, write && !reset ? 'save' : 'read');
      } catch {
        return json({ error: reset ? '配置重置失败' : '配置读取或初始化失败，请检查存储和配置内容' }, 503);
      }
      // Hash the stored bytes, excluding request-specific normalization and timing.
      const source: string | undefined = runtime.configSource;
      const version = source === undefined ? null : await revision(source);
      const headers = version ? { 'X-Config-Version': version } : undefined;
      if (reset) record('Init_Config');
      if (!object(update)) return json(config, 200, headers);
      if (expected && expected !== version) {
        return json({ error: '配置版本已变化，请保留草稿，刷新后核对再保存' }, 409);
      }
      validateConfig(update, config);
      delete update.加载时间;
      const saved = merge(config, update);
      if (saved.协议类型 === 'ss' && saved.传输协议 !== 'ws') throw new Error('Shadowsocks 仅支持 WebSocket 传输');
      if (source !== undefined && saved === config) {
        return json({ success: true, config }, 200, headers);
      }
      const normalized: Configuration = await runtime.normalizeSavedConfig(saved);
      const serialized = JSON.stringify(normalized);
      const nextVersion = await revision(serialized);
      try {
        await env.STORAGE.put('config.json', serialized);
      } catch {
        return json({ error: '配置保存失败，请检查存储' }, 503);
      }
      record('Save_Config');
      return json({ success: true, config: normalized }, 200, { 'X-Config-Version': nextVersion });
    }
    if (path === '/api/addresses') {
      if (!write) {
        let text: string;
        try { text = await env.STORAGE.get('ADD.txt') ?? ''; }
        catch { return json({ error: '地址库读取失败' }, 503); }
        if (originalPath === '/admin/ADD.txt') return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
        return json({ text }, 200, { 'X-Config-Version': await revision(text) });
      }
      let text: unknown;
      if (originalPath === '/admin/ADD.txt') text = await limitedText(request);
      else { const data = await body(request); text = object(data) ? data.text : null; }
      if (typeof text !== 'string') throw new Error('地址库必须是文本');
      const expected = request.headers.get('X-Config-Version');
      const headers = expected ? { 'X-Config-Version': await revision(text) } : undefined;
      try {
        if (expected) {
          const current = await env.STORAGE.get('ADD.txt') ?? '';
          const currentVersion = current === text ? headers?.['X-Config-Version'] : await revision(current);
          if (currentVersion !== expected) return json({ error: '地址库已变化，未覆盖其他修改。' }, 409);
          if (current === text) return json({ success: true }, 200, headers);
        }
        await env.STORAGE.put('ADD.txt', text);
      }
      catch { return json({ error: '地址库保存失败，请检查存储' }, 503); }
      record('Save_Custom_IPs');
      return json({ success: true }, 200, headers);
    }
    if (path === '/api/logs') {
      if (write) return json({ error: '日志接口只读' }, 405);
      const strict = url.searchParams.get('strict') === '1';
      let raw: string | null;
      try { raw = await env.STORAGE.get('log.json'); }
      catch { return strict ? json({ error: '日志存储读取失败' }, 503) : json([]); }
      if (raw === null) return json([]);
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) return json(parsed);
      } catch { /* Legacy clients expect an empty list for damaged records. */ }
      return strict ? json({ error: '日志数据格式损坏' }, 500) : json([]);
    }
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: error.message }, 413);
    return json({ error: error instanceof Error ? error.message : '请求失败' }, 400);
  }
}
