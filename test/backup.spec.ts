import { expect, it } from 'vitest';
import { decryptBackup, encryptBackup, fileLimit, portableConfig, previewBackup } from '../src/features/configuration/backup';

const config = {
  TIME: 'now', HOST: 'instance', UUID: 'id', PATH: '/old', LINK: 'private', HOSTS: ['example.org'],
  完整节点路径: 'generated', 加载时间: '1ms', 优选订阅生成: { SUBNAME: 'test', TOKEN: 'secret' },
  反代: { SOCKS5: { 账号: 'test-credential', 启用: null } }, ECHConfig: { SNI: 'example.org' },
};
const password = 'test-only-backup-password';

it('excludes derived fields and identity and only previews changed groups', () => {
  const patch = portableConfig(config);
  expect(Object.keys(patch).sort()).toEqual(['PATH','HOSTS','优选订阅生成','反代','ECHConfig'].sort());
  expect(patch.优选订阅生成).toEqual({ SUBNAME: 'test' });
  expect(config.优选订阅生成.TOKEN).toBe('secret');
  expect(previewBackup(patch, config).changes).toEqual([]);
  expect(previewBackup({ ...patch, PATH: '/new', ECHConfig: { SNI: null } }, config).changes).toEqual(['节点设置']);
});

it('rejects reserved and unknown fields, malformed groups and invalid sizes', async () => {
  for (const value of [{}, { UUID: 'other' }, { 优选订阅生成: { TOKEN: 'other' } }, { HOSTS: [3] },
    { 反代: 'wrong' }, { PATH: 3 }, JSON.parse('{"__proto__":{"bad":true}}')]) {
    expect(() => previewBackup(value, config)).toThrow('不兼容');
  }
  await expect(encryptBackup(config, 'short')).rejects.toThrow('至少');
  await expect(decryptBackup(new Blob([new Uint8Array(fileLimit + 1)]), password, config)).rejects.toThrow('大小');
  await expect(decryptBackup(new Blob(['bad'.repeat(30)]), password, config)).rejects.toThrow('格式');
});

it('roundtrips encrypted data, randomizes exports and rejects bad credentials or tampering', async () => {
  const blob = await encryptBackup(config, password);
  const second = await encryptBackup(config, password);
  expect(await blob.text()).not.toContain('test-credential');
  expect(await blob.text()).not.toEqual(await second.text());
  expect((await decryptBackup(blob, password, config)).patch).toEqual(portableConfig(config));
  await expect(decryptBackup(blob, 'wrong-password', config)).rejects.toThrow('口令');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  bytes[bytes.length - 1] ^= 1;
  await expect(decryptBackup(new Blob([bytes]), password, config)).rejects.toThrow('损坏');
});
