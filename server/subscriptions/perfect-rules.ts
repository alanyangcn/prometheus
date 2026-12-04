// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.

export interface PerfectRulesClashConfig {
  ECH?: boolean;
  HOSTS?: string[];
  ECHConfig?: {
    SNI?: string | null;
    DNS?: string;
  };
  订阅转换配置?: {
    SUBLIST?: boolean;
  };
}

interface RegionDef {
  name: string;
  pattern: RegExp;
}

const INFO_NODE_FILTER =
  /官网|流量|剩余|到期|过期|套餐|订阅|重置|traffic|expire|expired|subscription|reset|official|website/i;

const REGION_DEFS: RegionDef[] = [
  // 6 个核心独立国家/地区（url-test 自动测速）
  {
    name: '🇭🇰 香港节点 [系统]',
    pattern: /(?:🇭🇰|香港|港|\bHK\b|\bHKG\b|Hong[ -]?Kong)/i,
  },
  {
    name: '🇹🇼 台湾节点 [系统]',
    pattern: /(?:🇹🇼|台湾|台|\bTW\b|\bTWN\b|Taiwan|Taipei)/i,
  },
  {
    name: '🇯🇵 日本节点 [系统]',
    pattern: /(?:🇯🇵|日本|日|\bJP\b|\bJPN\b|Japan|Tokyo|Osaka)/i,
  },
  {
    name: '🇰🇷 韩国节点 [系统]',
    pattern: /(?:🇰🇷|韩国|韩|\bKR\b|\bKOR\b|Korea|Seoul)/i,
  },
  {
    name: '🇸🇬 新加坡节点 [系统]',
    pattern: /(?:🇸🇬|新加坡|新国|狮城|\bSG\b|\bSGP\b|Singapore)/i,
  },
  {
    name: '🇺🇸 美国节点 [系统]',
    pattern:
      /(?:🇺🇸|美国|美|\bUS\b|\bUSA\b|United[ -]?States|America|Los[ -]?Angeles|New[ -]?York|San[ -]?Francisco|Seattle|Silicon|Dallas|Chicago)/i,
  },
];

