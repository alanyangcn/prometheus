import { describe, expect, it } from 'vitest';
import { createRuntime } from '../server/runtime';
import { applyPerfectRulesClash, extractProxiesSection } from '../server/subscriptions/perfect-rules';
import { buildNativeClashProxies } from '../server/subscriptions/clash-native';

const FLOW_SAMPLE = `port: 7890
mode: Rule
proxies:
  - {name: "🇭🇰 香港 HK 104.21.81.217", server: 104.21.81.217, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: grpc, grpc-opts: {grpc-service-name: demo}}
  - {name: "🇯🇵 日本 JP 172.66.217.10", server: 172.66.217.10, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇺🇸 美国 US 104.18.0.1", server: 104.18.0.1, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇩🇪 德国 DE 104.25.250.220", server: 104.25.250.220, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇵🇱 波兰 PL 1.1.1.1", server: 1.1.1.1, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇹🇭 泰国 TH 2.2.2.2", server: 2.2.2.2, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇧🇷 巴西 BR 3.3.3.3", server: 3.3.3.3, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "🇿🇦 南非 ZA 4.4.4.4", server: 4.4.4.4, port: 443, type: vless, uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10, tls: true, network: ws}
  - {name: "剩余流量：999GB", server: 127.0.0.1, port: 443, type: vless, uuid: 00000000-0000-4000-8000-000000000000}
proxy-groups:
  - name: OLD
    type: select
    proxies: [DIRECT]
rules:
  - MATCH,OLD
`;

const BLOCK_SAMPLE = `proxies:
  - name: "🇸🇬 新加坡 SG 1.2.3.4"
    type: vless
    server: 1.2.3.4
    port: 443
    uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10
    network: grpc
    grpc-opts:
      grpc-service-name: demo
  - name: "🇹🇼 台湾 TW 5.6.7.8"
    type: vless
    server: 5.6.7.8
    port: 443
    uuid: 90cd4a77-141a-43c9-991b-08263cfe9c10
`;

