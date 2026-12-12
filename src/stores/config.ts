import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { Configuration } from '../../shared/config';

export const useConfigStore = defineStore('config', () => {
  const data = ref<Configuration | null>(null);
  let pending: { controller: AbortController; writing: boolean; result: Promise<Configuration> } | null = null;

  function start(writing: boolean, request: (signal: AbortSignal) => Promise<Configuration>) {
    const controller = new AbortController();
    const result = request(controller.signal).then(config => {
      controller.signal.throwIfAborted();
      data.value = config;
      return config;
    }).finally(() => {
      if (pending?.controller === controller) pending = null;
    });
    pending = { controller, writing, result };
    return result;
  }

  async function load(force = false): Promise<Configuration> {
    if (pending) return pending.result;
    if (!force && data.value) return data.value;
    return start(false, signal => api<Configuration>('/api/config', undefined, signal));
  }

  async function write(reset: boolean, value: Configuration) {
    if (pending?.writing) throw new Error('配置正在保存，请稍后再试');
    pending?.controller.abort();
    await start(true, async signal => {
      if (reset) return api<Configuration>('/api/config/reset', {}, signal);
      const response = await api<{ config?: Configuration }>('/api/config', value, signal);
      return response?.config ?? api<Configuration>('/api/config', undefined, signal);
    });
  }

  function clear() {
    pending?.controller.abort();
    pending = null;
    data.value = null;
  }
  return { data, load, save: (value: Configuration) => write(false, value), reset: () => write(true, {}), clear };
});
