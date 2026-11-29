import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRuntime } from '../server/runtime';

afterEach(() => vi.unstubAllGlobals());

const UUID = '90cd4a77-141a-43c9-991b-08263cfe9c10';
function vlessHeader(addressType: number, address: number[], command = 1) {
  const id = UUID.replaceAll('-', '').match(/../g)!.map(x => parseInt(x, 16));
  return new Uint8Array([0, ...id, 0, command, 1, 187, addressType, ...address, 7, 8]);
}

describe('Protocol compatibility', () => {
  it('parses authenticated IPv4 VLESS TCP payloads', () => {
    const runtime = createRuntime();
    const result = runtime.parseVless(vlessHeader(1, [1, 2, 3, 4]), UUID);
    expect(result).toMatchObject({ hasError: false, hostname: '1.2.3.4', port: 443, isUDP: false });
    expect([...result.rawClientData!]).toEqual([7, 8]);
  });
  it('rejects wrong identities, truncated headers and unsupported commands', () => {
    const runtime = createRuntime();
    expect(runtime.parseVless(vlessHeader(1, [1, 2, 3, 4]), '00000000-0000-4000-8000-000000000000').hasError).toBe(true);
    expect(runtime.parseVless(new Uint8Array(8), UUID).hasError).toBe(true);
    expect(runtime.parseVless(vlessHeader(1, [1, 2, 3, 4], 3), UUID).hasError).toBe(true);
  });
  it('parses DNS UDP and domain addresses without assuming unrestricted UDP', () => {
    const runtime = createRuntime();
    const packet = vlessHeader(2, [3, 100, 110, 115], 2);
    packet[19] = 0; packet[20] = 53;
    expect(runtime.parseVless(packet, UUID)).toMatchObject({ hostname: 'dns', isUDP: true });
  });
  it('parses authenticated bracketed IPv6 proxy endpoints and default ports', () => {
    const runtime = createRuntime();
    expect(runtime.parseProxyAddress('user:pass@[2001:db8::1]:1080')).toEqual({ username: 'user', password: 'pass', hostname: '[2001:db8::1]', port: 1080 });
    expect(runtime.proxyDefaultPort('turn')).toBe(3478);
    expect(runtime.proxyDefaultPort('https')).toBe(443);
  });
  it('retains parameter encoding required by chain proxies', () => {
    const runtime = createRuntime();
    const value = JSON.stringify({ type: 'socks5', hostname: 'example.com', port: 1080 });
    expect(runtime.decodeSecret(runtime.encodeSecret(value, UUID), UUID)).toBe(value);
  });
  it('does not share mutable configuration between requests', () => {
    const one = createRuntime(); const two = createRuntime();
    one.config_JSON = { UUID: 'one' };
    one.SOCKS5白名单.push('private.example');
    expect(two.config_JSON).toBeUndefined();
    expect(two.SOCKS5白名单).not.toContain('private.example');
  });
  it('produces stable legacy identity hashes', async () => {
    const runtime = createRuntime();
    expect(await runtime.hashIdentity('test')).toMatch(/^[a-f0-9]{32}$/);
    expect(await runtime.hashIdentity('test')).toBe(await runtime.hashIdentity('test'));
  });
});

describe('Encryption and authentication compatibility', () => {
  it('parses Trojan TCP packets and rejects incorrect passwords', () => {
    const runtime = createRuntime();
    const password = UUID;
    const hash = new TextEncoder().encode(runtime.sha224(password));
    const header = new Uint8Array([...hash, 13, 10, 1, 1, 1, 2, 3, 4, 1, 187, 13, 10, 9]);
    expect(runtime.parseTrojan(header, password)).toMatchObject({ hasError: false, hostname: '1.2.3.4', port: 443 });
    expect(runtime.parseTrojan(header, 'wrong').hasError).toBe(true);
  });
  it('roundtrips Shadowsocks AEAD frames and rejects tampering', async () => {
    const runtime = createRuntime();
    const config = runtime.SS支持加密配置['aes-128-gcm'];
    const master = await runtime.SS派生主密钥(UUID, 16);
    const salt = new Uint8Array(16).fill(5);
    const key = await runtime.SS派生会话密钥(config, master, salt, ['encrypt', 'decrypt']);
    const plaintext = new TextEncoder().encode('prometheus');
    const ciphertext = await runtime.SSAEAD加密(key, new Uint8Array(12), plaintext);
    expect([...await runtime.SSAEAD解密(key, new Uint8Array(12), ciphertext)]).toEqual([...plaintext]);
    ciphertext[0] ^= 1;
    await expect(runtime.SSAEAD解密(key, new Uint8Array(12), ciphertext)).rejects.toThrow();
  });
});

