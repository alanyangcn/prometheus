// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.
export const initializers = [
  (runtime) => {
runtime.readSstpUint16 = function readSstpUint16(bytes, offset = 0) {
    return (bytes[offset] << 8) | bytes[offset + 1];
};
  },
  (runtime) => {
runtime.readSstpUint32 = function readSstpUint32(bytes, offset = 0) {
    return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
};
  },
  (runtime) => {
runtime.randomSstpUint16 = function randomSstpUint16() {
    return runtime.readSstpUint16(crypto.getRandomValues(new Uint8Array(2)));
};
  },
  (runtime) => {
runtime.internetChecksum = function internetChecksum(bytes, offset, length) {
    let sum = 0;
    for (let index = offset; index < offset + length - 1; index += 2)
        sum += runtime.readSstpUint16(bytes, index);
    if (length & 1)
        sum += bytes[offset + length - 1] << 8;
    while (sum >> 16)
        sum = (sum & 0xffff) + (sum >> 16);
    return (~sum) & 0xffff;
};
  },
  (runtime) => {
runtime.sstpConnect = async function sstpConnect(proxy, targetHost, targetPort, TCP连接) {
    proxy = { ...proxy, username: proxy.username ?? null, password: proxy.password ?? null };
    let bufferedBytes = runtime.SSTP_EMPTY_BYTES, pppIdentifier = 1, socket = null, reader = null, writer = null;
    let closedSettled = false, resolveClosed, rejectClosed;
    const closed = new Promise((resolve, reject) => {
        resolveClosed = resolve;
        rejectClosed = reject;
    });
    closed.catch(() => { });
    const settleClosed = (settle, value) => {
        if (closedSettled)
            return;
        closedSettled = true;
        settle(value);
    };
    const close = () => {
        try {
            reader?.cancel?.().catch?.(() => { });
        }
        catch (e) { }
        try {
            reader?.releaseLock?.();
        }
        catch (e) { }
        try {
            writer?.close?.().catch?.(() => { });
        }
        catch (e) { }
        try {
            writer?.releaseLock?.();
        }
        catch (e) { }
        try {
            socket?.close?.();
        }
        catch (e) { }
        settleClosed(resolveClosed);
    };
    const readSocketChunk = async () => {
        const { value, done } = await reader.read();
        if (done || !value)
            throw new Error('SSTP socket closed');
        return runtime.数据转Uint8Array(value);
    };
    const readBytes = async (length) => {
        while (bufferedBytes.byteLength < length) {
            const chunk = await readSocketChunk();
            bufferedBytes = bufferedBytes.byteLength ? runtime.拼接字节数据(bufferedBytes, chunk) : chunk;
        }
        const result = bufferedBytes.subarray(0, length);
        bufferedBytes = bufferedBytes.subarray(length);
        return result;
    };
    const readHttpLine = async () => {
        const MAX_HTTP_LINE = 8192;
        for (;;) {
            const lineEnd = bufferedBytes.indexOf(10);
            if (lineEnd >= 0) {
                if (lineEnd > MAX_HTTP_LINE)
                    throw new Error('SSTP HTTP header line too long');
                const line = runtime.textDecoder.decode(bufferedBytes.subarray(0, lineEnd));
                bufferedBytes = bufferedBytes.subarray(lineEnd + 1);
                return line.replace(/\r$/, '');
            }
            if (bufferedBytes.byteLength > MAX_HTTP_LINE)
                throw new Error('SSTP HTTP header line too long');
            const chunk = await readSocketChunk();
            bufferedBytes = bufferedBytes.byteLength ? runtime.拼接字节数据(bufferedBytes, chunk) : chunk;
        }
    };
    const readPacket = async (timeoutMs = runtime.CONNECT_TIMEOUT_MS) => {
        const header = await runtime.withTimeout(readBytes(4), timeoutMs, 'SSTP read timeout');
        const length = runtime.readSstpUint16(header, 2) & 0x0fff;
        if (length < 4)
            throw new Error('Invalid SSTP packet length');
        return {
            isControl: (header[1] & 1) !== 0,
            body: length > 4 ? await runtime.withTimeout(readBytes(length - 4), timeoutMs, 'SSTP packet body read timeout') : runtime.SSTP_EMPTY_BYTES
        };
    };
    const buildSstpDataPacket = pppFrame => {
        const packetLength = 6 + pppFrame.byteLength;
        const packet = new Uint8Array(packetLength);
        packet.set([0x10, 0x00, ((packetLength >> 8) & 0x0f) | 0x80, packetLength & 0xff, 0xff, 0x03]);
        packet.set(pppFrame, 6);
        return packet;
    };
    const buildPppConfigurePacket = (protocol, code, id, options = []) => {
        const optionsLength = options.reduce((size, option) => size + 2 + option.data.byteLength, 0);
        const frame = new Uint8Array(6 + optionsLength);
        const view = new DataView(frame.buffer);
        view.setUint16(0, protocol);
        frame[2] = code;
        frame[3] = id;
        view.setUint16(4, 4 + optionsLength);
        options.reduce((offset, option) => {
            frame[offset] = option.type;
            frame[offset + 1] = 2 + option.data.byteLength;
            frame.set(option.data, offset + 2);
            return offset + 2 + option.data.byteLength;
        }, 6);
        return frame;
    };
    const parsePPPFrame = data => {
        const offset = data.byteLength >= 2 && data[0] === 0xff && data[1] === 0x03 ? 2 : 0;
        if (data.byteLength - offset < 4)
            return null;
        const protocol = runtime.readSstpUint16(data, offset);
        if (protocol === 0x0021)
            return { protocol, ipPacket: data.subarray(offset + 2) };
        if (data.byteLength - offset < 6)
            return null;
        return { protocol, code: data[offset + 2], id: data[offset + 3], payload: data.subarray(offset + 6), rawPacket: data.subarray(offset) };
    };
    const parsePppOptions = data => {
        const options = [];
        for (let offset = 0; offset + 2 <= data.byteLength;) {
            const type = data[offset];
            const length = data[offset + 1];
            if (length < 2 || offset + length > data.byteLength)
                break;
            options.push({ type, data: data.subarray(offset + 2, offset + length) });
            offset += length;
        }
        return options;
    };
    try {
        const serverHost = runtime.stripIPv6Brackets(proxy.hostname);
        const serverPort = proxy.port;
        socket = TCP连接({ hostname: serverHost, port: serverPort }, { secureTransport: 'on', allowHalfOpen: false });
        await runtime.withTimeout(socket.opened, runtime.CONNECT_TIMEOUT_MS, 'SSTP server connection timed out');
        reader = socket.readable.getReader();
        writer = socket.writable.getWriter();
        const displayHost = serverHost.includes(':') ? `[${serverHost}]` : serverHost;
        const httpRequest = runtime.textEncoder.encode(`SSTP_DUPLEX_POST /sra_{BA195980-CD49-458b-9E23-C84EE0ADCD75}/ HTTP/1.1\r\n`
            + `Host: ${Number(serverPort) === 443 ? displayHost : `${displayHost}:${serverPort}`}\r\n`
            + 'Content-Length: 18446744073709551615\r\n'
            + `SSTPCORRELATIONID: {${crypto.randomUUID()}}\r\n\r\n`);
        const encapsulatedProtocol = new Uint8Array(2);
        new DataView(encapsulatedProtocol.buffer).setUint16(0, 1);
        const maximumReceiveUnit = new Uint8Array(2);
        new DataView(maximumReceiveUnit.buffer).setUint16(0, 1500);
        const sstpConnectRequest = new Uint8Array(12 + encapsulatedProtocol.byteLength);
        const sstpConnectView = new DataView(sstpConnectRequest.buffer);
        sstpConnectRequest[0] = 0x10;
        sstpConnectRequest[1] = 0x01;
        sstpConnectView.setUint16(2, sstpConnectRequest.byteLength | 0x8000);
        sstpConnectView.setUint16(4, 0x0001);
        sstpConnectView.setUint16(6, 1);
        sstpConnectRequest[9] = 1;
        sstpConnectView.setUint16(10, 4 + encapsulatedProtocol.byteLength);
        sstpConnectRequest.set(encapsulatedProtocol, 12);
        await runtime.withTimeout(writer.write(runtime.拼接字节数据(httpRequest, sstpConnectRequest, buildSstpDataPacket(buildPppConfigurePacket(0xc021, 1, pppIdentifier++, [
            { type: 1, data: maximumReceiveUnit }
        ])))), runtime.CONNECT_TIMEOUT_MS, 'SSTP HTTP handshake request timed out');
        const statusLine = await runtime.withTimeout(readHttpLine(), runtime.CONNECT_TIMEOUT_MS, 'SSTP HTTP handshake timed out');
        for (let headerCount = 0; ; headerCount++) {
            if (headerCount >= 64)
                throw new Error('SSTP HTTP response has too many headers');
            const line = await runtime.withTimeout(readHttpLine(), runtime.CONNECT_TIMEOUT_MS, 'SSTP HTTP header read timed out');
            if (line === '')
                break;
        }
        if (!/HTTP\/\d(?:\.\d)?\s+2\d\d/i.test(statusLine))
            throw new Error(`SSTP HTTP handshake failed: ${statusLine || 'invalid status'}`);
        let localLcpAcked = false, peerLcpAcked = false, papRequired = false, papSent = false, papDone = false, ipcpStarted = false, ipcpFinished = false, sourceIp = null;
        const sendPapIfReady = async () => {
            if (!localLcpAcked || !peerLcpAcked || !papRequired || papSent)
                return;
            if (proxy.username === null || proxy.password === null)
                throw new Error('SSTP server requires PAP authentication');
            const username = runtime.textEncoder.encode(proxy.username);
            const password = runtime.textEncoder.encode(proxy.password);
            if (username.byteLength > 255 || password.byteLength > 255)
                throw new Error('SSTP username/password is too long');
            const papLength = 6 + username.byteLength + password.byteLength;
            const frame = new Uint8Array(2 + papLength);
            const view = new DataView(frame.buffer);
            view.setUint16(0, 0xc023);
            frame[2] = 1;
            frame[3] = pppIdentifier++;
            view.setUint16(4, papLength);
            frame[6] = username.byteLength;
            frame.set(username, 7);
            frame[7 + username.byteLength] = password.byteLength;
            frame.set(password, 8 + username.byteLength);
            await runtime.withTimeout(writer.write(buildSstpDataPacket(frame)), runtime.CONNECT_TIMEOUT_MS, 'SSTP PAP authentication request timed out');
            papSent = true;
        };
        const startIpcpIfReady = async () => {
            if (!localLcpAcked || !peerLcpAcked || ipcpStarted || (papRequired && !papDone))
                return;
            await runtime.withTimeout(writer.write(buildSstpDataPacket(buildPppConfigurePacket(0x8021, 1, pppIdentifier++, [
                { type: 3, data: new Uint8Array(4) }
            ]))), runtime.CONNECT_TIMEOUT_MS, 'SSTP IPCP request timed out');
            ipcpStarted = true;
        };
        for (let round = 0; round < 50 && !ipcpFinished; round++) {
            const packet = await readPacket(runtime.CONNECT_TIMEOUT_MS);
            if (packet.isControl)
                continue;
            const ppp = parsePPPFrame(packet.body);
            if (!ppp)
                continue;
            if (ppp.protocol === 0xc021) {
                if (ppp.code === 1) {
                    const authOption = parsePppOptions(ppp.payload).find(option => option.type === 3);
                    if (authOption?.data?.byteLength >= 2) {
                        const authProtocol = runtime.readSstpUint16(authOption.data);
                        if (authProtocol !== 0xc023)
                            throw new Error(`SSTP unsupported PPP authentication protocol: 0x${authProtocol.toString(16)}`);
                        papRequired = true;
                    }
                    const ack = new Uint8Array(ppp.rawPacket);
                    ack[2] = 2;
                    await runtime.withTimeout(writer.write(buildSstpDataPacket(ack)), runtime.CONNECT_TIMEOUT_MS, 'SSTP LCP Configure-Ack timed out');
                    peerLcpAcked = true;
                    await sendPapIfReady();
                    await startIpcpIfReady();
                }
                else if (ppp.code === 2) {
                    localLcpAcked = true;
                    await sendPapIfReady();
                    await startIpcpIfReady();
                }
                continue;
            }
            if (ppp.protocol === 0xc023) {
                if (ppp.code === 2) {
                    papDone = true;
                    await startIpcpIfReady();
                }
                else if (ppp.code === 3)
                    throw new Error('SSTP PAP authentication failed');
                continue;
            }
            if (ppp.protocol === 0x8021) {
                if (ppp.code === 1) {
                    const ack = new Uint8Array(ppp.rawPacket);
                    ack[2] = 2;
                    await runtime.withTimeout(writer.write(buildSstpDataPacket(ack)), runtime.CONNECT_TIMEOUT_MS, 'SSTP IPCP Configure-Ack timed out');
                    await startIpcpIfReady();
                }
                else if (ppp.code === 3) {
                    const addressOption = parsePppOptions(ppp.payload).find(option => option.type === 3);
                    if (addressOption?.data?.byteLength === 4) {
                        sourceIp = [...addressOption.data].join('.');
                        await runtime.withTimeout(writer.write(buildSstpDataPacket(buildPppConfigurePacket(0x8021, 1, pppIdentifier++, [
                            { type: 3, data: addressOption.data }
                        ]))), runtime.CONNECT_TIMEOUT_MS, 'SSTP IPCP address request timed out');
                        ipcpStarted = true;
                    }
                }
                else if (ppp.code === 2) {
                    const addressOption = parsePppOptions(ppp.payload).find(option => option.type === 3);
                    if (addressOption?.data?.byteLength === 4)
                        sourceIp = [...addressOption.data].join('.');
                    ipcpFinished = true;
                }
            }
        }
        if (!sourceIp)
            throw new Error('SSTP did not assign an IPv4 address');
        const target = runtime.stripIPv6Brackets(targetHost);
        let targetIp = runtime.isIPv4(target) ? target : null;
        if (!targetIp) {
            const records = await runtime.queryDns(target, 'A');
            const recordData = records.find(item => item.type === 1 && runtime.isIPv4(item.data))?.data;
            targetIp = typeof recordData === 'string' ? recordData : null;
        }
        if (!targetIp)
            throw new Error(`Could not resolve ${targetHost} to an IPv4 address for SSTP`);
        const sourcePort = 10000 + (runtime.randomSstpUint16() % 50000);
        const sourceAddress = new Uint8Array(String(sourceIp || '').split('.').map(Number));
        const destinationAddress = new Uint8Array(String(targetIp || '').split('.').map(Number));
        let sequenceNumber = runtime.readSstpUint32(crypto.getRandomValues(new Uint8Array(4)));
        let acknowledgementNumber = 0;
        const ipHeaderTemplate = new Uint8Array(20);
        ipHeaderTemplate.set([0x45, 0x00, 0x00, 0x00, 0x00, 0x00, 0x40, 0x00, 64, 6]);
        ipHeaderTemplate.set(sourceAddress, 12);
        ipHeaderTemplate.set(destinationAddress, 16);
        const tcpPseudoHeader = new Uint8Array(1432);
        tcpPseudoHeader.set(sourceAddress);
        tcpPseudoHeader.set(destinationAddress, 4);
        tcpPseudoHeader[9] = 6;
        const buildTcpFrame = (flags, payload = runtime.SSTP_EMPTY_BYTES) => {
            const bytes = runtime.数据转Uint8Array(payload);
            const payloadLength = bytes.byteLength;
            const tcpLength = 20 + payloadLength;
            const ipLength = 20 + tcpLength;
            const sstpLength = 8 + ipLength;
            const frame = new Uint8Array(sstpLength);
            const view = new DataView(frame.buffer);
            frame.set([0x10, 0x00, ((sstpLength >> 8) & 0x0f) | 0x80, sstpLength & 0xff, 0xff, 0x03, 0x00, 0x21]);
            frame.set(ipHeaderTemplate, 8);
            view.setUint16(10, ipLength);
            view.setUint16(12, runtime.randomSstpUint16());
            view.setUint16(18, runtime.internetChecksum(frame, 8, 20));
            view.setUint16(28, sourcePort);
            view.setUint16(30, targetPort);
            view.setUint32(32, sequenceNumber);
            view.setUint32(36, acknowledgementNumber);
            frame[40] = 0x50;
            frame[41] = flags;
            view.setUint16(42, 65535);
            if (payloadLength)
                frame.set(bytes, 48);
            tcpPseudoHeader[10] = tcpLength >> 8;
            tcpPseudoHeader[11] = tcpLength & 0xff;
            tcpPseudoHeader.set(frame.subarray(28, 28 + tcpLength), 12);
            view.setUint16(44, runtime.internetChecksum(tcpPseudoHeader, 0, 12 + tcpLength));
            return frame;
        };
        const matchIncomingIpPacket = ipPacket => {
            if (ipPacket.byteLength < 40 || ipPacket[9] !== 6)
                return null;
            const ipHeaderLength = (ipPacket[0] & 0x0f) * 4;
            if (ipHeaderLength < 20 || ipPacket.byteLength < ipHeaderLength + 20)
                return null;
            const totalLength = Math.min(ipPacket.byteLength, runtime.readSstpUint16(ipPacket, 2) || ipPacket.byteLength);
            if (totalLength < ipHeaderLength + 20)
                return null;
            if (runtime.readSstpUint16(ipPacket, ipHeaderLength) !== targetPort)
                return null;
            if (runtime.readSstpUint16(ipPacket, ipHeaderLength + 2) !== sourcePort)
                return null;
            const tcpHeaderLength = ((ipPacket[ipHeaderLength + 12] >> 4) & 0x0f) * 4;
            if (tcpHeaderLength < 20 || ipHeaderLength + tcpHeaderLength > totalLength)
                return null;
            return {
                flags: ipPacket[ipHeaderLength + 13],
                sequence: runtime.readSstpUint32(ipPacket, ipHeaderLength + 4),
                payloadOffset: ipHeaderLength + tcpHeaderLength,
                payloadEnd: totalLength
            };
        };
        await runtime.withTimeout(writer.write(buildTcpFrame(0x02)), runtime.CONNECT_TIMEOUT_MS, 'SSTP TCP SYN write timed out');
        sequenceNumber = (sequenceNumber + 1) >>> 0;
        let tcpReady = false;
        for (let attempt = 0; attempt < 30; attempt++) {
            const packet = await readPacket(runtime.CONNECT_TIMEOUT_MS);
            if (packet.isControl)
                continue;
            const ppp = parsePPPFrame(packet.body);
            if (!ppp || ppp.protocol !== 0x0021)
                continue;
            const tcp = matchIncomingIpPacket(ppp.ipPacket);
            if (!tcp || (tcp.flags & 0x12) !== 0x12)
                continue;
            acknowledgementNumber = (tcp.sequence + 1) >>> 0;
            await runtime.withTimeout(writer.write(buildTcpFrame(0x10)), runtime.CONNECT_TIMEOUT_MS, 'SSTP TCP ACK write timed out');
            tcpReady = true;
            break;
        }
        if (!tcpReady)
            throw new Error('TCP handshake through SSTP timed out');
        let streamController = null;
        const readable = new ReadableStream({
            start(controller) {
                streamController = controller;
            },
            cancel() {
                close();
            }
        });
        (async () => {
            try {
                let pendingChunks = [], pendingLength = 0;
                const flush = () => {
                    if (!pendingLength)
                        return;
                    if (!streamController)
                        throw new Error('SSTP readable stream is not ready');
                    streamController.enqueue(pendingChunks.length === 1 ? pendingChunks[0] : runtime.拼接字节数据(...pendingChunks));
                    pendingChunks = [];
                    pendingLength = 0;
                    writer.write(buildTcpFrame(0x10)).catch(() => { });
                };
                for (;;) {
                    const packet = await readPacket(60000);
                    if (packet.isControl)
                        continue;
                    const ppp = parsePPPFrame(packet.body);
                    if (!ppp || ppp.protocol !== 0x0021)
                        continue;
                    const incoming = matchIncomingIpPacket(ppp.ipPacket);
                    if (!incoming)
                        continue;
                    if (incoming.payloadOffset < incoming.payloadEnd) {
                        const payload = ppp.ipPacket.subarray(incoming.payloadOffset, incoming.payloadEnd);
                        if (payload.byteLength) {
                            acknowledgementNumber = (incoming.sequence + payload.byteLength) >>> 0;
                            pendingChunks.push(new Uint8Array(payload));
                            pendingLength += payload.byteLength;
                        }
                    }
                    if (incoming.flags & 0x04) {
                        flush();
                        const controller = streamController;
                        if (controller) {
                            try {
                                controller.close();
                            }
                            catch (e) { }
                        }
                        close();
                        return;
                    }
                    if (incoming.flags & 0x01) {
                        flush();
                        acknowledgementNumber = (acknowledgementNumber + 1) >>> 0;
                        writer.write(buildTcpFrame(0x11)).catch(() => { });
                        const controller = streamController;
                        if (controller) {
                            try {
                                controller.close();
                            }
                            catch (e) { }
                        }
                        close();
                        return;
                    }
                    if (bufferedBytes.byteLength < 4 || pendingLength >= 32768)
                        flush();
                }
            }
            catch (error) {
                const controller = streamController;
                if (controller) {
                    try {
                        controller.error(error);
                    }
                    catch (e) { }
                }
                settleClosed(rejectClosed, error);
                close();
            }
        })();
        const writable = new WritableStream({
            async write(chunk) {
                const bytes = runtime.数据转Uint8Array(chunk);
                if (!bytes.byteLength)
                    return;
                if (bytes.byteLength <= runtime.SSTP_TCP_MSS) {
                    await writer.write(buildTcpFrame(0x18, bytes));
                    sequenceNumber = (sequenceNumber + bytes.byteLength) >>> 0;
                    return;
                }
                const frames = [];
                for (let offset = 0; offset < bytes.byteLength; offset += runtime.SSTP_TCP_MSS) {
                    const segment = bytes.subarray(offset, Math.min(offset + runtime.SSTP_TCP_MSS, bytes.byteLength));
                    frames.push(buildTcpFrame(0x18, segment));
                    sequenceNumber = (sequenceNumber + segment.byteLength) >>> 0;
                }
                await writer.write(runtime.拼接字节数据(...frames));
            },
            close() {
                return writer.write(buildTcpFrame(0x11)).catch(() => { });
            },
            abort(error) {
                close();
                if (error)
                    settleClosed(rejectClosed, error);
            }
        });
        return { readable, writable, closed, close };
    }
    catch (error) {
        close();
        throw error;
    }
};
  }
];
