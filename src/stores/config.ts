import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { Configuration } from '../../shared/config';

export const useConfigStore = defineStore('config', () => {
  const data = ref<Configuration | null>(null);
  let version: string | undefined;
  let stale = false;
  function received(value: string | null) { version = value ?? undefined; }
  let pending: { controller: AbortController; writing: boolean; result: Promise<Configuration> } | null = null;

  function start(writing: boolean, request: (signal: AbortSignal) => Promise<Configuration>) {
    const controller = new AbortController();
    const result = request(controller.signal).then(config => {
      controller.signal.throwIfAborted();
      stale = false;
      data.value = config;
      return config;
    }).catch(error => {
      if (writing && !controller.signal.aborted) stale = true;
      throw error;
    }).finally(() => {
      if (pending?.controller === controller) pending = null;
    });
    pending = { controller, writing, result };
    return result;
  }

  async function load(force = false): Promise<Configuration> {
    if (pending) return pending.result;
    if (!force && !stale && data.value) return data.value;
    return start(false, signal => api<Configuration>('/api/config', undefined, signal, { received }));
  }

  async function resetVersion() {
    if (pending) await pending.result;
    if (version && !stale) return version;
    // A separate version check must not advance the base version of an open draft.
    const result = await api<{ version: string }>('/api/config?versionOnly=1');
    if (!result.version) throw new Error('无法核对配置版本，请刷新后再试');
    return result.version;
  }

  async function write(reset: boolean, value: Configuration, expected = version) {
    if (pending?.writing) throw new Error('配置正在保存，请稍后再试');
    pending?.controller.abort();
    await start(true, async signal => {
      if (reset) return api<Configuration>('/api/config/reset', {}, signal, { expected, received });
      const response = await api<{ config?: Configuration }>('/api/config', value, signal, { expected, received });
      return response?.config ?? api<Configuration>('/api/config', undefined, signal, { received });
    });
  }

  function clear() {
    pending?.controller.abort();
    pending = null;
    version = undefined;
    data.value = null;
  }
  return { data, load, save: (value: Configuration) => write(false, value), resetVersion, reset: (expected?: string) => write(true, {}, expected), clear };
});
