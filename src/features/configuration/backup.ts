import type { Configuration, JsonValue } from '../../../shared/config';

const encoder = new TextEncoder();
// Version 1: authenticated magic, 16-byte salt, 12-byte IV, AES-GCM ciphertext and tag.
const magic = encoder.encode('PROM-BACKUP-1\n');
const headerSize = magic.length + 16 + 12;
const payloadLimit = 1024 * 1024;
export const fileLimit = payloadLimit + headerSize + 16;

const groups = {
  节点设置: ['HOSTS', 'PATH', 'ALPN', '协议类型', '传输协议', 'gRPC模式', 'gRPCUserAgent', '跳过证书验证',
    '启用0RTT', 'TLS分片', '随机路径', 'ECH', 'ECHConfig', 'SS', 'Fingerprint'],
  订阅来源: ['优选订阅生成'],
  订阅转换: ['订阅转换配置'],
  上游代理: ['反代'],
};

function record(value: unknown): value is Configuration {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function portableConfig(config: Configuration): Configuration {
  const result: Configuration = {};
  for (const key of Object.values(groups).flat()) {
    if (Object.hasOwn(config, key)) result[key] = config[key];
  }
  const sub = result.优选订阅生成;
  if (record(sub)) {
    const copy = { ...sub };
    delete copy.TOKEN;
    result.优选订阅生成 = copy;
  }
  return result;
}

const nullable = new Set(['TLS分片', 'ECHConfig.SNI', '优选订阅生成.SUB', '反代.SOCKS5.启用']);
function compatible(value: JsonValue, model: JsonValue, path: string): boolean {
  if (nullable.has(path)) return value === null || typeof value === 'string' ||
    (path === '反代.SOCKS5.启用' && value === false);
  if (record(model)) {
    return record(value) && Object.entries(value).every(([key, child]) =>
      !['__proto__', 'prototype', 'constructor'].includes(key) && Object.hasOwn(model, key) &&
      compatible(child, model[key], path ? path + '.' + key : key));
  }
  if (Array.isArray(model)) return Array.isArray(value) && value.every(item => typeof item === 'string');
  return model === null ? value === null : typeof value === typeof model;
}

export function previewBackup(value: unknown, current: Configuration) {
  const model = portableConfig(current);
  if (!record(value) || !Object.keys(value).length || !compatible(value, model, '')) {
    throw new Error('备份字段与当前配置不兼容');
  }
  const changes = Object.entries(groups).filter(([, keys]) => keys.some(key =>
    Object.hasOwn(value, key) && JSON.stringify(value[key]) !== JSON.stringify(model[key])
  )).map(([label]) => label);
  return { patch: value, changes };
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (!crypto.subtle) throw new Error('请在 HTTPS 安全环境中使用备份功能');
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(config: Configuration, password: string) {
  if (password.trim().length < 12) throw new Error('备份口令至少需要 12 个字符');
  const payload = encoder.encode(JSON.stringify(portableConfig(config)));
  if (payload.byteLength > payloadLimit) throw new Error('配置超过 1 MiB，无法通过管理接口恢复');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: magic },
    await derive(password, salt), payload);
  return new Blob([magic, salt, iv, ciphertext], { type: 'application/octet-stream' });
}

export async function decryptBackup(file: Blob, password: string, current: Configuration) {
  if (file.size > fileLimit || file.size <= headerSize + 16) throw new Error('备份文件大小无效');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!magic.every((byte, index) => bytes[index] === byte)) throw new Error('不支持的备份格式或版本');
  const key = await derive(password, bytes.slice(magic.length, magic.length + 16));
  const iv = bytes.slice(headerSize - 12, headerSize);
  let parsed: unknown;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: magic }, key, bytes.subarray(headerSize));
    parsed = JSON.parse(new TextDecoder().decode(plain));
  } catch { throw new Error('口令错误或备份文件已损坏'); }
  return previewBackup(parsed, current);
}
