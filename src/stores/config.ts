import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { Configuration } from '../../shared/config';
export const useConfigStore = defineStore('config', () => {
  const data = ref<Configuration | null>(null);
  let pending: Promise<Configuration> | null = null;
  async function load(force = false): Promise<Configuration> {
    if (!force && data.value) return data.value;
    if (!pending) {
      pending = api<Configuration>('/api/config')
        .then(result => { data.value = result; return result; })
        .finally(() => { pending = null; });
    }
    return pending;
  }
  async function save(value: Configuration) {
    const response = await api<{ success?: boolean; config?: Configuration }>('/api/config', value);
    if (response && typeof response === 'object' && response.config) data.value = response.config;
    else await load(true);
  }
  async function reset() { data.value = await api<Configuration>('/api/config/reset', {}); }
  function clear() { data.value = null; }
  return { data, load, save, reset, clear };
});
