import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRuntime } from '../server/runtime';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function fixture(bytes = false) {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const readable = new ReadableStream<Uint8Array>({
    ...(bytes ? { type: 'bytes' as const } : {}),
    start(controller) { source = controller as ReadableStreamDefaultController<Uint8Array>; },
    cancel,
  });
  const socket = { readable, writable: new WritableStream(), close: vi.fn(), opened: Promise.resolve() };
  const sent: Uint8Array[] = [];
  const ws = { readyState: WebSocket.OPEN, close: vi.fn(), send(data: Uint8Array) { sent.push(data.slice()); } };
  const retry = vi.fn();
  const runtime = createRuntime();
  const run = (current = () => true) => runtime.connectStreams(socket, ws, Uint8Array.of(0, 0), retry, current, null,
    { media: true, firstByteTimeout: 3000 });
  return { runtime, socket, ws, sent, source, cancel, retry, run };
}

it.each([true, false])('immediately forwards media, drains tails and preserves order across idle gaps (BYOB %s)', async bytes => {
  const f = fixture(bytes);
  const done = f.run();
  f.source.enqueue(Uint8Array.of(1));
  await vi.advanceTimersByTimeAsync(0);
  expect(f.sent).toEqual([Uint8Array.of(0, 0, 1)]);
  f.source.enqueue(Uint8Array.of(2));
  await vi.advanceTimersByTimeAsync(1);
  expect(f.sent[1]).toEqual(Uint8Array.of(2));
  await vi.advanceTimersByTimeAsync(15000);
  expect(f.cancel).not.toHaveBeenCalled();
  f.source.enqueue(Uint8Array.of(3));
  f.source.enqueue(new Uint8Array(32768).fill(4));
  f.source.close();
  await done;
  expect(f.sent.map(chunk => [chunk.length, chunk[0]])).toEqual([[3, 0], [1, 2], [1, 3], [32768, 4]]);
  expect(f.retry).not.toHaveBeenCalled();
});

it.each([true, false])('retries a silent upstream only once (BYOB %s)', async bytes => {
  const f = fixture(bytes);
  const done = f.run();
  await vi.advanceTimersByTimeAsync(2999);
  expect(f.cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await done;
  expect(f.retry).toHaveBeenCalledTimes(1);
  expect(f.ws.close).not.toHaveBeenCalled();
});

it('does not retry superseded connections', async () => {
  const f = fixture();
  const done = f.run(() => false);
  await vi.advanceTimersByTimeAsync(4000);
  f.source.close();
  await done;
  expect(f.retry).not.toHaveBeenCalled();
  expect(f.ws.close).not.toHaveBeenCalled();
});

it.each([
  ['video.twimg.com', 0, true, 3000],
  ['pbs.twimg.com', 1, true, 0],
  ['nottwimg.com', 0, false, 0],
] as const)('limits handshake timeout to standalone media hellos on %s', async (host, extra, media, firstByteTimeout) => {
  const { runtime, ws, socket } = fixture();
  const connect = vi.fn(async () => {});
  Object.assign(runtime, { 创建请求TCP连接器: () => () => socket, 预加载竞速拨号: false, TCP并发拨号数: 1, connectStreams: connect });
  const hello = new Uint8Array(50 + extra);
  hello.set([22, 3, 1, 0, 45, 1, 0, 0, 41]);
  await runtime.forwardataTCP(host, 443, hello, ws, null, {}, '');
  expect(connect).toHaveBeenCalledWith(socket, ws, expect.any(Function), expect.any(Function), expect.any(Function),
    expect.any(Object), { media, firstByteTimeout });
});
