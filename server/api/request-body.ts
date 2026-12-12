const limit = 1024 * 1024;
export class BodyTooLarge extends Error {
  constructor() { super('请求体不能超过 1 MiB'); }
}

export async function limitedText(request: Request): Promise<string> {
  if (Number(request.headers.get('content-length')) > limit) throw new BodyTooLarge();
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        throw new BodyTooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
