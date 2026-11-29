// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.
export const initializers = [
  (runtime) => {
runtime.handleGrpc = async function 处理gRPC请求(request, yourUUID, 反代上下文 = {}) {
    if (!request.body)
        return new Response('Bad Request', { status: 400 });
    const reader = request.body.getReader();
    const remoteConnWrapper = { socket: null, connectingPromise: null, retryConnect: null, downlinkDrain: Promise.resolve() };
    const 失效远端连接 = () => runtime.失效TCP连接世代(remoteConnWrapper);
    let isDnsQuery = false;
    const 木马UDP上下文 = { 缓存: new Uint8Array(0), 反代地址: 反代上下文.木马反代地址 };
    let 判断是否是木马 = null;
    let 当前写入Socket = null;
    let 远端写入器 = null;
    let GRPC上行写入队列 = null;
    const grpcHeaders = new Headers({
        'Content-Type': 'application/grpc',
        'grpc-status': '0',
        'X-Accel-Buffering': 'no',
        'Cache-Control': 'no-store'
    });
    const 下行缓存上限 = runtime.下行Grain包字节;
    const 下行刷新间隔 = 1;
    return new Response(new ReadableStream({
        async start(controller) {
            let 已关闭 = false;
            let 发送队列 = [];
            let 队列字节数 = 0;
            let 刷新定时器 = null;
            let 刷新Microtask已排队 = false;
            const grpcBridge = {
                readyState: WebSocket.OPEN,
                send(data) {
                    if (已关闭)
                        return;
                    const chunk = data instanceof Uint8Array ? data : new Uint8Array(data);
                    const lenBytes数组 = [];
                    let remaining = chunk.byteLength >>> 0;
                    while (remaining > 127) {
                        lenBytes数组.push((remaining & 0x7f) | 0x80);
                        remaining >>>= 7;
                    }
                    lenBytes数组.push(remaining);
                    const lenBytes = new Uint8Array(lenBytes数组);
                    const protobufLen = 1 + lenBytes.length + chunk.byteLength;
                    const frame = new Uint8Array(5 + protobufLen);
                    frame[0] = 0;
                    frame[1] = (protobufLen >>> 24) & 0xff;
                    frame[2] = (protobufLen >>> 16) & 0xff;
                    frame[3] = (protobufLen >>> 8) & 0xff;
                    frame[4] = protobufLen & 0xff;
                    frame[5] = 0x0a;
                    frame.set(lenBytes, 6);
                    frame.set(chunk, 6 + lenBytes.length);
                    发送队列.push(frame);
                    队列字节数 += frame.byteLength;
                    安排刷新发送队列();
                },
                close() {
                    if (this.readyState === WebSocket.CLOSED)
                        return;
                    刷新发送队列(true);
                    已关闭 = true;
                    this.readyState = WebSocket.CLOSED;
                    try {
                        controller.close();
                    }
                    catch (e) { }
                }
            };
            const 刷新发送队列 = (force = false) => {
                刷新Microtask已排队 = false;
                if (刷新定时器) {
                    clearTimeout(刷新定时器);
                    刷新定时器 = null;
                }
                if ((!force && 已关闭) || 队列字节数 === 0)
                    return;
                const out = new Uint8Array(队列字节数);
                let offset = 0;
                for (const item of 发送队列) {
                    out.set(item, offset);
                    offset += item.byteLength;
                }
                发送队列 = [];
                队列字节数 = 0;
                try {
                    controller.enqueue(out);
                }
                catch (e) {
                    已关闭 = true;
                    grpcBridge.readyState = WebSocket.CLOSED;
                }
            };
            const 安排刷新发送队列 = () => {
                if (队列字节数 >= 下行缓存上限) {
                    刷新发送队列();
                    return;
                }
                if (刷新Microtask已排队 || 刷新定时器)
                    return;
                刷新Microtask已排队 = true;
                queueMicrotask(() => {
                    刷新Microtask已排队 = false;
                    if (已关闭 || 队列字节数 === 0 || 刷新定时器)
                        return;
                    刷新定时器 = setTimeout(刷新发送队列, 下行刷新间隔);
                });
            };
            const 关闭连接 = () => {
                if (已关闭)
                    return;
                GRPC上行写入队列?.清空();
                失效远端连接();
                刷新发送队列(true);
                已关闭 = true;
                grpcBridge.readyState = WebSocket.CLOSED;
                if (刷新定时器)
                    clearTimeout(刷新定时器);
                if (远端写入器) {
                    try {
                        远端写入器.releaseLock();
                    }
                    catch (e) { }
                    远端写入器 = null;
                }
                当前写入Socket = null;
                try {
                    reader.releaseLock();
                }
                catch (e) { }
                try {
                    木马UDP上下文.反代Socket?.close();
                }
                catch (e) { }
                try {
                    controller.close();
                }
                catch (e) { }
            };
            const 释放远端写入器 = () => {
                if (远端写入器) {
                    try {
                        远端写入器.releaseLock();
                    }
                    catch (e) { }
                    远端写入器 = null;
                }
                当前写入Socket = null;
            };
            const 上行写入队列 = GRPC上行写入队列 = runtime.创建上行写入队列({
                获取写入器: () => {
                    const socket = remoteConnWrapper.socket;
                    if (!socket)
                        return null;
                    if (socket !== 当前写入Socket) {
                        释放远端写入器();
                        当前写入Socket = socket;
                        远端写入器 = socket.writable.getWriter();
                    }
                    return 远端写入器;
                },
                获取连接任务: () => remoteConnWrapper.connectingPromise,
                释放写入器: 释放远端写入器,
                重试连接: async () => {
                    if (typeof remoteConnWrapper.retryConnect !== 'function')
                        throw new Error('retry unavailable');
                    await remoteConnWrapper.retryConnect();
                },
                关闭连接,
                名称: 'gRPC上行'
            });
            const 写入远端 = async (payload, allowRetry = true) => {
                return 上行写入队列.写入并等待(payload, allowRetry);
            };
            let 转发失败 = false;
            try {
                let pending = new Uint8Array(0);
                while (true) {
                    const { done, value } = await reader.read();
                    if (done)
                        break;
                    if (!value || value.byteLength === 0)
                        continue;
                    const 当前块 = value instanceof Uint8Array ? value : new Uint8Array(value);
                    const merged = pending.byteLength ? runtime.拼接字节数据(pending, 当前块) : 当前块;
                    pending = merged;
                    const MAX_GRPC_FRAME = 4 * 1024 * 1024;
                    let pendingOffset = 0;
                    while (pending.byteLength - pendingOffset >= 5) {
                        const grpcLen = ((pending[pendingOffset + 1] << 24) >>> 0) | (pending[pendingOffset + 2] << 16) | (pending[pendingOffset + 3] << 8) | pending[pendingOffset + 4];
                        if (grpcLen > MAX_GRPC_FRAME)
                            throw new Error(`gRPC frame too large: ${grpcLen}`);
                        const frameSize = 5 + grpcLen;
                        if (pending.byteLength - pendingOffset < frameSize)
                            break;
                        const grpcPayload = pending.subarray(pendingOffset + 5, pendingOffset + frameSize);
                        pendingOffset += frameSize;
                        if (!grpcPayload.byteLength)
                            continue;
                        let payload = grpcPayload;
                        if (payload.byteLength >= 2 && payload[0] === 0x0a) {
                            let shift = 0;
                            let offset = 1;
                            let varint有效 = false;
                            while (offset < payload.length) {
                                const current = payload[offset++];
                                if ((current & 0x80) === 0) {
                                    varint有效 = true;
                                    break;
                                }
                                shift += 7;
                                if (shift > 35)
                                    break;
                            }
                            if (varint有效)
                                payload = payload.subarray(offset);
                        }
                        if (!payload.byteLength)
                            continue;
                        if (isDnsQuery) {
                            if (判断是否是木马)
                                await runtime.转发木马UDP数据(payload, grpcBridge, 木马UDP上下文, request);
                            else
                                await runtime.forwardataudp(payload, grpcBridge, null, request);
                            continue;
                        }
                        if (remoteConnWrapper.socket || remoteConnWrapper.connectingPromise) {
                            if (!(await 写入远端(payload)))
                                throw new Error('Remote socket is not ready');
                        }
                        else {
                            const 首包bytes = runtime.数据转Uint8Array(payload);
                            if (判断是否是木马 === null)
                                判断是否是木马 = 首包bytes.byteLength >= 58 && 首包bytes[56] === 0x0d && 首包bytes[57] === 0x0a;
                            if (判断是否是木马) {
                                const 解析结果 = runtime.parseTrojan(首包bytes, yourUUID);
                                if (解析结果?.hasError)
                                    throw new Error(解析结果.message || 'Invalid trojan request');
                                const { port, hostname, rawClientData, isUDP } = 解析结果;
                                runtime.log(`[gRPC] 木马首包: ${hostname}:${port} | UDP: ${isUDP ? '是' : '否'}`);
                                if (runtime.isSpeedTestSite(hostname) && 反代上下文.代理类型 === null) {
                                    grpcBridge.send(runtime.构造本地204响应());
                                    return;
                                }
                                if (isUDP) {
                                    isDnsQuery = true;
                                    木马UDP上下文.目标主机 = hostname;
                                    木马UDP上下文.目标端口 = port;
                                    if (木马UDP上下文.反代地址)
                                        await runtime.转发木马UDP数据(首包bytes, grpcBridge, 木马UDP上下文, request);
                                    else if (runtime.有效数据长度(rawClientData) > 0)
                                        await runtime.转发木马UDP数据(rawClientData, grpcBridge, 木马UDP上下文, request);
                                }
                                else {
                                    await runtime.forwardataTCP(hostname, port, rawClientData, grpcBridge, null, remoteConnWrapper, yourUUID, request, 反代上下文, true, 首包bytes);
                                }
                            }
                            else {
                                判断是否是木马 = false;
                                const 解析结果 = runtime.parseVless(首包bytes, yourUUID);
                                if (解析结果?.hasError)
                                    throw new Error(解析结果.message || 'Invalid 魏烈思 request');
                                const { port, hostname, version, isUDP, rawClientData } = 解析结果;
                                runtime.log(`[gRPC] 魏烈思首包: ${hostname}:${port} | UDP: ${isUDP ? '是' : '否'}`);
                                const respHeader = new Uint8Array([version, 0]);
                                if (runtime.isSpeedTestSite(hostname) && 反代上下文.代理类型 === null) {
                                    grpcBridge.send(runtime.构造本地204响应(respHeader));
                                    return;
                                }
                                if (isUDP) {
                                    if (port !== 53)
                                        throw new Error('UDP is not supported');
                                    isDnsQuery = true;
                                }
                                grpcBridge.send(respHeader);
                                const rawData = rawClientData;
                                if (isDnsQuery) {
                                    if (判断是否是木马)
                                        await runtime.转发木马UDP数据(rawData, grpcBridge, 木马UDP上下文, request);
                                    else
                                        await runtime.forwardataudp(rawData, grpcBridge, null, request);
                                }
                                else
                                    await runtime.forwardataTCP(hostname, port, rawData, grpcBridge, null, remoteConnWrapper, yourUUID, request, 反代上下文);
                            }
                        }
                    }
                    if (pendingOffset > 0)
                        pending = pendingOffset < pending.byteLength ? pending.slice(pendingOffset) : new Uint8Array(0);
                    刷新发送队列();
                }
                await 上行写入队列.等待空();
            }
            catch (err) {
                转发失败 = true;
                runtime.log(`[gRPC转发] 处理失败: ${err?.message || err}`);
            }
            finally {
                const 保持木马UDP反代下行 = !转发失败 && isDnsQuery && 判断是否是木马 && 木马UDP上下文.反代地址 && 木马UDP上下文.反代Socket;
                if (保持木马UDP反代下行) {
                    上行写入队列.清空();
                    失效远端连接();
                    释放远端写入器();
                    try {
                        reader.releaseLock();
                    }
                    catch (e) { }
                }
                else {
                    关闭连接();
                }
            }
        },
        cancel() {
            try {
                reader.cancel().catch(() => { });
            }
            catch (e) { }
            关闭连接();
        }
    }), { status: 200, headers: grpcHeaders });
};
  }
];