const CONTINENT_DEFS: RegionDef[] = [
  {
    name: '🇪🇺 欧洲地区 [系统]',
    pattern:
      /(?:🇪🇺|🇬🇧|🇩🇪|🇳🇱|🇫🇷|🇹🇷|🇷🇺|🇵🇱|🇸🇪|🇫🇮|🇦🇹|🇱🇻|🇱🇹|🇮🇹|🇧🇬|🇮🇪|🇲🇩|🇨🇭|🇪🇸|🇷🇴|🇨🇿|🇲🇰|🇷🇸|🇭🇺|🇪🇪|🇧🇪|🇺🇦|🇳🇴|🇩🇰|🇵🇹|🇬🇷|🇱🇺|🇸🇰|🇭🇷|🇸🇮|🇮🇸|🇨🇾|🇧🇾|🇦🇱|🇧🇦|🇲🇪|🇲🇹|🇲🇨|🇱🇮|🇦🇩|🇮🇲|🇬🇱|英国|德国|荷兰|法国|土耳其|俄罗斯|波兰|瑞典|芬兰|奥地利|拉脱维亚|立陶宛|意大利|保加利亚|爱尔兰|摩尔多瓦|瑞士|西班牙|罗马尼亚|捷克|北马其顿|塞尔维亚|匈牙利|爱沙尼亚|比利时|乌克兰|挪威|丹麦|葡萄牙|希腊|卢森堡|斯洛伐克|克罗地亚|斯洛文尼亚|冰岛|塞浦路斯|白俄罗斯|阿尔巴尼亚|波黑|黑山|马耳他|摩纳哥|列支敦士登|安道尔|马恩岛|格陵兰|\b(?:GB|UK|GBR|DE|DEU|NL|NLD|FR|FRA|TR|TUR|RU|PL|SE|FI|AT|LV|LT|IT|BG|IE|MD|CH|ES|RO|CZ|MK|RS|HU|EE|BE|UA|NO|DK|PT|GR|LU|SK|HR|SI|IS|CY|BY|AL|BA|ME|MT|MC|LI|AD|IM|GL)\b|Britain|London|Germany|Frankfurt|Netherlands|Amsterdam|France|Paris|Turkey|Istanbul|Russia|Poland|Sweden|Finland|Austria|Latvia|Lithuania|Italy|Bulgaria|Ireland|Moldova|Switzerland|Spain|Romania|Czech|Macedonia|Serbia|Hungary|Estonia|Belgium|Ukraine|Norway|Denmark|Portugal|Greece|Luxembourg)/i,
  },
  {
    name: '🌏 亚太地区 [系统]',
    pattern:
      /(?:🇮🇳|🇦🇺|🇳🇿|🇹🇭|🇻🇳|🇲🇾|🇵🇭|🇮🇩|🇰🇿|🇦🇲|🇮🇱|🇮🇷|🇦🇪|🇧🇩|🇵🇰|🇶🇦|🇸🇦|🇬🇪|🇦🇿|🇺🇿|🇰🇭|🇲🇲|🇱🇰|🇳🇵|🇲🇳|🇲🇴|🇰🇬|🇹🇯|🇹🇲|🇧🇭|🇰🇼|🇴🇲|🇯🇴|🇱🇧|🇮🇶|🇸🇾|🇵🇸|🇹🇱|印度|澳大利亚|澳洲|新西兰|泰国|越南|马来西亚|马来|菲律宾|印尼|印度尼西亚|哈萨克斯坦|亚美尼亚|以色列|伊朗|阿联酋|迪拜|孟加拉|巴基斯坦|卡塔尔|沙特|格鲁吉亚|阿塞拜疆|乌兹别克斯坦|吉尔吉斯斯坦|塔吉克斯坦|土库曼斯坦|柬埔寨|缅甸|斯里兰卡|尼泊尔|蒙古|澳门|巴林|科威特|阿曼|约旦|黎巴嫩|伊拉克|叙利亚|巴勒斯坦|东帝汶|\b(?:IN|IND|AU|AUS|NZ|TH|VN|MY|PH|ID|KZ|AM|IL|IR|AE|BD|PK|QA|SA|GE|AZ|UZ|KG|TJ|TM|KH|MM|LK|NP|MN|MO|BH|KW|OM|JO|LB|IQ|SY|PS|TL)\b|India|Mumbai|Australia|Sydney|Melbourne|Thailand|Vietnam|Malaysia|Philippines|Indonesia|Kazakhstan|Armenia|Israel|Iran|Dubai|Bangladesh|New[ -]?Zealand|Pakistan|Qatar|Saudi|Georgia|Azerbaijan)/i,
  },
  {
    name: '🌎 美洲地区 [系统]',
    pattern:
      /(?:🇨🇦|🇧🇷|🇲🇽|🇨🇱|🇦🇷|🇨🇴|🇵🇪|🇩🇴|🇵🇦|🇨🇷|🇺🇾|🇪🇨|🇻🇪|🇵🇾|🇧🇴|🇬🇹|🇭🇳|🇸🇻|🇳🇮|🇯🇲|🇧🇸|🇵🇷|🇧🇿|🇨🇼|🇹🇹|🇻🇬|加拿大|巴西|墨西哥|智利|阿根廷|哥伦比亚|秘鲁|多米尼加|巴拿马|哥斯达黎加|乌拉圭|厄瓜多尔|委内瑞拉|巴拉圭|玻利维亚|危地马拉|洪都拉斯|萨尔瓦多|尼加拉瓜|牙买加|巴哈马|波多黎各|伯利兹|库拉索|特立尼达|维尔京|\b(?:CA|CAN|BR|MX|CL|AR|CO|PE|DO|PA|CR|UY|EC|VE|PY|BO|GT|HN|SV|NI|JM|BS|PR|BZ|CW|TT|VG)\b|Canada|Toronto|Vancouver|Montreal|Brazil|Mexico|Chile|Argentina|Colombia|Peru|Dominican|Panama)/i,
  },
];

const SELECT_ONLY_REGIONS = new Set<string>([
  '🇪🇺 欧洲地区 [系统]',
  '🌏 亚太地区 [系统]',
  '🌎 美洲地区 [系统]',
  '🌍 其他地区 [系统]',
]);

const OTHER_REGION_GROUP = '🌍 其他地区 [系统]';
const AUTO_SELECT_GROUP = '♻️ 自动选择 [系统]';
const ALL_NODES_GROUP = '🌐 全部节点 [系统]';
const DEFAULT_PROXY_GROUP = '🚀 默认代理 [自选]';
const TEST_URL = 'https://www.gstatic.com/generate_204';
const RULE_BASE_URL =
  'https://cdn.jsdelivr.net/gh/n0de-sudo/Perfect-Rules@main/Clash/rules';

const RULE_PROVIDERS = [
  ['software', 'software.yaml'],
  ['ads', 'ads.yaml'],
  ['ai', 'ai.yaml'],
  ['youtube', 'youtube.yaml'],
  ['crypto', 'crypto.yaml'],
  ['disney', 'disney.yaml'],
  ['apple', 'apple.yaml'],
  ['google', 'google.yaml'],
  ['github', 'github.yaml'],
] as const;

