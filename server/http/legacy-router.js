// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.
export const initializers = [
  (runtime) => {
runtime.worker = {
    async fetch(request, env, ctx) {
        let 请求URL文本 = request.url.replace(/%5[Cc]/g, '').replace(/\\/g, '');
        const 请求URL锚点索引 = 请求URL文本.indexOf('#');
        const 请求URL主体部分 = 请求URL锚点索引 === -1 ? 请求URL文本 : 请求URL文本.slice(0, 请求URL锚点索引);
        if (!请求URL主体部分.includes('?') && /%3f/i.test(请求URL主体部分)) {
            const 请求URL锚点部分 = 请求URL锚点索引 === -1 ? '' : 请求URL文本.slice(请求URL锚点索引);
            请求URL文本 = 请求URL主体部分.replace(/%3f/i, '?') + 请求URL锚点部分;
        }
        const url = new URL(请求URL文本);
        const UA = request.headers.get('User-Agent') || 'null';
        const upgradeHeader = (request.headers.get('Upgrade') || '').toLowerCase(), contentType = (request.headers.get('content-type') || '').toLowerCase();
        const 管理员密码 = env.GO_ON || env.admin || env.PASSWORD || env.password || env.pswd || env.TOKEN || env.KEY || env.UUID || env.uuid;
        const 加密秘钥 = env.KEY || '勿动此默认密钥，有需求请自行通过添加变量KEY进行修改';
        const userIDMD5 = await runtime.hashIdentity(管理员密码 + 加密秘钥);
        const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
        const envUUID = env.UUID || env.uuid;
        const userID = (envUUID && uuidRegex.test(envUUID)) ? envUUID.toLowerCase() : [userIDMD5.slice(0, 8), userIDMD5.slice(8, 12), '4' + userIDMD5.slice(13, 16), '8' + userIDMD5.slice(17, 20), userIDMD5.slice(20)].join('-');
        const hosts = env.HOST ? (await runtime.splitList(env.HOST)).map(h => h.toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0]) : [url.hostname];
        const host = hosts[0];
        const 访问路径 = url.pathname.slice(1).toLowerCase();
        runtime.调试日志打印 = ['1', 'true'].includes(env.DEBUG) || runtime.调试日志打印;
        runtime.预加载竞速拨号 = ['1', 'true'].includes(env.PRELOAD_RACE_DIAL) || runtime.预加载竞速拨号;
        runtime.反代并发拨号数 = Math.max(1, Number(env.PROXY_CONCURRENT_DIAL) || runtime.反代并发拨号数);
        runtime.TCP并发拨号数 = Math.max(1, Number(env.TCP_CONCURRENT_DIAL) || runtime.TCP并发拨号数);
        if (!env.TCP_CONCURRENT_DIAL && runtime.TCP并发拨号数 !== 1 && runtime.识别运营商(request) === 'cmcc')
            runtime.TCP并发拨号数 = 1;
        let 默认反代IP = (`${(request.cf || {}).colo}.${runtime.特征码字典[0]}.${runtime.特征码字典[1]}SsSs.nEt`).toLowerCase(), 默认反代兜底 = true;
        if (env.PROXYIP) {
            const proxyIPs = await runtime.splitList(env.PROXYIP);
            默认反代IP = proxyIPs[Math.floor(Math.random() * proxyIPs.length)];
            默认反代兜底 = false;
        }
        ;
        const 访问IP = request.headers.get('CF-Connecting-IP') || request.headers.get('True-Client-IP') || request.headers.get('X-Real-IP') || request.headers.get('X-Forwarded-For') || request.headers.get('Fly-Client-IP') || request.headers.get('X-Appengine-Remote-Addr') || request.headers.get('X-Cluster-Client-IP') || '未知IP';
        const [本机标识头, 本机标识键] = runtime.获取本机标识(userID);
        if (runtime.缓存SOCKS5白名单 === null) {
            if (env.GO2SOCKS5)
                runtime.SOCKS5白名单 = [...new Set(runtime.SOCKS5白名单.concat(await runtime.splitList(env.GO2SOCKS5)))];
            runtime.缓存SOCKS5白名单 = runtime.SOCKS5白名单;
        }
        else
            runtime.SOCKS5白名单 = runtime.缓存SOCKS5白名单;
        if (访问路径 === 'version') {
            const 请求UUID = (url.searchParams.get('uuid') || '').toLowerCase();
            if (uuidRegex.test(请求UUID)) {
                const 目标UUID = String(userID).toLowerCase();
                let 请求前8总和 = 0, 目标前8总和 = 0;
                for (let i = 0; i < 8; i++) {
                    const 请求码 = 请求UUID.charCodeAt(i);
                    请求前8总和 += 请求码 <= 57 ? 请求码 - 48 : 请求码 - 87;
                    const 目标码 = 目标UUID.charCodeAt(i);
                    目标前8总和 += 目标码 <= 57 ? 目标码 - 48 : 目标码 - 87;
                }
                if (请求前8总和 === 目标前8总和 && 请求UUID.slice(-12) === 目标UUID.slice(-12))
                    return new Response(JSON.stringify({ Version: runtime.protocolVersion }), { status: 200, headers: { 'Content-Type': 'application/json;charset=utf-8' } });
            }
        }
        else if (管理员密码 && upgradeHeader === 'websocket') {
            const 反代上下文 = await runtime.resolveProxyContext(url, userID, 默认反代IP, 默认反代兜底);
            runtime.log(`[WebSocket] 命中请求: ${url.pathname}${url.search}`);
            return await runtime.handleWebSocket(request, userID, url, 反代上下文);
        }
        else if (管理员密码 && !访问路径.startsWith('admin/') && 访问路径 !== 'login' && request.method === 'POST') {
            const 反代上下文 = await runtime.resolveProxyContext(url, userID, 默认反代IP, 默认反代兜底);
            const 命中叉HTTP特征 = !!request.headers.get(本机标识头) || !!url.searchParams.get(本机标识键);
            if (!命中叉HTTP特征 && contentType.startsWith('application/grpc')) {
                runtime.log(`[gRPC] 命中请求: ${url.pathname}${url.search}`);
                return await runtime.handleGrpc(request, userID, 反代上下文);
            }
            runtime.log(`[叉HTTP] 命中请求: ${url.pathname}${url.search}`);
            return await runtime.handleXhttp(request, userID, 反代上下文);
        }
        else {
            if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname))
                return Response.redirect(url.href.replace(`http://${url.hostname}`, `https://${url.hostname}`), 301);
            if (!管理员密码)
                return runtime.serveApp(request, '/setup').then(r => { const headers = new Headers(r.headers); headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate'); headers.set('Pragma', 'no-cache'); headers.set('Expires', '0'); return new Response(r.body, { status: 404, statusText: r.statusText, headers }); });
            if (env.STORAGE && typeof env.STORAGE.get === 'function') {
                const 区分大小写访问路径 = url.pathname.slice(1);
                if (区分大小写访问路径 === 加密秘钥 && 加密秘钥 !== '勿动此默认密钥，有需求请自行通过添加变量KEY进行修改') {
                    const params = new URLSearchParams(url.search);
                    params.set('token', await runtime.hashIdentity(host + userID));
                    return new Response('重定向中...', { status: 302, headers: { 'Location': `/sub?${params.toString()}` } });
                }
                else if (访问路径 === 'sub') {
                    const 订阅TOKEN = await runtime.hashIdentity(host + userID), 作为优选订阅生成器 = ['1', 'true'].includes(env.BEST_SUB) && url.searchParams.get('host') === 'example.com' && url.searchParams.get('uuid') === '00000000-0000-4000-8000-000000000000' && runtime.isGeneratorClient(UA);
                    const 请求TOKEN = url.searchParams.get('token');
                    const 用户客户端请求订阅 = 请求TOKEN === 订阅TOKEN;
                    const 当前日序号 = Math.floor(Date.now() / 86400000);
                    const 订阅转换后端TOKEN种子 = runtime.encodeSecret(订阅TOKEN, userID);
                    const [今日订阅转换后端专属TOKEN, 昨日订阅转换后端专属TOKEN] = await Promise.all([
                        runtime.hashIdentity(订阅转换后端TOKEN种子 + 当前日序号),
                        runtime.hashIdentity(订阅转换后端TOKEN种子 + (当前日序号 - 1)),
                    ]);
                    const 订阅转换后端请求订阅 = 请求TOKEN === 今日订阅转换后端专属TOKEN || 请求TOKEN === 昨日订阅转换后端专属TOKEN;
                    if (用户客户端请求订阅 || 订阅转换后端请求订阅 || 作为优选订阅生成器) {
                        runtime.config_JSON = await runtime.readConfig(env, host, userID, UA);
                        if (作为优选订阅生成器)
                            ctx.waitUntil(runtime.recordLog(env, request, 访问IP, 'Get_Best_SUB', runtime.config_JSON, false));
                        else
                            ctx.waitUntil(runtime.recordLog(env, request, 访问IP, 'Get_SUB', runtime.config_JSON));
                        const ua = UA.toLowerCase();
                        const responseHeaders = {
                            "content-type": "text/plain; charset=utf-8",
                            "Profile-Update-Interval": String(runtime.config_JSON.优选订阅生成.SUBUpdateTime),
                            "Profile-web-page-url": url.protocol + '//' + url.host + '/admin',
                            "Cache-Control": "no-store",
                        };

                        const isSubConverterRequest = url.searchParams.has('b64') || url.searchParams.has('base64') || request.headers.get('subconverter-request') || request.headers.get('subconverter-version') || ua.includes('subconverter') || ua.includes(('CF-Workers-SUB').toLowerCase()) || 作为优选订阅生成器;
                        const 订阅类型 = isSubConverterRequest
                            ? 'mixed'
                            : url.searchParams.has('target')
                                ? url.searchParams.get('target')
                                : url.searchParams.has('clash') || ua.includes('clash') || ua.includes('meta') || ua.includes('mihomo')
                                    ? 'clash'
                                    : url.searchParams.has('sb') || url.searchParams.has('singbox') || ua.includes('singbox') || ua.includes('sing-box')
                                        ? 'singbox'
                                        : url.searchParams.has('surge') || ua.includes('surge')
                                            ? 'surge&ver=4'
                                            : url.searchParams.has('quanx') || ua.includes('quantumult')
                                                ? 'quanx'
                                                : url.searchParams.has('loon') || ua.includes('loon')
                                                    ? 'loon'
                                                    : 'mixed';
                        if (!ua.includes('mozilla'))
                            responseHeaders["Content-Disposition"] = `attachment; filename*=utf-8''${encodeURIComponent(runtime.config_JSON.优选订阅生成.SUBNAME)}`;
                        const 协议类型 = ((url.searchParams.has('surge') || ua.includes('surge')) && runtime.config_JSON.协议类型 !== 'ss') ? 'tro' + 'jan' : runtime.config_JSON.协议类型;
                        let 订阅内容 = '';
                        let usedNativeClash = false;
                        const replacePlaceholders = (text) => {
                            const 候选HOSTS = Array.isArray(runtime.config_JSON.HOSTS) && runtime.config_JSON.HOSTS.length > 0
                                ? [...runtime.config_JSON.HOSTS]
                                : [runtime.config_JSON.HOST || host];
                            for (let i = 候选HOSTS.length - 1; i > 0; i--) {
                                const j = Math.floor(Math.random() * (i + 1));
                                [候选HOSTS[i], 候选HOSTS[j]] = [候选HOSTS[j], 候选HOSTS[i]];
                            }
                            const 打乱后HOSTS = 候选HOSTS;
                            let 替换域名计数 = 0, 当前随机HOST = null;
                            return text
                                .replace(/00000000-0000-4000-8000-000000000000/g, runtime.config_JSON.UUID)
                                .replace(/MDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAw/g, btoa(runtime.config_JSON.UUID))
                                .replace(/example\.com/g, () => {
                                if (替换域名计数 % 2 === 0) {
                                    const 原始host = 打乱后HOSTS[Math.floor(替换域名计数 / 2) % 打乱后HOSTS.length];
                                    当前随机HOST = runtime.替换星号为随机字符(原始host);
                                }
                                替换域名计数++;
                                return 当前随机HOST;
                            });
                        };
                        const tryNativeClash = 订阅类型 === 'clash' && Boolean(runtime.buildNativeClashProxies);
                        if (订阅类型 === 'mixed' || tryNativeClash) {
                            const TLS分片参数 = runtime.config_JSON.TLS分片 == 'Shadowrocket' ? `&fragment=${encodeURIComponent('1,40-60,30-50,tlshello')}` : runtime.config_JSON.TLS分片 == 'Happ' ? `&fragment=${encodeURIComponent('3,1,tlshello')}` : '';
                            let 完整优选IP = [], 其他节点LINK = '', 反代IP池 = [];
                            if (!url.searchParams.has('sub') && runtime.config_JSON.优选订阅生成.local) {
                                const 本地地址文本 = runtime.config_JSON.优选订阅生成.本地IP库.随机IP ? null : await env.STORAGE.get('ADD.txt');
                                const 完整优选列表 = 本地地址文本 ? await runtime.splitList(本地地址文本) : (await runtime.generateAddresses(request, runtime.config_JSON.优选订阅生成.本地IP库.随机数量, runtime.config_JSON.优选订阅生成.本地IP库.指定端口))[0];
                                const 优选API = [], 优选IP = [], 其他节点 = [];
                                for (const 元素 of 完整优选列表) {
                                    if (元素.toLowerCase().startsWith('sub://')) {
                                        优选API.push(元素);
                                    }
                                    else {
                                        const 备注位置 = 元素.indexOf('#');
                                        const 地址部分 = 备注位置 > -1 ? 元素.slice(0, 备注位置) : 元素;
                                        const 备注部分 = 备注位置 > -1 ? 元素.slice(备注位置) : '';
                                        const subMatch = 元素.match(/sub\s*=\s*([^\s&#]+)/i);
                                        if (subMatch && subMatch[1].trim().includes('.')) {
                                            const 优选IP作为反代IP = 元素.toLowerCase().includes('proxyip=true');
                                            if (优选IP作为反代IP)
                                                优选API.push('sub://' + subMatch[1].trim() + "?proxyip=true" + (元素.includes('#') ? ('#' + 元素.split('#')[1]) : ''));
                                            else
                                                优选API.push('sub://' + subMatch[1].trim() + (元素.includes('#') ? ('#' + 元素.split('#')[1]) : ''));
                                        }
                                        else if (地址部分.toLowerCase().startsWith('https://')) {
                                            优选API.push(元素);
                                        }
                                        else if (地址部分.toLowerCase().includes('://')) {
                                            if (元素.includes('#')) {
                                                const 井号位置 = 元素.indexOf('#');
                                                const 原始备注 = 元素.slice(井号位置 + 1);
                                                let 解码备注 = 原始备注;
                                                try { 解码备注 = decodeURIComponent(原始备注); } catch { }
                                                其他节点.push(元素.slice(0, 井号位置) + '#' + encodeURIComponent(解码备注));
                                            }
                                            else
                                                其他节点.push(元素);
                                        }
                                        else {
                                            if (地址部分.includes('*')) {
                                                优选IP.push(runtime.替换星号为随机字符(地址部分) + 备注部分);
                                            }
                                            else
                                                优选IP.push(元素);
                                        }
                                    }
                                }
                                const 请求优选API内容 = await runtime.fetchAddressSources(优选API, '443', 本机标识头);
                                const 合并其他节点数组 = [...new Set(其他节点.concat(请求优选API内容[1]))];
                                其他节点LINK = 合并其他节点数组.length > 0 ? 合并其他节点数组.join('\n') + '\n' : '';
                                const 优选API的IP = 请求优选API内容[0];
                                反代IP池 = 请求优选API内容[3] || [];
                                完整优选IP = [...new Set(优选IP.concat(优选API的IP))];
                            }
                            else {
                                let 优选订阅生成器HOST = url.searchParams.get('sub') || runtime.config_JSON.优选订阅生成.SUB;
                                try {
                                    const [优选生成器IP数组, 优选生成器其他节点] = await runtime.fetchSubscriptionSource(优选订阅生成器HOST, 本机标识头, true);
                                    完整优选IP = 完整优选IP.concat(优选生成器IP数组);
                                    其他节点LINK += 优选生成器其他节点;
                                } catch {
                                    return new Response('订阅生成器不可用或不兼容 Prometheus 请求。请更换生成器，或改用自定义地址。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
                                }
                            }
                            const ECHLINK参数 = runtime.config_JSON.ECH ? `&ech=${encodeURIComponent((runtime.config_JSON.ECHConfig.SNI ? runtime.config_JSON.ECHConfig.SNI + '+' : '') + runtime.config_JSON.ECHConfig.DNS)}` : '';
                            const isLoonOrSurge = ua.includes('loon') || ua.includes('surge');
                            const { type: 传输协议, 路径字段名, 域名字段名 } = runtime.transportConfig(runtime.config_JSON);
                            订阅内容 = 其他节点LINK + 完整优选IP.map(原始地址 => {
                                const regex = /^(\[[\da-fA-F:]+\]|[\d.]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*)(?::(\d+))?(?:#(.+))?$/;
                                const match = 原始地址.match(regex);
                                let 节点地址, 节点端口 = "443", 节点备注;
                                if (match) {
                                    节点地址 = match[1];
                                    节点端口 = match[2] ? match[2] : '443';
                                    节点备注 = match[3] || 节点地址;
                                }
                                else {
                                    console.warn(`[订阅内容] 不规范的IP格式已忽略: ${原始地址}`);
                                    return null;
                                }
                                let 完整节点路径 = runtime.config_JSON.完整节点路径;
                                const 链式代理匹配 = 节点备注.match(/\$(socks5|http|https|turn|sstp):\/\/([^#\s]+)/i);
                                if (链式代理匹配) {
                                    try {
                                        const 代理协议 = 链式代理匹配[1].toLowerCase(), 代理参数 = 链式代理匹配[2];
                                        const 链式代理数据 = { type: 代理协议, ...runtime.parseProxyAddress(代理参数, runtime.proxyDefaultPort(代理协议)) };
                                        完整节点路径 = `/video/${runtime.encodeSecret(JSON.stringify(链式代理数据), userID) + (runtime.config_JSON.启用0RTT ? '?ed=2560' : '')}`;
                                        节点备注 = 节点备注.replace(链式代理匹配[0], '').trim() || 节点地址;
                                    }
                                    catch (error) {
                                        console.warn(`[订阅内容] 链式代理解析失败，已忽略该指令: ${链式代理匹配[0]} (${error && error.message ? error.message : error})`);
                                    }
                                }
                                else if (反代IP池.length > 0) {
                                    const 匹配到的反代IP = 反代IP池.find(p => p.includes(节点地址));
                                    if (匹配到的反代IP)
                                        完整节点路径 = (`${runtime.config_JSON.PATH}/proxyip=${匹配到的反代IP}`).replace(/\/\//g, '/') + (runtime.config_JSON.启用0RTT ? '?ed=2560' : '');
                                }
                                if (isLoonOrSurge)
                                    完整节点路径 = 完整节点路径.replace(/,/g, '%2C');
                                if (协议类型 === 'ss' && !作为优选订阅生成器) {
                                    if (!runtime.config_JSON.SS.TLS) {
                                        const TLS端口 = [443, 2053, 2083, 2087, 2096, 8443];
                                        const NOTLS端口 = [80, 2052, 2082, 2086, 2095, 8080];
                                        节点端口 = String(NOTLS端口[TLS端口.indexOf(Number(节点端口))] ?? 节点端口);
                                    }
                                    完整节点路径 = (完整节点路径.includes('?') ? 完整节点路径.replace('?', '?enc=' + runtime.config_JSON.SS.加密方式 + '&') : (完整节点路径 + '?enc=' + runtime.config_JSON.SS.加密方式)).replace(/([=,])/g, '\\$1');
                                    if (!isSubConverterRequest)
                                        完整节点路径 = 完整节点路径 + ';mux=0';
                                    return `${协议类型}://${btoa(runtime.config_JSON.SS.加密方式 + ':00000000-0000-4000-8000-000000000000')}@${节点地址}:${节点端口}?plugin=v2${encodeURIComponent('ray-plugin;mode=websocket;host=example.com;path=' + (runtime.config_JSON.随机路径 ? runtime.随机路径(完整节点路径) : 完整节点路径) + (runtime.config_JSON.SS.TLS ? ';tls' : '')) + ECHLINK参数 + TLS分片参数}#${encodeURIComponent(节点备注)}`;
                                }
                                else {
                                    const 传输路径参数值 = runtime.transportPath(runtime.config_JSON, 完整节点路径, 作为优选订阅生成器);
                                    return `${协议类型}://00000000-0000-4000-8000-000000000000@${节点地址}:${节点端口}?security=tls&type=${传输协议 + ECHLINK参数}&${域名字段名}=example.com&fp=${runtime.config_JSON.Fingerprint}&sni=example.com&${路径字段名}=${encodeURIComponent(传输路径参数值) + TLS分片参数}&encryption=none&alpn=${encodeURIComponent(runtime.config_JSON.ALPN)}#${encodeURIComponent(节点备注)}`;
                                }
                            }).filter(item => item !== null).join('\n');
                            if (tryNativeClash) {
                                const resolvedMixed = (!ua.includes('subconverter') && 用户客户端请求订阅) ? replacePlaceholders(订阅内容) : 订阅内容;
                                const nativeClashYaml = runtime.buildNativeClashProxies(resolvedMixed, runtime.config_JSON);
                                if (nativeClashYaml) {
                                    订阅内容 = nativeClashYaml;
                                    usedNativeClash = true;
                                }
                                else {
                                    订阅内容 = '';
                                }
                            }
                        }
                        if (订阅类型 !== 'mixed' && !usedNativeClash) {
                            const clashProxyListOnly = 订阅类型 === 'clash' && Boolean(runtime.applyPerfectRulesClash) && !runtime.config_JSON.订阅转换配置.SUBLIST;
                            const 订阅转换URL = `${runtime.config_JSON.订阅转换配置.SUBAPI}/sub?target=${订阅类型}&url=${encodeURIComponent(url.protocol + '//' + url.host + '/sub?target=mixed&token=' + 今日订阅转换后端专属TOKEN + '&cnIspCode=' + runtime.识别运营商(request) + (url.searchParams.has('sub') && url.searchParams.get('sub') != '' ? `&sub=${url.searchParams.get('sub')}` : ''))}${clashProxyListOnly ? '' : `&config=${encodeURIComponent(runtime.config_JSON.订阅转换配置.SUBCONFIG)}`}&emoji=${runtime.config_JSON.订阅转换配置.SUBEMOJI}&list=${clashProxyListOnly ? 'true' : runtime.config_JSON.订阅转换配置.SUBLIST}&scv=${runtime.config_JSON.跳过证书验证}&xudp=${runtime.config_JSON.订阅转换配置.XUDP}&udp=${runtime.config_JSON.订阅转换配置.UDP}&tls13=${runtime.config_JSON.订阅转换配置.TLS13}&append_type=${runtime.config_JSON.订阅转换配置.APPEND_TYPE}&sort=${runtime.config_JSON.订阅转换配置.SORT}&expand=${clashProxyListOnly ? 'false' : runtime.config_JSON.订阅转换配置.EXPAND}`;
                            try {
                                const parsedSubApi = new URL(订阅转换URL);
                                if (!['https:', 'http:'].includes(parsedSubApi.protocol) || parsedSubApi.username || parsedSubApi.password || (runtime.isPublicHost && !runtime.isPublicHost(parsedSubApi.hostname))) {
                                    return new Response('订阅转换后端地址无效', { status: 400 });
                                }
                                const response = await fetch(订阅转换URL, { signal: AbortSignal.timeout(20000), redirect: 'manual', headers: { 'User-Agent': 'Subconverter for ' + 订阅类型 + ' Prometheus (https://github.com/alanyangcn/prometheus) Uid/0x' + 本机标识头 + ' Version/' + runtime.protocolVersion } });
                                if (response.ok) {
                                    订阅内容 = await response.text();
                                    if (url.searchParams.has('surge') || ua.includes('surge'))
                                        订阅内容 = runtime.patchSurge(订阅内容, url.protocol + '//' + url.host + '/sub?token=' + 订阅TOKEN + '&surge', runtime.config_JSON);
                                }
                                else
                                    return new Response('订阅转换后端异常：' + response.statusText, { status: response.status });
                            }
                            catch (error) {
                                return new Response('订阅转换后端异常：' + error.message, { status: 403 });
                            }
                        }
                        if (!usedNativeClash && !ua.includes('subconverter') && 用户客户端请求订阅) {
                            订阅内容 = replacePlaceholders(订阅内容);
                        }
                        if (订阅类型 === 'mixed' && (!ua.includes('mozilla') || url.searchParams.has('b64') || url.searchParams.has('base64'))) {
                            const utf8Bytes = new TextEncoder().encode(订阅内容);
                            let binary = '';
                            for (let i = 0; i < utf8Bytes.length; i += 0x8000)
                                binary += String.fromCharCode(...utf8Bytes.subarray(i, i + 0x8000));
                            订阅内容 = btoa(binary);
                        }
                        if (订阅类型 === 'singbox') {
                            订阅内容 = await runtime.patchSingbox(订阅内容, runtime.config_JSON);
                            responseHeaders["content-type"] = 'application/json; charset=utf-8';
                        }
                        else if (订阅类型 === 'clash') {
                            订阅内容 = runtime.patchClash(订阅内容, runtime.config_JSON);
                            responseHeaders["content-type"] = 'application/x-yaml; charset=utf-8';
                        }
                        return new Response(订阅内容, { status: 200, headers: responseHeaders });
                    }
                }
                else if (访问路径 === 'robots.txt')
                    return new Response('User-agent: *\nDisallow: /', { status: 200, headers: { 'Content-Type': 'text/plain; charset=UTF-8' } });
            }
            else if (!envUUID)
                return runtime.serveApp(request, '/setup').then(r => { const headers = new Headers(r.headers); headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate'); headers.set('Pragma', 'no-cache'); headers.set('Expires', '0'); return new Response(r.body, { status: 404, statusText: r.statusText, headers }); });
        }
        return runtime.serveApp(request, url.pathname);
    }
};
  }
];
