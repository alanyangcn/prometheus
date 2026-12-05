// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.

export interface NativeClashConfig {
  跳过证书验证?: boolean;
  订阅转换配置?: {
    UDP?: boolean;
    SORT?: boolean;
  };
}

function q(value: string): string {
  return JSON.stringify(value);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function renderFlowObject(entries: [string, string][]): string {
  return `{${entries.map(([k, v]) => `${k}: ${v}`).join(', ')}}`;
}

function parseV2rayPluginOpts(pluginRaw: string, skipCertVerify: boolean): [string, string][] | null {
  const parts = pluginRaw.split(';');
  const pluginName = (parts[0] || '').trim().toLowerCase();
  if (pluginName !== 'v2ray-plugin') return null;

  let mode = 'websocket';
  let tls = false;
  let host = '';
  let path = '/';
  let mux = false;

  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i].trim();
    if (!seg) continue;
    if (seg === 'tls') {
      tls = true;
      continue;
    }
    const eqIdx = seg.indexOf('=');
    if (eqIdx === -1) continue;
    const key = seg.slice(0, eqIdx).trim().toLowerCase();
    const val = seg.slice(eqIdx + 1).replace(/\\([=,])/g, '$1');
    if (key === 'mode') mode = val;
    else if (key === 'host') host = val;
    else if (key === 'path') path = val;
    else if (key === 'mux') mux = val !== '0' && val.toLowerCase() !== 'false';
  }

  const opts: [string, string][] = [
    ['mode', q(mode)],
    ['tls', tls ? 'true' : 'false'],
  ];
  if (host) opts.push(['host', q(host)]);
  if (path) opts.push(['path', q(path)]);
  opts.push(['mux', mux ? 'true' : 'false']);
  if (skipCertVerify) opts.push(['skip-cert-verify', 'true']);
  return opts;
}

function decodeBase64Flexible(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    return atob(padded);
  } catch {
    return null;
  }
}

interface ParsedProxy {
  name: string;
  render: (uniqueName: string) => string;
}