function yamlQuote(value: string): string {
  return JSON.stringify(value);
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

/**
 * Extract the raw `proxies:` section (keeping every patched node intact)
 * and parse every node name (supports both flow-style and block-style items).
 */
export function extractProxiesSection(clashYaml: string): {
  proxiesBlock: string;
  proxyNames: string[];
} | null {
  const lines = clashYaml.replace(/\r\n/g, '\n').split('\n');
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^proxies:\s*(?:#.*)?$/.test(lines[i])) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return null;

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (/^[a-zA-Z0-9_-]+:\s*/.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  const sectionLines = lines.slice(startIdx, endIdx);
  while (sectionLines.length > 1 && !sectionLines[sectionLines.length - 1].trim()) {
    sectionLines.pop();
  }

  const proxyNames: string[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < sectionLines.length; i++) {
    const line = sectionLines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    let name: string | null = null;
    if (/^-\s*\{/.test(trimmed)) {
      // Flow-style node: - {name: "...", type: ...}
      const quotedDouble = trimmed.match(/\bname\s*:\s*"((?:\\.|[^"\\])*)"/);
      const quotedSingle = !quotedDouble
        ? trimmed.match(/\bname\s*:\s*'((?:''|[^'])*)'/)
        : null;
      const unquoted =
        !quotedDouble && !quotedSingle
          ? trimmed.match(/\bname\s*:\s*([^,}]+)/)
          : null;

      if (quotedDouble) name = unquoteYamlScalar(`"${quotedDouble[1]}"`);
      else if (quotedSingle) name = unquoteYamlScalar(`'${quotedSingle[1]}'`);
      else if (unquoted) name = unquoted[1].trim();
    } else if (/^-\s+name\s*:/.test(trimmed)) {
      // Block-style node: - name: ...
      const rawVal = trimmed.replace(/^-\s+name\s*:/, '').trim();
      if (rawVal) name = unquoteYamlScalar(rawVal);
    }

    if (name && !seen.has(name)) {
      seen.add(name);
      proxyNames.push(name);
    }
  }

  if (proxyNames.length === 0) return null;
  return {
    proxiesBlock: sectionLines.join('\n'),
    proxyNames,
  };
}

