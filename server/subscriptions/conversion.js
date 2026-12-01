// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.
export const initializers = [
  (runtime) => {
runtime.transportConfig = function 获取传输协议配置(配置 = {}) {
    const 是gRPC = 配置.传输协议 === 'grpc';
    const [本机标识头, 本机标识键] = runtime.获取本机标识(配置.UUID);
    const 叉混淆JSON = {
        "xPaddingObfsMode": true,
        "xPaddingMethod": "tokenish",
        "xPaddingPlacement": "queryInHeader",
        "xPaddingHeader": 本机标识头,
        "xPaddingKey": 本机标识键
    };
    return {
        type: 是gRPC ? (配置.gRPC模式 === 'multi' ? 'grpc&mode=multi' : 'grpc&mode=gun') : (配置.传输协议 === 'xhttp' ? `xhttp&mode=stream-one&extra=${encodeURIComponent(JSON.stringify(叉混淆JSON))}` : 'ws'),
        路径字段名: 是gRPC ? 'serviceName' : 'path',
        域名字段名: 是gRPC ? 'authority' : 'host'
    };
};
  },
  (runtime) => {
runtime.transportPath = function 获取传输路径参数值(配置 = {}, 节点路径 = '/', 作为优选订阅生成器 = false) {
    const 路径值 = 作为优选订阅生成器 ? '/' : (配置.随机路径 ? runtime.随机路径(节点路径) : 节点路径);
    if (配置.传输协议 !== 'grpc')
        return 路径值;
    return 路径值.split('?')[0] || '/';
};
  },
  (runtime) => {
runtime.patchClash = function Clash订阅配置文件热补丁(Clash_原始订阅内容, config_JSON = {}) {
    const uuid = config_JSON?.UUID || null;
    const ECH启用 = Boolean(config_JSON?.ECH);
    const HOSTS = Array.isArray(config_JSON?.HOSTS) ? [...config_JSON.HOSTS] : [];
    const ECH_SNI = config_JSON?.ECHConfig?.SNI || null;
    const ECH_DNS = config_JSON?.ECHConfig?.DNS;
    const 需要处理ECH = Boolean(uuid && ECH启用);
    const gRPCUserAgent = (typeof config_JSON?.gRPCUserAgent === 'string' && config_JSON.gRPCUserAgent.trim()) ? config_JSON.gRPCUserAgent.trim() : null;
    const 需要处理gRPC = config_JSON?.传输协议 === "grpc" && Boolean(gRPCUserAgent);
    const gRPCUserAgentYAML = gRPCUserAgent ? JSON.stringify(gRPCUserAgent) : null;
    let clash_yaml = Clash_原始订阅内容.replace(/mode:\s*Rule\b/g, 'mode: rule');
    const baseDnsBlock = `dns:
  enable: true
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
    - 114.114.114.114
  use-hosts: true
  nameserver:
    - https://sm2.doh.pub/dns-query
    - https://dns.alidns.com/dns-query
  fallback:
    - 8.8.4.4
    - 208.67.220.220
  fallback-filter:
    geoip: true
    geoip-code: CN
    ipcidr:
      - 240.0.0.0/4
      - 127.0.0.1/32
      - 0.0.0.0/32
    domain:
      - '+.google.com'
      - '+.facebook.com'
      - '+.youtube.com'
`;
    const 添加InlineGrpcUserAgent = (text) => text.replace(/grpc-opts:\s*\{([\s\S]*?)\}/i, (all, inner) => {
        if (/grpc-user-agent\s*:/i.test(inner))
            return all;
        let content = inner.trim();
        if (content.endsWith(','))
            content = content.slice(0, -1).trim();
        const patchedContent = content ? `${content}, grpc-user-agent: ${gRPCUserAgentYAML}` : `grpc-user-agent: ${gRPCUserAgentYAML}`;
        return `grpc-opts: {${patchedContent}}`;
    });
    const 匹配到gRPC网络 = (text) => /(?:^|[,{])\s*network:\s*(?:"grpc"|'grpc'|grpc)(?=\s*(?:[,}\n#]|$))/mi.test(text);
    const 获取代理类型 = (nodeText) => nodeText.match(/type:\s*(\w+)/)?.[1] || 'vl' + 'ess';
    const 获取凭据值 = (nodeText, isFlowStyle) => {
        const credentialField = 获取代理类型(nodeText) === 'trojan' ? 'password' : 'uuid';
        const pattern = new RegExp(`${credentialField}:\\s*${isFlowStyle ? '([^,}\\n]+)' : '([^\\n]+)'}`);
        return nodeText.match(pattern)?.[1]?.trim() || null;
    };
    const 插入NameserverPolicy = (yaml, hostsEntries) => {
        if (/^\s{2}nameserver-policy:\s*(?:\n|$)/m.test(yaml)) {
            return yaml.replace(/^(\s{2}nameserver-policy:\s*\n)/m, `$1${hostsEntries}\n`);
        }
        const lines = yaml.split('\n');
        let dnsBlockEndIndex = -1;
        let inDnsBlock = false;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (/^dns:\s*$/.test(line)) {
                inDnsBlock = true;
                continue;
            }
            if (inDnsBlock && /^[a-zA-Z]/.test(line)) {
                dnsBlockEndIndex = i;
                break;
            }
        }
        const nameserverPolicyBlock = `  nameserver-policy:\n${hostsEntries}`;
        if (dnsBlockEndIndex !== -1)
            lines.splice(dnsBlockEndIndex, 0, nameserverPolicyBlock);
        else
            lines.push(nameserverPolicyBlock);
        return lines.join('\n');
    };
    const 添加Flow格式gRPCUserAgent = (nodeText) => {
        if (!匹配到gRPC网络(nodeText) || /grpc-user-agent\s*:/i.test(nodeText))
            return nodeText;
        if (/grpc-opts:\s*\{/i.test(nodeText))
            return 添加InlineGrpcUserAgent(nodeText);
        return nodeText.replace(/\}(\s*)$/, `, grpc-opts: {grpc-user-agent: ${gRPCUserAgentYAML}}}$1`);
    };
    const 添加Block格式gRPCUserAgent = (nodeLines, topLevelIndent) => {
        const 顶级缩进 = ' '.repeat(topLevelIndent);
        let grpcOptsIndex = -1;
        for (let idx = 0; idx < nodeLines.length; idx++) {
            const line = nodeLines[idx];
            if (!line.trim())
                continue;
            const indent = line.search(/\S/);
            if (indent !== topLevelIndent)
                continue;
            if (/^\s*grpc-opts:\s*(?:#.*)?$/.test(line) || /^\s*grpc-opts:\s*\{.*\}\s*(?:#.*)?$/.test(line)) {
                grpcOptsIndex = idx;
                break;
            }
        }
        if (grpcOptsIndex === -1) {
            let insertIndex = -1;
            for (let j = nodeLines.length - 1; j >= 0; j--) {
                if (nodeLines[j].trim()) {
                    insertIndex = j;
                    break;
                }
            }
            if (insertIndex >= 0)
                nodeLines.splice(insertIndex + 1, 0, `${顶级缩进}grpc-opts:`, `${顶级缩进}  grpc-user-agent: ${gRPCUserAgentYAML}`);
            return nodeLines;
        }
        const grpcLine = nodeLines[grpcOptsIndex];
        if (/^\s*grpc-opts:\s*\{.*\}\s*(?:#.*)?$/.test(grpcLine)) {
            if (!/grpc-user-agent\s*:/i.test(grpcLine))
                nodeLines[grpcOptsIndex] = 添加InlineGrpcUserAgent(grpcLine);
            return nodeLines;
        }
        let blockEndIndex = nodeLines.length;
        let 子级缩进 = topLevelIndent + 2;
        let 已有gRPCUserAgent = false;
        for (let idx = grpcOptsIndex + 1; idx < nodeLines.length; idx++) {
            const line = nodeLines[idx];
            const trimmed = line.trim();
            if (!trimmed)
                continue;
            const indent = line.search(/\S/);
            if (indent <= topLevelIndent) {
                blockEndIndex = idx;
                break;
            }
            if (indent > topLevelIndent && 子级缩进 === topLevelIndent + 2)
                子级缩进 = indent;
            if (/^grpc-user-agent\s*:/.test(trimmed)) {
                已有gRPCUserAgent = true;
                break;
            }
        }
        if (!已有gRPCUserAgent)
            nodeLines.splice(blockEndIndex, 0, `${' '.repeat(子级缩进)}grpc-user-agent: ${gRPCUserAgentYAML}`);
        return nodeLines;
    };
    const 添加Block格式ECHOpts = (nodeLines, topLevelIndent) => {
        let insertIndex = -1;
        for (let j = nodeLines.length - 1; j >= 0; j--) {
            if (nodeLines[j].trim()) {
                insertIndex = j;
                break;
            }
        }
        if (insertIndex < 0)
            return nodeLines;
        const indent = ' '.repeat(topLevelIndent);
        const echOptsLines = [`${indent}ech-opts:`, `${indent}  enable: true`];
        if (ECH_SNI)
            echOptsLines.push(`${indent}  query-server-name: ${ECH_SNI}`);
        nodeLines.splice(insertIndex + 1, 0, ...echOptsLines);
        return nodeLines;
    };
    if (!/^dns:\s*(?:\n|$)/m.test(clash_yaml))
        clash_yaml = baseDnsBlock + clash_yaml;
    if (ECH_SNI && !HOSTS.includes(ECH_SNI))
        HOSTS.push(ECH_SNI);
    if (ECH启用 && HOSTS.length > 0) {
        const hostsEntries = HOSTS.map(host => `    "${host}": ${ECH_DNS ? ECH_DNS : ''}`).join('\n');
        clash_yaml = 插入NameserverPolicy(clash_yaml, hostsEntries);
    }
    if (!需要处理ECH && !需要处理gRPC)
        return runtime.applyPerfectRulesClash ? runtime.applyPerfectRulesClash(clash_yaml, config_JSON) : clash_yaml;
    const lines = clash_yaml.split('\n');
    const processedLines = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith('- {')) {
            let fullNode = line;
            let braceCount = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
            while (braceCount > 0 && i + 1 < lines.length) {
                i++;
                fullNode += '\n' + lines[i];
                braceCount += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
            }
            if (需要处理gRPC)
                fullNode = 添加Flow格式gRPCUserAgent(fullNode);
            if (需要处理ECH && 获取凭据值(fullNode, true) === uuid.trim()) {
                fullNode = fullNode.replace(/\}(\s*)$/, `, ech-opts: {enable: true${ECH_SNI ? `, query-server-name: ${ECH_SNI}` : ''}}}$1`);
            }
            processedLines.push(fullNode);
            i++;
        }
        else if (trimmedLine.startsWith('- name:')) {
            let nodeLines = [line];
            let baseIndent = line.search(/\S/);
            let topLevelIndent = baseIndent + 2;
            i++;
            while (i < lines.length) {
                const nextLine = lines[i];
                const nextTrimmed = nextLine.trim();
                if (!nextTrimmed) {
                    nodeLines.push(nextLine);
                    i++;
                    break;
                }
                const nextIndent = nextLine.search(/\S/);
                if (nextIndent <= baseIndent && nextTrimmed.startsWith('- ')) {
                    break;
                }
                if (nextIndent < baseIndent && nextTrimmed) {
                    break;
                }
                nodeLines.push(nextLine);
                i++;
            }
            let nodeText = nodeLines.join('\n');
            if (需要处理gRPC && 匹配到gRPC网络(nodeText)) {
                nodeLines = 添加Block格式gRPCUserAgent(nodeLines, topLevelIndent);
                nodeText = nodeLines.join('\n');
            }
            if (需要处理ECH && 获取凭据值(nodeText, false) === uuid.trim())
                nodeLines = 添加Block格式ECHOpts(nodeLines, topLevelIndent);
            processedLines.push(...nodeLines);
        }
        else {
            processedLines.push(line);
            i++;
        }
    }
    const patchedYaml = processedLines.join('\n');
    return runtime.applyPerfectRulesClash ? runtime.applyPerfectRulesClash(patchedYaml, config_JSON) : patchedYaml;
};
  },
  (runtime) => {
runtime.patchSingbox = async function Singbox订阅配置文件热补丁(SingBox_原始订阅内容, config_JSON = {}) {
    const uuid = config_JSON?.UUID || null;
    const fingerprint = config_JSON?.Fingerprint || "chrome";
    const ECH启用 = Boolean(config_JSON?.ECH);
    const ECH_SNI = config_JSON?.ECHConfig?.SNI || "cloudflare-ech.com";
    const sb_json_text = String(SingBox_原始订阅内容 || '')
        .replace(/(?<![\d.])1\.1\.1\.1(?![\d.])/g, '8.8.8.8')
        .replace(/(?<![\d.])1\.0\.0\.1(?![\d.])/g, '8.8.4.4');
    try {
        const config = JSON.parse(sb_json_text);
        const 数组化 = value => value === undefined || value === null ? [] : (Array.isArray(value) ? value : [value]);
        const 确保Route = () => config.route = config.route && typeof config.route === 'object' ? config.route : {};
        const 获取DNS规则服务器 = rule => rule && typeof rule === 'object' && !Array.isArray(rule) && typeof rule.server === 'string' ? rule.server : null;
        const 添加规则集 = (type, code) => {
            if (!code || typeof code !== 'string')
                return null;
            const route = 确保Route(), tag = `${type}-${code}`, ruleSet = Array.isArray(route.rule_set) ? route.rule_set : 数组化(route.rule_set);
            if (!ruleSet.some(item => item?.tag === tag)) {
                const legacyOptions = type === 'geoip' ? route.geoip : route.geosite;
                ruleSet.push({ tag, type: 'remote', format: 'binary', url: `https://raw.githubusercontent.com/SagerNet/sing-${type}/rule-set/${tag}.srs`, ...(legacyOptions?.download_detour ? { download_detour: legacyOptions.download_detour } : {}) });
                config.experimental = config.experimental && typeof config.experimental === 'object' ? config.experimental : {};
                config.experimental.cache_file = config.experimental.cache_file && typeof config.experimental.cache_file === 'object' ? config.experimental.cache_file : {};
                config.experimental.cache_file.enabled ??= true;
            }
            route.rule_set = ruleSet;
            return tag;
        };
        const 迁移规则集字段 = rule => {
            if (!rule || typeof rule !== 'object' || Array.isArray(rule))
                return rule;
            if (rule.type === 'logical' && Array.isArray(rule.rules)) {
                rule.rules = rule.rules.map(迁移规则集字段);
                return rule;
            }
            const tags = [];
            for (const geoip of 数组化(rule.geoip)) {
                if (typeof geoip !== 'string')
                    continue;
                if (geoip.toLowerCase() === 'private')
                    rule.ip_is_private = true;
                else
                    tags.push(添加规则集('geoip', geoip));
            }
            for (const sourceGeoip of 数组化(rule.source_geoip)) {
                if (typeof sourceGeoip !== 'string')
                    continue;
                tags.push(添加规则集('geoip', sourceGeoip));
                rule.rule_set_ip_cidr_match_source = true;
            }
            for (const geosite of 数组化(rule.geosite))
                if (typeof geosite === 'string')
                    tags.push(添加规则集('geosite', geosite));
            if (tags.length)
                rule.rule_set = [...new Set([...数组化(rule.rule_set), ...tags].filter(Boolean))];
            delete rule.geoip;
            delete rule.source_geoip;
            delete rule.geosite;
            return rule;
        };
        const 迁移DNS规则 = (rule, rcodeServerMap) => {
            rule = 迁移规则集字段(rule);
            if (!rule || typeof rule !== 'object' || Array.isArray(rule))
                return rule;
            if (rule.type === 'logical' && Array.isArray(rule.rules)) {
                rule.rules = rule.rules.map(childRule => 迁移DNS规则(childRule, rcodeServerMap));
                return rule;
            }
            const serverTag = 获取DNS规则服务器(rule);
            if (serverTag && rcodeServerMap.has(serverTag)) {
                for (const key of ['server', 'strategy', 'disable_cache', 'rewrite_ttl', 'client_subnet', 'timeout'])
                    delete rule[key];
                rule.action = 'predefined';
                rule.rcode = rcodeServerMap.get(serverTag);
            }
            else if (serverTag && !rule.action)
                rule.action = 'route';
            return rule;
        };
        if (Array.isArray(config.inbounds)) {
            for (const inbound of config.inbounds) {
                if (!inbound || typeof inbound !== 'object' || inbound.type !== 'tun')
                    continue;
                for (const migration of [
                    { targetKey: 'address', sourceKeys: ['inet4_address', 'inet6_address'] },
                    { targetKey: 'route_address', sourceKeys: ['inet4_route_address', 'inet6_route_address'] },
                    { targetKey: 'route_exclude_address', sourceKeys: ['inet4_route_exclude_address', 'inet6_route_exclude_address'] }
                ]) {
                    const values = 数组化(inbound[migration.targetKey]);
                    for (const sourceKey of migration.sourceKeys)
                        values.push(...数组化(inbound[sourceKey]));
                    if (values.length)
                        inbound[migration.targetKey] = [...new Set(values)];
                    for (const sourceKey of migration.sourceKeys)
                        delete inbound[sourceKey];
                }
                if (inbound.tag) {
                    const addedRules = [];
                    if (inbound.domain_strategy)
                        addedRules.push({ inbound: inbound.tag, action: 'resolve', strategy: inbound.domain_strategy });
                    if (inbound.sniff) {
                        const sniffRule = { inbound: inbound.tag, action: 'sniff' };
                        if (inbound.sniff_timeout)
                            sniffRule.timeout = inbound.sniff_timeout;
                        addedRules.push(sniffRule);
                    }
                    if (addedRules.length) {
                        const route = 确保Route();
                        route.rules = [...addedRules, ...数组化(route.rules)];
                    }
                }
                delete inbound.sniff;
                delete inbound.sniff_timeout;
                delete inbound.domain_strategy;
            }
        }
        if (config?.route && typeof config.route === 'object' && Array.isArray(config.route.rules)) {
            const 修补路由规则 = rule => {
                rule = 迁移规则集字段(rule);
                if (rule?.type === 'logical' && Array.isArray(rule.rules))
                    rule.rules = rule.rules.map(修补路由规则);
                else if (rule && typeof rule === 'object' && !Array.isArray(rule) && rule.outbound && !rule.action)
                    rule.action = 'route';
                return rule;
            };
            config.route.rules = config.route.rules.map(修补路由规则);
        }
        const dns = config?.dns;
        if (dns && typeof dns === 'object') {
            const legacyFakeIP = dns.fakeip && typeof dns.fakeip === 'object' ? dns.fakeip : null;
            const rcodeServerMap = new Map();
            const DNS地址协议类型 = { 'tcp:': 'tcp', 'udp:': 'udp', 'tls:': 'tls', 'quic:': 'quic', 'https:': 'https', 'h3:': 'h3' };
            const RCode映射 = { success: 'NOERROR', format_error: 'FORMERR', server_failure: 'SERVFAIL', name_error: 'NXDOMAIN', not_implemented: 'NOTIMP', refused: 'REFUSED' };
            let hasFakeIPServer = false;
            if (Array.isArray(dns.servers)) {
                const migratedServers = [];
                for (const originalServer of dns.servers) {
                    if (!originalServer || typeof originalServer !== 'object' || Array.isArray(originalServer)) {
                        migratedServers.push(originalServer);
                        continue;
                    }
                    const server = { ...originalServer };
                    let parsedAddress = null, parsedRCode = '', rawAddress = typeof server.address === 'string' ? server.address.trim() : '';
                    if (rawAddress) {
                        const lowerAddress = rawAddress.toLowerCase();
                        if (lowerAddress === 'fakeip')
                            parsedAddress = { type: 'fakeip' };
                        else if (lowerAddress === 'local')
                            parsedAddress = { type: 'local' };
                        else if (lowerAddress.startsWith('rcode://')) {
                            parsedAddress = { type: 'rcode' };
                            parsedRCode = rawAddress.slice('rcode://'.length).toLowerCase();
                        }
                        else if (lowerAddress.startsWith('dhcp://')) {
                            const dhcpInterface = rawAddress.slice('dhcp://'.length);
                            parsedAddress = dhcpInterface && dhcpInterface.toLowerCase() !== 'auto' ? { type: 'dhcp', interface: dhcpInterface } : { type: 'dhcp' };
                        }
                        else {
                            try {
                                const addressURL = new URL(rawAddress);
                                const type = DNS地址协议类型[addressURL.protocol.toLowerCase()];
                                if (type) {
                                    const parsedServer = addressURL.hostname?.startsWith('[') && addressURL.hostname.endsWith(']') ? addressURL.hostname.slice(1, -1) : addressURL.hostname;
                                    parsedAddress = {
                                        type,
                                        server: parsedServer || addressURL.host || rawAddress,
                                        ...(addressURL.port ? { server_port: Number(addressURL.port) } : {}),
                                        ...((type === 'https' || type === 'h3') && addressURL.pathname && addressURL.pathname !== '/dns-query' ? { path: addressURL.pathname } : {})
                                    };
                                }
                            }
                            catch (_) { }
                            if (!parsedAddress)
                                parsedAddress = { type: 'udp', server: rawAddress };
                        }
                    }
                    if (parsedAddress?.type === 'rcode') {
                        const rcode = RCode映射[parsedRCode] || 'NOERROR';
                        if (typeof server.tag === 'string' && server.tag) {
                            rcodeServerMap.set(server.tag, rcode);
                            rcodeServerMap.set(server.tag.startsWith('dns_') ? server.tag.slice(4) : `dns_${server.tag}`, rcode);
                        }
                        continue;
                    }
                    if (parsedAddress) {
                        delete server.address;
                        Object.assign(server, parsedAddress);
                    }
                    if (server.address_resolver !== undefined && server.domain_resolver === undefined)
                        server.domain_resolver = server.address_resolver;
                    if (server.address_strategy !== undefined && server.domain_strategy === undefined)
                        server.domain_strategy = server.address_strategy;
                    delete server.address_resolver;
                    delete server.address_strategy;
                    if (server.detour === 'DIRECT')
                        delete server.detour;
                    if (server.type === 'fakeip') {
                        hasFakeIPServer = true;
                        if (legacyFakeIP) {
                            for (const key of ['inet4_range', 'inet6_range']) {
                                if (legacyFakeIP[key] !== undefined && server[key] === undefined)
                                    server[key] = legacyFakeIP[key];
                            }
                        }
                    }
                    migratedServers.push(server);
                }
                dns.servers = migratedServers;
            }
            if (legacyFakeIP && !hasFakeIPServer && legacyFakeIP.enabled !== false) {
                const fakeIPServer = { type: 'fakeip', tag: 'fakeip' };
                for (const rule of Array.isArray(dns.rules) ? dns.rules : []) {
                    const serverTag = 获取DNS规则服务器(rule);
                    if (serverTag && serverTag.toLowerCase().includes('fakeip')) {
                        fakeIPServer.tag = serverTag;
                        break;
                    }
                }
                for (const key of ['inet4_range', 'inet6_range']) {
                    if (legacyFakeIP[key] !== undefined)
                        fakeIPServer[key] = legacyFakeIP[key];
                }
                if (Array.isArray(dns.servers))
                    dns.servers.push(fakeIPServer);
                else
                    dns.servers = [fakeIPServer];
            }
            if (Array.isArray(dns.rules)) {
                const migratedRules = [];
                for (const rule of dns.rules) {
                    const serverTag = 获取DNS规则服务器(rule);
                    const outbound = 数组化(rule?.outbound);
                    const DNS路由选项字段 = new Set(['outbound', 'server', 'action', 'strategy', 'disable_cache', 'rewrite_ttl', 'client_subnet', 'timeout']);
                    const isOutboundAnyDNSRule = rule && typeof rule === 'object' && !Array.isArray(rule) && rule.type !== 'logical'
                        && serverTag && outbound.includes('any') && Object.keys(rule).every(key => DNS路由选项字段.has(key));
                    if (isOutboundAnyDNSRule) {
                        const route = 确保Route();
                        if (route.default_domain_resolver === undefined) {
                            const resolver = { server: serverTag };
                            for (const key of ['strategy', 'disable_cache', 'rewrite_ttl', 'client_subnet', 'timeout']) {
                                if (rule[key] !== undefined)
                                    resolver[key] = rule[key];
                            }
                            route.default_domain_resolver = Object.keys(resolver).length === 1 ? resolver.server : resolver;
                        }
                        continue;
                    }
                    migratedRules.push(迁移DNS规则(rule, rcodeServerMap));
                }
                dns.rules = migratedRules;
            }
            delete dns.fakeip;
            delete dns.independent_cache;
        }
        if (config?.route && typeof config.route === 'object') {
            delete config.route.geoip;
            delete config.route.geosite;
        }
        if (config?.ntp?.detour === 'DIRECT')
            delete config.ntp.detour;
        if (Array.isArray(config.outbounds)) {
            const outboundTags = new Set(config.outbounds.map(outbound => outbound?.tag).filter(Boolean));
            const 引用REJECT = value => value === 'REJECT' || (value && typeof value === 'object' && (Array.isArray(value) ? value.some(引用REJECT) : Object.values(value).some(引用REJECT)));
            if (!outboundTags.has('REJECT') && 引用REJECT({ outbounds: config.outbounds, route: config.route }))
                config.outbounds.push({ type: 'block', tag: 'REJECT' });
        }
        if (uuid) {
            config.outbounds?.forEach(outbound => {
                if ((outbound.uuid && outbound.uuid === uuid) || (outbound.password && outbound.password === uuid)) {
                    if (!outbound.tls) {
                        outbound.tls = { enabled: true };
                    }
                    if (fingerprint) {
                        outbound.tls.utls = {
                            enabled: true,
                            fingerprint: fingerprint
                        };
                    }
                    if (ECH启用) {
                        outbound.tls.ech = {
                            enabled: true,
                            query_server_name: ECH_SNI,
                        };
                    }
                }
            });
        }
        return JSON.stringify(config, null, 2);
    }
    catch (e) {
        console.error("Singbox热补丁执行失败:", e);
        try {
            return JSON.stringify(JSON.parse(sb_json_text), null, 2);
        }
        catch {
            return String(SingBox_原始订阅内容 || '');
        }
    }
};
  },
  (runtime) => {
runtime.patchSurge = function Surge订阅配置文件热补丁(content, url, config_JSON) {
    const 每行内容 = content.includes('\r\n') ? content.split('\r\n') : content.split('\n');
    const 完整节点路径 = config_JSON.随机路径 ? runtime.随机路径(config_JSON.完整节点路径) : config_JSON.完整节点路径;
    let 输出内容 = "";
    for (let x of 每行内容) {
        if (x.includes('= tro' + 'jan,') && !x.includes('ws=true') && !x.includes('ws-path=')) {
            const sniPart = x.split("sni=")[1];
            if (sniPart) {
                const host = sniPart.split(",")[0];
                const 备改内容 = `sni=${host}, skip-cert-verify=${config_JSON.跳过证书验证}`;
                const 正确内容 = `sni=${host}, skip-cert-verify=${config_JSON.跳过证书验证}, ws=true, ws-path=${完整节点路径.replace(/,/g, '%2C')}, ws-headers=Host:"${host}"`;
                输出内容 += x.replaceAll(备改内容, 正确内容).replace("[", "").replace("]", "") + '\n';
                continue;
            }
        }
        输出内容 += x + '\n';
    }
    输出内容 = `#!MANAGED-CONFIG ${url} interval=${config_JSON.优选订阅生成.SUBUpdateTime * 60 * 60} strict=false` + 输出内容.substring(输出内容.indexOf('\n'));
    return 输出内容;
};
  },
  (runtime) => {
runtime.fetchSubscriptionSource = async function 获取优选订阅生成器数据(优选订阅生成器HOST, uid = "000000", strict = false) {
    const safeDecode = (val) => { try { return decodeURIComponent(val); } catch { return val; } };
    let 优选IP = [], 其他节点LINK = '', 格式化HOST = 优选订阅生成器HOST.replace(/^sub:\/\//i, 'https://').split('#')[0].split('?')[0];
    if (!/^https?:\/\//i.test(格式化HOST))
        格式化HOST = `https://${格式化HOST}`;
    try {
        const url = new URL(格式化HOST);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || (runtime.isPublicHost && !runtime.isPublicHost(url.hostname))) {
            throw new Error('需要公共 HTTP/HTTPS 地址');
        }
        格式化HOST = url.origin;
    }
    catch (error) {
        if (strict) throw new Error('订阅生成器响应无效或不兼容 Prometheus 请求');
        优选IP.push(`127.0.0.1:1234#${优选订阅生成器HOST}优选订阅生成器格式化异常:${error.message}`);
        return [优选IP, 其他节点LINK];
    }
    const 优选订阅生成器URL = `${格式化HOST}/sub?host=example.com&uuid=00000000-0000-4000-8000-000000000000`;
    try {
        const response = await fetch(优选订阅生成器URL, {
            headers: { 'User-Agent': runtime.汇聚订阅_UA + ' Uid/0x' + uid + ' Version/' + runtime.protocolVersion },
            signal: AbortSignal.timeout(8000),
            redirect: 'manual'
        });
        if (!response.ok) {
            if (strict) throw new Error('订阅生成器请求失败');
            优选IP.push(`127.0.0.1:1234#${优选订阅生成器HOST}优选订阅生成器异常:${response.statusText}`);
            return [优选IP, 其他节点LINK];
        }
        const rawB64 = (await response.text()).replace(/\s+/g, '');
        const decodedBytes = Uint8Array.from(atob(rawB64), c => c.charCodeAt(0));
        const 优选订阅生成器返回订阅内容 = runtime.textDecoder.decode(decodedBytes);
        const 订阅行列表 = 优选订阅生成器返回订阅内容.includes('\r\n')
            ? 优选订阅生成器返回订阅内容.split('\r\n')
            : 优选订阅生成器返回订阅内容.split('\n');
        for (const 行内容 of 订阅行列表) {
            if (!行内容.trim())
                continue;
            if (行内容.includes('00000000-0000-4000-8000-000000000000') && 行内容.includes('example.com')) {
                const 地址匹配 = 行内容.match(/:\/\/[^@]+@([^?]+)/);
                if (地址匹配) {
                    let 地址端口 = 地址匹配[1], 备注 = '';
                    const 备注匹配 = 行内容.match(/#(.+)$/);
                    if (备注匹配)
                        备注 = '#' + safeDecode(备注匹配[1]);
                    优选IP.push(地址端口 + 备注);
                }
            }
            else if (!strict || /^[a-z][a-z0-9+.-]*:\/\//i.test(行内容.trim())) {
                其他节点LINK += 行内容 + '\n';
            }
        }
    }
    catch (error) {
        if (strict) throw new Error('订阅生成器响应无效或不兼容 Prometheus 请求');
        优选IP.push(`127.0.0.1:1234#${优选订阅生成器HOST}优选订阅生成器异常:${error.message}`);
    }
    if (strict && !优选IP.length && !其他节点LINK.trim()) throw new Error('订阅生成器没有返回有效节点');
    return [优选IP, 其他节点LINK];
};
  },
  (runtime) => {
runtime.fetchAddressSources = async function 请求优选API(urls, 默认端口 = '443', uid = "000000", 超时时间 = 3000) {
    if (!urls?.length)
        return [[], [], [], []];
    const safeDecode = (val) => { try { return decodeURIComponent(val); } catch { return val; } };
    const results = new Set(), 反代IP池 = new Set();
    let 订阅链接响应的明文LINK内容 = '', 需要订阅转换订阅URLs = [];
    await Promise.allSettled(urls.map(async (url) => {
        const hashIndex = url.indexOf('#');
        const urlWithoutHash = hashIndex > -1 ? url.substring(0, hashIndex) : url;
        const API备注名 = hashIndex > -1 ? safeDecode(url.substring(hashIndex + 1)) : null;
        const 优选IP作为反代IP = url.toLowerCase().includes('proxyip=true');
        if (urlWithoutHash.toLowerCase().startsWith('sub://')) {
            try {
                const [优选IP, 其他节点LINK] = await runtime.fetchSubscriptionSource(urlWithoutHash, uid, true);
                if (API备注名) {
                    for (const ip of 优选IP) {
                        const 处理后IP = ip.includes('#')
                            ? `${ip} [${API备注名}]`
                            : `${ip}#[${API备注名}]`;
                        results.add(处理后IP);
                        if (优选IP作为反代IP)
                            反代IP池.add(ip.split('#')[0]);
                    }
                }
                else {
                    for (const ip of 优选IP) {
                        results.add(ip);
                        if (优选IP作为反代IP)
                            反代IP池.add(ip.split('#')[0]);
                    }
                }
                if (其他节点LINK && typeof 其他节点LINK === 'string' && API备注名) {
                    const 处理后LINK内容 = 其他节点LINK.replace(/([a-z][a-z0-9+\-.]*:\/\/[^\r\n]*?)(\r?\n|$)/gi, (match, link, lineEnd) => {
                        const 完整链接 = link.includes('#')
                            ? `${link}${encodeURIComponent(` [${API备注名}]`)}`
                            : `${link}#${encodeURIComponent(`[${API备注名}]`)}`;
                        return `${完整链接}${lineEnd}`;
                    });
                    订阅链接响应的明文LINK内容 += 处理后LINK内容;
                }
                else if (其他节点LINK && typeof 其他节点LINK === 'string') {
                    订阅链接响应的明文LINK内容 += 其他节点LINK;
                }
            }
            catch (e) { }
            return;
        }
        try {
            const parsedSource = new URL(urlWithoutHash);
            if (!['https:', 'http:'].includes(parsedSource.protocol) || parsedSource.username || parsedSource.password || (runtime.isPublicHost && !runtime.isPublicHost(parsedSource.hostname))) {
                return;
            }
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 超时时间);
            let response, buffer;
            try {
                response = await fetch(urlWithoutHash, { signal: controller.signal, redirect: 'manual', headers: { 'User-Agent': runtime.汇聚订阅_UA + ' Uid/0x' + uid + ' Version/' + runtime.protocolVersion } });
                if (!response.ok)
                    return;
                buffer = await response.arrayBuffer();
            }
            finally {
                clearTimeout(timeoutId);
            }
            let text = '';
            try {
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                const charset = contentType.match(/charset=([^\s;]+)/i)?.[1]?.toLowerCase() || '';
                let decoders = ['utf-8', 'gb2312'];
                if (charset.includes('gb') || charset.includes('gbk') || charset.includes('gb2312')) {
                    decoders = ['gb2312', 'utf-8'];
                }
                let decodeSuccess = false;
                for (const decoder of decoders) {
                    try {
                        const decoded = new TextDecoder(decoder).decode(buffer);
                        if (decoded && decoded.length > 0 && !decoded.includes('\ufffd')) {
                            text = decoded;
                            decodeSuccess = true;
                            break;
                        }
                        else if (decoded && decoded.length > 0) {
                            continue;
                        }
                    }
                    catch (e) {
                        continue;
                    }
                }
                if (!decodeSuccess) {
                    text = new TextDecoder('utf-8').decode(buffer);
                }
                if (!text || text.trim().length === 0) {
                    return;
                }
            }
            catch (e) {
                console.error('Failed to decode response:', e);
                return;
            }
            let 预处理订阅明文内容 = text;
            const cleanText = typeof text === 'string' ? text.replace(/\s/g, '') : '';
            if (cleanText.length > 0 && cleanText.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(cleanText)) {
                try {
                    const bytes = Uint8Array.from(atob(cleanText), c => c.charCodeAt(0));
                    预处理订阅明文内容 = new TextDecoder('utf-8').decode(bytes);
                }
                catch { }
            }
            if (预处理订阅明文内容.split('#')[0].includes('://')) {
                if (API备注名) {
                    const 处理后LINK内容 = 预处理订阅明文内容.replace(/([a-z][a-z0-9+\-.]*:\/\/[^\r\n]*?)(\r?\n|$)/gi, (match, link, lineEnd) => {
                        const 完整链接 = link.includes('#')
                            ? `${link}${encodeURIComponent(` [${API备注名}]`)}`
                            : `${link}#${encodeURIComponent(`[${API备注名}]`)}`;
                        return `${完整链接}${lineEnd}`;
                    });
                    订阅链接响应的明文LINK内容 += 处理后LINK内容 + '\n';
                }
                else {
                    订阅链接响应的明文LINK内容 += 预处理订阅明文内容 + '\n';
                }
                return;
            }
            const lines = text.trim().split('\n').map(l => l.trim()).filter(l => l);
            const isCSV = lines.length > 1 && lines[0].includes(',');
            const IPV6_PATTERN = /^[^\[\]]*:[^\[\]]*:[^\[\]]/;
            const parsedUrl = new URL(urlWithoutHash);
            if (!isCSV) {
                lines.forEach(line => {
                    const lineHashIndex = line.indexOf('#');
                    const [rawHostPart, remark] = lineHashIndex > -1 ? [line.substring(0, lineHashIndex), line.substring(lineHashIndex)] : [line, ''];
                    let hostPart = rawHostPart;
                    let hasPort = false;
                    if (hostPart.startsWith('[')) {
                        hasPort = /\]:(\d+)$/.test(hostPart);
                    }
                    else if (IPV6_PATTERN.test(hostPart)) {
                        hostPart = `[${hostPart}]`;
                    }
                    else {
                        const colonIndex = hostPart.lastIndexOf(':');
                        hasPort = colonIndex > -1 && /^\d+$/.test(hostPart.substring(colonIndex + 1));
                    }
                    const port = parsedUrl.searchParams.get('port') || 默认端口;
                    const ipItem = hasPort ? line : `${hostPart}:${port}${remark}`;
                    if (API备注名) {
                        const 处理后IP = ipItem.includes('#')
                            ? `${ipItem} [${API备注名}]`
                            : `${ipItem}#[${API备注名}]`;
                        results.add(处理后IP);
                    }
                    else {
                        results.add(ipItem);
                    }
                    if (优选IP作为反代IP)
                        反代IP池.add(ipItem.split('#')[0]);
                });
            }
            else {
                const headers = lines[0].split(',').map(h => h.trim());
                const dataLines = lines.slice(1);
                if (headers.includes('IP地址') && headers.includes('端口') && headers.includes('数据中心')) {
                    const ipIdx = headers.indexOf('IP地址'), portIdx = headers.indexOf('端口');
                    const remarkIdx = headers.indexOf('国家') > -1 ? headers.indexOf('国家') :
                        headers.indexOf('城市') > -1 ? headers.indexOf('城市') : headers.indexOf('数据中心');
                    const tlsIdx = headers.indexOf('TLS');
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        if (tlsIdx !== -1 && cols[tlsIdx]?.toLowerCase() !== 'true')
                            return;
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        const ipItem = `${wrappedIP}:${cols[portIdx]}#${cols[remarkIdx]}`;
                        if (API备注名) {
                            const 处理后IP = `${ipItem} [${API备注名}]`;
                            results.add(处理后IP);
                        }
                        else {
                            results.add(ipItem);
                        }
                        if (优选IP作为反代IP)
                            反代IP池.add(`${wrappedIP}:${cols[portIdx]}`);
                    });
                }
                else if (headers.some(h => h.includes('IP')) && headers.some(h => h.includes('延迟')) && headers.some(h => h.includes('下载速度'))) {
                    const ipIdx = headers.findIndex(h => h.includes('IP'));
                    const delayIdx = headers.findIndex(h => h.includes('延迟'));
                    const speedIdx = headers.findIndex(h => h.includes('下载速度'));
                    const port = parsedUrl.searchParams.get('port') || 默认端口;
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        const ipItem = `${wrappedIP}:${port}#CF优选 ${cols[delayIdx]}ms ${cols[speedIdx]}MB/s`;
                        if (API备注名) {
                            const 处理后IP = `${ipItem} [${API备注名}]`;
                            results.add(处理后IP);
                        }
                        else {
                            results.add(ipItem);
                        }
                        if (优选IP作为反代IP)
                            反代IP池.add(`${wrappedIP}:${port}`);
                    });
                }
            }
        }
        catch (e) { }
    }));
    const LINK数组 = 订阅链接响应的明文LINK内容.trim() ? [...new Set(订阅链接响应的明文LINK内容.split(/\r?\n/).filter(line => line.trim() !== ''))] : [];
    return [Array.from(results), LINK数组, 需要订阅转换订阅URLs, Array.from(反代IP池)];
};
  }
];