describe('Subscription conversion, upstream source decoding, and proxy/DNS edge cases', () => {
  it('preserves colons in proxy passwords and rejects out-of-range or non-numeric ports', () => {
    const runtime = createRuntime();
    expect(runtime.parseProxyAddress('user:p:a:s:s@[2001:db8::1]:1080')).toEqual({
      username: 'user', password: 'p:a:s:s', hostname: '[2001:db8::1]', port: 1080,
    });
    for (const bad of ['example.com:0', 'example.com:99999', 'example.com:abc', '[2001:db8::1]:abc']) {
      expect(() => runtime.parseProxyAddress(bad)).toThrow();
    }
  });

  it('decodes fallback binary responses without double-reading body, skips HTTP errors, and tolerates unescaped % remarks', async () => {
    const runtime = createRuntime();
    const invalidUtf8Body = new Uint8Array([...new TextEncoder().encode('203.0.113.10:443#node'), 0xff]);
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.includes('missing')) return new Response('Not Found', { status: 404 });
      return new Response(invalidUtf8Body, { status: 200, headers: { 'Content-Type': 'text/plain' } });
    });
    vi.stubGlobal('fetch', fetcher);
    const [ips] = await runtime.fetchAddressSources([
      'https://source.example/ips#HK 50% Load',
      'https://source.example/missing',
    ]);
    expect(ips).toHaveLength(1);
    expect(ips[0]).toContain('203.0.113.10:443#node');
    expect(ips[0]).toContain('[HK 50% Load]');
  });

  it('handles non-JSON Sing-box input without throwing, preserves superstring IPs, and guards Surge lines without sni=', async () => {
    const runtime = createRuntime();
    expect(await runtime.patchSingbox('upstream error: gateway timeout', {})).toBe('upstream error: gateway timeout');
    const patched = JSON.parse(await runtime.patchSingbox(JSON.stringify({
      dns: { servers: [{ address: '1.1.1.1' }, { address: '11.1.1.1' }, { address: '1.0.0.1' }, { address: '21.0.0.10' }] },
    }), {}));
    expect(patched.dns.servers.map((s: any) => s.server)).toEqual(['8.8.8.8', '11.1.1.1', '8.8.4.4', '21.0.0.10']);

    const surgeOut = runtime.patchSurge(
      '[Proxy]\nDirectTrojan = trojan, 203.0.113.1, 443, password=secret\nWsTrojan = trojan, 203.0.113.2, 443, sni=edge.example, skip-cert-verify=false',
      'https://edge.example/sub?token=t&surge',
      { 随机路径: false, 完整节点路径: '/ws', 跳过证书验证: false, 优选订阅生成: { SUBUpdateTime: 3 } },
    );
    expect(surgeOut).toContain('DirectTrojan = trojan, 203.0.113.1, 443, password=secret');
    expect(surgeOut).toContain('ws=true, ws-path=/ws, ws-headers=Host:"edge.example"');
  });

  it('handles truncated DoH binary packets without throwing RangeError', async () => {
    const runtime = createRuntime();
    const truncated = new Uint8Array([0, 1, 0x81, 0x80, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 1]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(truncated, { status: 200 })));
    expect(await runtime.queryDns('example.com', 'A')).toEqual([]);
  });

  it('builds TLS records on statelessBase, verifies Poly1305 RFC 8439 vector, and extracts TLS 1.2/1.3 certificates', () => {
    const runtime = createRuntime();
    const rec = runtime.buildTlsRecord(0x16, new Uint8Array([1, 2, 3]), 0x0301);
    expect([...rec]).toEqual([0x16, 0x03, 0x01, 0x00, 0x03, 1, 2, 3]);

    // RFC 8439 Section 2.5.2 Poly1305 test vector
    const key = new Uint8Array([
      0x85, 0xd6, 0xbe, 0x78, 0x57, 0x55, 0x6d, 0x33, 0x7f, 0x44, 0x52, 0xfe, 0x42, 0xd5, 0x06, 0xa8,
      0x01, 0x03, 0x80, 0x8a, 0xfb, 0x0d, 0xb2, 0xfd, 0x4a, 0xbf, 0xf6, 0xaf, 0x41, 0x49, 0xf5, 0x1b,
    ]);
    const msg = new TextEncoder().encode('Cryptographic Forum Research Group');
    const tagHex = Array.from(runtime.poly1305Mac(key, msg) as Uint8Array, b => b.toString(16).padStart(2, '0')).join('');
    expect(tagHex).toBe('a8061dc1305136c6c22b8baf0c0127a9');

    // TLS 1.2 Certificate (no context byte): listLen=6, certLen=3, cert=[0x30,0x82,0x01]
    const tls12Body = new Uint8Array([0, 0, 6, 0, 0, 3, 0x30, 0x82, 0x01]);
    expect([...(runtime.extractLeafCertificate(tls12Body, 0) as Uint8Array)]).toEqual([0x30, 0x82, 0x01]);
    // TLS 1.3 Certificate (1-byte context len = 0): contextLen=0, listLen=8, certLen=3, cert=[0x30,0x82,0x02], extLen=0
    const tls13Body = new Uint8Array([0, 0, 0, 8, 0, 0, 3, 0x30, 0x82, 0x02, 0, 0]);
    expect([...(runtime.extractLeafCertificate(tls13Body, 1) as Uint8Array)]).toEqual([0x30, 0x82, 0x02]);
  });

  it('tolerates malformed percent-encoding in proxy paths and formats bare IPv6 / unfragmented node links safely', async () => {
    const runtime = createRuntime();
    const ctx = await runtime.resolveProxyContext(new URL('https://example.com/%E0%A4%A'), UUID);
    expect(ctx).toBeTruthy();

    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('links.txt')) return new Response('vless://00000000-0000-4000-8000-000000000000@1.1.1.1:443?type=ws', { status: 200 });
      return new Response('2606:4700::1#v6node\n', { status: 200 });
    }));
    const [, linkOut] = await runtime.fetchAddressSources(['https://cdn.example/links.txt#TagA'], '443');
    expect(linkOut[0]).toContain('?type=ws#%5BTagA%5D');
    expect(linkOut[0]).not.toContain('%23');

    const [ipList] = await runtime.fetchAddressSources(['https://cdn.example/ips.txt'], '443');
    expect(ipList).toContain('[2606:4700::1]:443#v6node');
  });
});