function parseProxyUri(line: string, config: NativeClashConfig): ParsedProxy | null {
  let u: URL;
  try {
    u = new URL(line);
  } catch {
    return null;
  }

  const scheme = u.protocol.slice(0, -1).toLowerCase();
  const server = u.hostname.replace(/^\[|\]$/g, '');
  if (!server) return null;

  const port = Number(u.port || '443');
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const rawFragment = u.hash ? u.hash.slice(1) : '';
  const baseName = safeDecode(rawFragment).trim() || `${server}:${port}`;
  const udp = Boolean(config?.订阅转换配置?.UDP);
  const skipCertVerify = Boolean(config?.跳过证书验证);

  if (scheme === 'vless' || scheme === 'trojan') {
    const credential = safeDecode(u.username);
    if (!credential) return null;

    const netType = (u.searchParams.get('type') || 'tcp').toLowerCase();
    if (netType !== 'ws' && netType !== 'grpc' && netType !== 'tcp') {
      return null;
    }

    const security = (u.searchParams.get('security') || (scheme === 'trojan' ? 'tls' : '')).toLowerCase();
    if (security && security !== 'tls' && security !== 'none') {
      return null;
    }

    const sni = u.searchParams.get('sni') || '';
    const fp = u.searchParams.get('fp') || '';
    const alpnRaw = u.searchParams.get('alpn') || '';
    const alpnList = alpnRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const host = u.searchParams.get('host') || '';
    const path = u.searchParams.get('path') || '/';
    const serviceName = u.searchParams.get('serviceName') || '';

    return {
      name: baseName,
      render: (uniqueName: string) => {
        const fields: [string, string][] = [
          ['name', q(uniqueName)],
          ['type', scheme],
          ['server', q(server)],
          ['port', String(port)],
        ];

        if (scheme === 'vless') {
          fields.push(['uuid', q(credential)]);
          fields.push(['tls', security === 'tls' ? 'true' : 'false']);
          fields.push(['udp', udp ? 'true' : 'false']);
          if (skipCertVerify) fields.push(['skip-cert-verify', 'true']);
          if (sni) fields.push(['servername', q(sni)]);
        } else {
          fields.push(['password', q(credential)]);
          fields.push(['udp', udp ? 'true' : 'false']);
          if (skipCertVerify) fields.push(['skip-cert-verify', 'true']);
          if (sni) fields.push(['sni', q(sni)]);
        }

        if (fp) fields.push(['client-fingerprint', q(fp)]);
        if (alpnList.length > 0) {
          fields.push(['alpn', `[${alpnList.map(q).join(', ')}]`]);
        }

        if (netType === 'ws') {
          fields.push(['network', 'ws']);
          const wsOpts: [string, string][] = [['path', q(path)]];
          if (host) {
            wsOpts.push(['headers', renderFlowObject([['Host', q(host)]])]);
          }
          fields.push(['ws-opts', renderFlowObject(wsOpts)]);
        } else if (netType === 'grpc') {
          fields.push(['network', 'grpc']);
          fields.push(['grpc-opts', renderFlowObject([['grpc-service-name', q(serviceName)]])]);
        }

        return `  - ${renderFlowObject(fields)}`;
      },
    };
  }

  if (scheme === 'ss') {
    let cipher = '';
    let password = '';
    const rawUser = safeDecode(u.username);
    if (u.password) {
      cipher = rawUser;
      password = safeDecode(u.password);
    } else if (rawUser.includes(':')) {
      const idx = rawUser.indexOf(':');
      cipher = rawUser.slice(0, idx);
      password = rawUser.slice(idx + 1);
    } else {
      const decoded = decodeBase64Flexible(rawUser);
      if (!decoded || !decoded.includes(':')) return null;
      const idx = decoded.indexOf(':');
      cipher = decoded.slice(0, idx);
      password = decoded.slice(idx + 1);
    }
    if (!cipher || !password) return null;

    const pluginRaw = u.searchParams.get('plugin') || '';
    let pluginOpts: [string, string][] | null = null;
    if (pluginRaw) {
      pluginOpts = parseV2rayPluginOpts(pluginRaw, skipCertVerify);
      if (!pluginOpts) return null;
    }

    return {
      name: baseName,
      render: (uniqueName: string) => {
        const fields: [string, string][] = [
          ['name', q(uniqueName)],
          ['type', 'ss'],
          ['server', q(server)],
          ['port', String(port)],
          ['cipher', q(cipher)],
          ['password', q(password)],
          ['udp', udp ? 'true' : 'false'],
        ];
        if (pluginOpts) {
          fields.push(['plugin', q('v2ray-plugin')]);
          fields.push(['plugin-opts', renderFlowObject(pluginOpts)]);
        }
        return `  - ${renderFlowObject(fields)}`;
      },
    };
  }

  return null;
}

/**
 * Convert newline-separated vless/trojan/ss URIs directly into a Clash Meta/Mihomo
 * `proxies:` YAML block without calling any external subconverter service.
 *
 * Returns `null` if any line uses an unsupported protocol/transport so the caller
 * can fall back seamlessly to the configured external `SUBAPI`.
 */
export function buildNativeClashProxies(
  mixedUris: string,
  config: NativeClashConfig = {},
): string | null {
  const rawLines = mixedUris
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return null;

  const parsed: ParsedProxy[] = [];
  for (const line of rawLines) {
    const item = parseProxyUri(line, config);
    if (!item) return null;
    parsed.push(item);
  }

  if (config?.订阅转换配置?.SORT) {
    parsed.sort((a, b) => a.name.localeCompare(b.name));
  }

  const usedNames = new Set<string>();
  const renderedLines = parsed.map((item) => {
    let uniqueName = item.name;
    let suffix = 2;
    while (usedNames.has(uniqueName)) {
      uniqueName = `${item.name} ${suffix++}`;
    }
    usedNames.add(uniqueName);
    return item.render(uniqueName);
  });

  return `proxies:\n${renderedLines.join('\n')}\n`;
}