describe('Perfect-Rules 3.0 Clash subscription transform', () => {
  it('extracts flow-style and block-style proxy names accurately', () => {
    const flow = extractProxiesSection(FLOW_SAMPLE)!;
    expect(flow.proxyNames).toEqual([
      '🇭🇰 香港 HK 104.21.81.217',
      '🇯🇵 日本 JP 172.66.217.10',
      '🇺🇸 美国 US 104.18.0.1',
      '🇩🇪 德国 DE 104.25.250.220',
      '🇵🇱 波兰 PL 1.1.1.1',
      '🇹🇭 泰国 TH 2.2.2.2',
      '🇧🇷 巴西 BR 3.3.3.3',
      '🇿🇦 南非 ZA 4.4.4.4',
      '剩余流量：999GB',
    ]);

    const block = extractProxiesSection(BLOCK_SAMPLE)!;
    expect(block.proxyNames).toEqual(['🇸🇬 新加坡 SG 1.2.3.4', '🇹🇼 台湾 TW 5.6.7.8']);
  });

  it('builds dynamic non-empty region groups, Perfect-Rules providers, and AI US-first priority', () => {
    const out = applyPerfectRulesClash(FLOW_SAMPLE);
    expect(out).toContain('ipv6: false');
    expect(out).toContain('find-process-mode: always');
    expect(out).not.toContain('rule-providers:');
    expect(out).not.toContain('cdn.jsdelivr.net');
    expect(out).toContain('"AND,((NETWORK,UDP),(DST-PORT,443)),REJECT-DROP"');
    expect(out).toContain('"GEOSITE,cloudflare,DIRECT"');
    expect(out).toContain('"DOMAIN-SUFFIX,cloudflare.com,DIRECT"');
    expect(out).toContain("    - '*.cloudflare.com'");
    expect(out).toContain('"GEOSITE,category-ai-!cn,🤖 AI服务 [自选]"');
    expect(out).toContain('"DOMAIN-SUFFIX,antigravity.google,🤖 AI服务 [自选]"');
    expect(out).toContain('"DOMAIN-KEYWORD,cloudcode-pa,🤖 AI服务 [自选]"');
    expect(out).toContain('"DOMAIN-SUFFIX,gemini.google.com,🤖 AI服务 [自选]"');
    expect(out).toContain('"DOMAIN-SUFFIX,githubcopilot.com,🤖 AI服务 [自选]"');
    expect(out).toContain('"GEOSITE,youtube,🎬 流媒体 [自选]"');
    expect(out).toContain('"GEOSITE,tiktok,🎬 流媒体 [自选]"');
    expect(out).toContain('"GEOSITE,spotify,🎬 流媒体 [自选]"');
    expect(out).toContain('"PROCESS-NAME-WILDCARD,*Discord*,🚀 默认代理 [自选]"');
    expect(out).toContain('"GEOSITE,apple,DIRECT"');
    expect(out).toContain('"GEOIP,telegram,🚀 默认代理 [自选],no-resolve"');
    expect(out).toContain('"GEOSITE,microsoft@cn,DIRECT"');
    expect(out).toContain('MATCH,🚀 默认代理 [自选]');
    expect(out.indexOf('"GEOSITE,private,DIRECT"')).toBeLessThan(out.indexOf('"PROCESS-NAME-WILDCARD,*Discord*,🚀 默认代理 [自选]"'));
    expect(out).not.toContain('📺 油管专用 [自选]');
    expect(out).not.toContain('💬 电报专用 [自选]');
    expect(out).not.toContain('🍎 苹果服务 [自选]');

    // Present regions & continents exist; Germany/UK/etc. fold into Europe; missing core regions (SG, TW, KR) are omitted
    expect(out).toContain('- name: "🇭🇰 香港节点 [系统]"');
    expect(out).toContain('- name: "🇯🇵 日本节点 [系统]"');
    expect(out).toContain('- name: "🇺🇸 美国节点 [系统]"');
    expect(out).not.toContain('- name: "🇩🇪 德国节点 [系统]"');
    expect(out).toContain('- name: "🇪🇺 欧洲地区 [系统]"');
    expect(out).toContain('- name: "🌏 亚太地区 [系统]"');
    expect(out).toContain('- name: "🌎 美洲地区 [系统]"');
    expect(out).toContain('- name: "🌍 其他地区 [系统]"');
    expect(out).not.toContain('🇸🇬 新加坡节点 [系统]');
    expect(out).not.toContain('🇹🇼 台湾节点 [系统]');
    expect(out).not.toContain('🇰🇷 韩国节点 [系统]');

    // Info node and non-core continent/other nodes are excluded from auto-select pool; 1h interval + 150ms tolerance + 5s timeout
    const stableSection = out.split('- name: "🛡️ 稳定优先 [系统]"')[1].split('- name: "♻️ 自动选择 [系统]"')[0];
    expect(stableSection).toContain('type: fallback');
    expect(stableSection).toContain('interval: 300');
    expect(stableSection).toContain('timeout: 5000');
    expect(out).toContain('      - REJECT-DROP');
    expect(out).toContain('"DOMAIN,prometheus.oioi.dpdns.org,DIRECT"');
    expect(out).toContain('"DOMAIN,prometheus.kiii.dpdns.org,DIRECT"');
    expect(out).toContain("    - 'prometheus.ohya.dpdns.org'");
    const autoSection = out.split('- name: "♻️ 自动选择 [系统]"')[1].split('- name: "🇭🇰 香港节点 [系统]"')[0];
    expect(autoSection).not.toContain('剩余流量：999GB');
    expect(autoSection).toContain('interval: 3600');
    expect(autoSection).toContain('timeout: 5000');
    expect(autoSection).toContain('tolerance: 150');
    expect(autoSection).toContain('🇭🇰 香港 HK 104.21.81.217');
    expect(autoSection).not.toContain('🇩🇪 德国 DE 104.25.250.220');
    expect(autoSection).not.toContain('🇿🇦 南非 ZA 4.4.4.4');

    // Mihomo sniffer and mobile TCP keep-alive are enabled
    expect(out).toContain('keep-alive-idle: 60');
    expect(out).toContain('keep-alive-interval: 15');
    expect(out).toContain('sniffer:\n  enable: true\n  force-dns-mapping: true\n  parse-pure-ip: true');

    // AI group prefers US before HK
    const aiSection = out.split('- name: "🤖 AI服务 [自选]"')[1].split('- name: "🎬 流媒体 [自选]"')[0];
    expect(aiSection.indexOf('🇺🇸 美国节点 [系统]')).toBeLessThan(aiSection.indexOf('🇭🇰 香港节点 [系统]'));
  });

  it('lets X follow the default or pin a real node independently of the shared selector', () => {
    const out = applyPerfectRulesClash(FLOW_SAMPLE);
    const group = out.split('  - name: "𝕏 Twitter [自选]"')[1]?.split('  - name: ')[0];
    expect(group).toContain('type: select\n    proxies:\n      - "🚀 默认代理 [自选]"');
    expect(group).toContain('      - "♻️ 自动选择 [系统]"');
    expect(group).toContain('      - "🇭🇰 香港 HK 104.21.81.217"');
    expect(group).not.toContain('剩余流量');
    expect(group).not.toContain('🌐 全部节点 [系统]');
    expect(group).not.toContain('interval:');
    const rules = out.split('\nrules:\n')[1];
    for (const suffix of ['x.com', 'twitter.com', 'twimg.com', 't.co']) {
      const rule = 'DOMAIN-SUFFIX,' + suffix + ',𝕏 Twitter [自选]';
      expect(rules.split(rule)).toHaveLength(2);
      expect(rules.indexOf(rule)).toBeGreaterThan(rules.indexOf('DST-PORT,443'));
      expect(rules.indexOf(rule)).toBeGreaterThan(rules.indexOf('GEOSITE,category-ads-all'));
      expect(rules.indexOf(rule)).toBeLessThan(rules.indexOf('GEOSITE,category-ai-!cn'));
    }
    expect(rules).toContain('DOMAIN-SUFFIX,x.ai,🤖 AI服务 [自选]');
    expect(rules).toContain('DOMAIN-SUFFIX,grok.com,🤖 AI服务 [自选]');
  });

  it('preserves ECH ech-opts, ECH nameserver-policy, and gRPC User-Agent via patchClash', () => {
    const runtime = createRuntime();
    const out = runtime.patchClash(FLOW_SAMPLE, {
      UUID: '90cd4a77-141a-43c9-991b-08263cfe9c10',
      ECH: true,
      HOSTS: ['sub.example.com'],
      ECHConfig: { SNI: 'cloudflare-ech.com', DNS: 'https://dns.alidns.com/dns-query' },
      传输协议: 'grpc',
      gRPCUserAgent: 'Custom-gRPC-UA/1.0',
    });

    expect(out).toContain('grpc-user-agent: "Custom-gRPC-UA/1.0"');
    expect(out).toContain('ech-opts: {enable: true, query-server-name: cloudflare-ech.com}');
    expect(out).toContain('"sub.example.com": https://dns.alidns.com/dns-query');
    expect(out).toContain('"cloudflare-ech.com": https://dns.alidns.com/dns-query');
    expect(out).toContain('https://8.8.8.8/dns-query#🚀 默认代理 [自选]');
    expect(out).toContain('url: "https://www.gstatic.com/generate_204"');
    expect(out).not.toContain('cp.cloudflare.com');
    expect(out).not.toContain('1.1.1.1/dns-query');
    expect(out).toContain('"DOMAIN,sub.example.com,DIRECT"');
    expect(out).toContain("    - 'sub.example.com'");
  });

  it('skips Perfect-Rules rebuild when SUBLIST is true or proxies list is empty', () => {
    const listOnly = applyPerfectRulesClash(FLOW_SAMPLE, { 订阅转换配置: { SUBLIST: true } });
    expect(listOnly).toBe(FLOW_SAMPLE);

    const empty = 'proxies: []\n';
    expect(applyPerfectRulesClash(empty)).toBe(empty);
  });

  it('builds Clash proxies natively for vless/trojan/ss and falls back on unsupported protocols', () => {
    const uris = [
      'vless://90cd4a77-141a-43c9-991b-08263cfe9c10@1.2.3.4:443?security=tls&type=ws&host=sub.example.com&fp=chrome&sni=sub.example.com&path=%2F%3Fed%3D2560&encryption=none&alpn=h2,http/1.1#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001',
      'vless://90cd4a77-141a-43c9-991b-08263cfe9c10@[2606:4700::1]:443?security=tls&type=grpc&authority=sub.example.com&fp=chrome&sni=sub.example.com&serviceName=grpc-svc#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001',
      'trojan://secret-pass@5.6.7.8:443?security=tls&type=ws&host=sub.example.com&fp=chrome&sni=sub.example.com&path=%2Fws#%F0%9F%87%BA%F0%9F%87%B8%20%E7%BE%8E%E5%9B%BD%2001',
      `ss://${btoa('aes-128-gcm:90cd4a77-141a-43c9-991b-08263cfe9c10')}@9.10.11.12:443?plugin=${encodeURIComponent('v2ray-plugin;mode=websocket;host=sub.example.com;path=/ss;tls;mux=0')}#%F0%9F%87%AF%F0%9F%87%B5%20%E6%97%A5%E6%9C%AC%2001`,
    ].join('\n');

    const yaml = buildNativeClashProxies(uris, { 跳过证书验证: true, 订阅转换配置: { UDP: true } });
    expect(yaml).not.toBeNull();
    expect(yaml!).toContain('name: "🇭🇰 香港 01", type: vless, server: "1.2.3.4", port: 443');
    expect(yaml!).toContain('name: "🇭🇰 香港 01 2", type: vless, server: "2606:4700::1", port: 443');
    expect(yaml!).toContain('ws-opts: {path: "/?ed=2560", headers: {Host: "sub.example.com"}}');
    expect(yaml!).toContain('grpc-opts: {grpc-service-name: "grpc-svc"}');
    expect(yaml!).toContain('name: "🇺🇸 美国 01", type: trojan, server: "5.6.7.8", port: 443, password: "secret-pass"');
    expect(yaml!).toContain('name: "🇯🇵 日本 01", type: ss, server: "9.10.11.12", port: 443, cipher: "aes-128-gcm"');
    expect(yaml!).toContain('plugin: "v2ray-plugin"');

    // Unsupported scheme or xhttp transport cleanly returns null for subapi fallback
    expect(buildNativeClashProxies('hysteria2://pass@1.2.3.4:443#hy2')).toBeNull();
    expect(buildNativeClashProxies('vless://90cd4a77-141a-43c9-991b-08263cfe9c10@1.2.3.4:443?security=tls&type=xhttp#xh')).toBeNull();
  });
});