function buildSelectOptions(
  preferred: string[],
  availableSystemGroups: string[],
  includeDefaultProxy: boolean,
): string[] {
  const valid = new Set<string>([
    ...availableSystemGroups,
    'DIRECT',
    ...(includeDefaultProxy ? [DEFAULT_PROXY_GROUP] : []),
  ]);
  const out: string[] = [];
  for (const item of [...preferred, ...availableSystemGroups, 'DIRECT']) {
    if (valid.has(item) && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

function renderProxyGroup(group: {
  name: string;
  type: 'select' | 'url-test';
  proxies: string[];
  url?: string;
  interval?: number;
  tolerance?: number;
  lazy?: boolean;
}): string {
  const lines = [
    `  - name: ${yamlQuote(group.name)}`,
    `    type: ${group.type}`,
    `    proxies:`,
    ...group.proxies.map((p) => `      - ${p === 'DIRECT' || p === 'REJECT' ? p : yamlQuote(p)}`),
  ];
  if (group.url) lines.push(`    url: ${yamlQuote(group.url)}`);
  if (group.interval !== undefined) lines.push(`    interval: ${group.interval}`);
  if (group.tolerance !== undefined) lines.push(`    tolerance: ${group.tolerance}`);
  if (group.lazy !== undefined) lines.push(`    lazy: ${group.lazy}`);
  return lines.join('\n');
}

/**
 * Rebuilds a Clash / Mihomo YAML subscription using Perfect-Rules 3.0 routing,
 * preserving the already-patched `proxies:` list and ECH `nameserver-policy`.
 */
export function applyPerfectRulesClash(
  clashYaml: string,
  config: PerfectRulesClashConfig = {},
): string {
  if (config?.订阅转换配置?.SUBLIST) {
    return clashYaml;
  }

  const extracted = extractProxiesSection(clashYaml);
  if (!extracted) {
    return clashYaml;
  }

  const { proxiesBlock, proxyNames } = extracted;
  const usableNames = proxyNames.filter((n) => !INFO_NODE_FILTER.test(n));
  const poolNames = usableNames.length > 0 ? usableNames : proxyNames;

  // Partition nodes into 14 popular countries + 3 continent buckets + fallback (mutually exclusive, non-empty only)
  const regionBuckets = new Map<string, string[]>();
  const matchedSet = new Set<string>();
  for (const def of [...REGION_DEFS, ...CONTINENT_DEFS]) {
    const matched = poolNames.filter((n) => !matchedSet.has(n) && def.pattern.test(n));
    if (matched.length > 0) {
      regionBuckets.set(def.name, matched);
      for (const n of matched) matchedSet.add(n);
    }
  }
  const otherNames = poolNames.filter((n) => !matchedSet.has(n));
  if (otherNames.length > 0) {
    regionBuckets.set(OTHER_REGION_GROUP, otherNames);
  }

  const regionGroupNames = [...regionBuckets.keys()];
  const systemGroupNames = [AUTO_SELECT_GROUP, ...regionGroupNames, ALL_NODES_GROUP];

  const userGroups = [
    {
      name: DEFAULT_PROXY_GROUP,
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          AUTO_SELECT_GROUP,
          '🇭🇰 香港节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          '🌏 亚太地区 [系统]',
          '🌎 美洲地区 [系统]',
          OTHER_REGION_GROUP,
          ALL_NODES_GROUP,
        ],
        systemGroupNames,
        false,
      ),
    },
    {
      name: '🤖 AI服务 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇺🇸 美国节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          '🌏 亚太地区 [系统]',
          '🌎 美洲地区 [系统]',
          OTHER_REGION_GROUP,
          '🇭🇰 香港节点 [系统]',
          AUTO_SELECT_GROUP,
          ALL_NODES_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '📺 油管专用 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇭🇰 香港节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          '🌏 亚太地区 [系统]',
          AUTO_SELECT_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🎬 流媒体 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇺🇸 美国节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇭🇰 香港节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          '🌏 亚太地区 [系统]',
          AUTO_SELECT_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '💬 电报专用 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇭🇰 香港节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          AUTO_SELECT_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🐙 GitHub [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          DEFAULT_PROXY_GROUP,
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇭🇰 香港节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          AUTO_SELECT_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🔍 谷歌服务 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇺🇸 美国节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇭🇰 香港节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
          '🇪🇺 欧洲地区 [系统]',
          AUTO_SELECT_GROUP,
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: 'Ⓜ️ 微软服务 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇭🇰 香港节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          'DIRECT',
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🍎 苹果服务 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          'DIRECT',
          '🇭🇰 香港节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇺🇸 美国节点 [系统]',
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '💰 币圈专用 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          '🇭🇰 香港节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🖥️ 软件分流 [自选]',
      type: 'select' as const,
      proxies: buildSelectOptions(
        [
          DEFAULT_PROXY_GROUP,
          AUTO_SELECT_GROUP,
          '🇭🇰 香港节点 [系统]',
          '🇯🇵 日本节点 [系统]',
          '🇸🇬 新加坡节点 [系统]',
          '🇺🇸 美国节点 [系统]',
          '🇹🇼 台湾节点 [系统]',
          '🇰🇷 韩国节点 [系统]',
        ],
        systemGroupNames,
        true,
      ),
    },
    {
      name: '🛑 广告拦截 [系统]',
      type: 'select' as const,
      proxies: ['REJECT', 'DIRECT'],
    },
  ];

  const systemGroups = [
    {
      name: AUTO_SELECT_GROUP,
      type: 'url-test' as const,
      proxies: poolNames,
      url: TEST_URL,
      interval: 300,
      tolerance: 50,
      lazy: true,
    },
    ...regionGroupNames.map((regionName) => ({
      name: regionName,
      type: (SELECT_ONLY_REGIONS.has(regionName) ? 'select' : 'url-test') as 'select' | 'url-test',
      proxies: regionBuckets.get(regionName)!,
      ...(SELECT_ONLY_REGIONS.has(regionName)
        ? {}
        : {
            url: TEST_URL,
            interval: 300,
            tolerance: 50,
            lazy: true,
          }),
    })),
    {
      name: ALL_NODES_GROUP,
      type: 'select' as const,
      proxies: proxyNames,
    },
  ];

  // Build DNS nameserver-policy (preserve ECH host policies + overseas DoH via proxy)
  const echPolicyLines: string[] = [];
  if (config?.ECH) {
    const hosts = Array.isArray(config.HOSTS) ? [...config.HOSTS] : [];
    const echSni = config?.ECHConfig?.SNI || null;
    if (echSni && !hosts.includes(echSni)) hosts.push(echSni);
    const echDns = config?.ECHConfig?.DNS || '';
    for (const host of hosts) {
      if (host) {
        echPolicyLines.push(`    ${yamlQuote(host)}: ${echDns}`);
      }
    }
  }

  const nameserverPolicyLines = [
    ...echPolicyLines,
    `    'geosite:geolocation-!cn':`,
    `      - ${yamlQuote(`https://8.8.8.8/dns-query#${DEFAULT_PROXY_GROUP}`)}`,
    `      - ${yamlQuote(`https://8.8.4.4/dns-query#${DEFAULT_PROXY_GROUP}`)}`,
  ];

  const ruleProvidersYaml = RULE_PROVIDERS.map(
    ([key, file]) => `  ${key}:
    type: http
    behavior: classical
    format: yaml
    interval: 86400
    url: ${yamlQuote(`${RULE_BASE_URL}/${file}`)}`,
  ).join('\n');

  // Always bypass proxy for subscription/worker hosts (prevents CF Worker self-loop when updating subscription over VPN)
  const directHosts = Array.isArray(config?.HOSTS)
    ? [...new Set(config.HOSTS.map((h) => String(h || '').trim().toLowerCase()).filter(Boolean))]
    : [];

  const rules = [
    ...directHosts.map((host) => `DOMAIN,${host},DIRECT`),
    'RULE-SET,software,🖥️ 软件分流 [自选]',
    'GEOSITE,private,DIRECT',
    'GEOIP,private,DIRECT,no-resolve',
    'RULE-SET,ads,🛑 广告拦截 [系统]',
    'RULE-SET,ai,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,cursor.sh,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,cursor.com,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,perplexity.ai,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,grok.com,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,x.ai,🤖 AI服务 [自选]',
    'DOMAIN-SUFFIX,claude.com,🤖 AI服务 [自选]',
    'RULE-SET,youtube,📺 油管专用 [自选]',
    'RULE-SET,crypto,💰 币圈专用 [自选]',
    'RULE-SET,disney,🎬 流媒体 [自选]',
    'GEOSITE,netflix,🎬 流媒体 [自选]',
    'RULE-SET,github,🐙 GitHub [自选]',
    'RULE-SET,apple,🍎 苹果服务 [自选]',
    'RULE-SET,google,🔍 谷歌服务 [自选]',
    'GEOSITE,telegram,💬 电报专用 [自选]',
    'GEOSITE,microsoft,Ⓜ️ 微软服务 [自选]',
    'GEOSITE,CN,DIRECT',
    'GEOIP,CN,DIRECT,no-resolve',
    `MATCH,${DEFAULT_PROXY_GROUP}`,
  ];

  return [
    'mixed-port: 7890',
    'allow-lan: false',
    'mode: rule',
    'log-level: warning',
    'ipv6: false',
    'tcp-concurrent: true',
    'unified-delay: true',
    'find-process-mode: always',
    'geodata-mode: true',
    'geo-auto-update: true',
    'geo-update-interval: 72',
    'tun:',
    '  enable: false',
    '  stack: mixed',
    '  auto-route: true',
    '  auto-detect-interface: true',
    '  strict-route: true',
    '  dns-hijack:',
    '    - any:53',
    '    - tcp://any:53',
    'dns:',
    '  enable: true',
    '  listen: 0.0.0.0:1053',
    '  ipv6: false',
    '  enhanced-mode: fake-ip',
    '  fake-ip-range: 198.18.0.1/16',
    '  fake-ip-filter-mode: blacklist',
    '  fake-ip-filter:',
    "    - '*.lan'",
    "    - '*.local'",
    "    - '+.msftconnecttest.com'",
    "    - '+.msftncsi.com'",
    "    - 'time.*.com'",
    "    - 'ntp.*.com'",
    "    - '+.pool.ntp.org'",
    "    - 'localhost.ptlogin2.qq.com'",
    ...directHosts.map((host) => `    - '${host}'`),
    '  default-nameserver:',
    '    - 223.5.5.5',
    '    - 119.29.29.29',
    '  nameserver:',
    '    - https://dns.alidns.com/dns-query',
    '    - https://doh.pub/dns-query',
    '  proxy-server-nameserver:',
    '    - https://dns.alidns.com/dns-query',
    '    - https://doh.pub/dns-query',
    '  nameserver-policy:',
    ...nameserverPolicyLines,
    proxiesBlock,
    'proxy-groups:',
    ...[...userGroups, ...systemGroups].map(renderProxyGroup),
    'rule-providers:',
    ruleProvidersYaml,
    'rules:',
    ...rules.map((r) => `  - ${yamlQuote(r)}`),
    '',
  ].join('\n');
}
