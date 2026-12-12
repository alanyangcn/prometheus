import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { Session } from '../../shared/config';
export const useSessionStore = defineStore('session', () => {
  const state = ref<Session>({ configured: false, authenticated: false, storage: false });
  const loaded = ref(false);
  let pending: Promise<Session> | null = null;
  let controller: AbortController | null = null;
  function cancelRefresh() {
    controller?.abort();
    controller = null;
    pending = null;
  }
  async function refresh(force = false): Promise<Session> {
    if (force) cancelRefresh();
    if (!force && loaded.value) return state.value;
    if (!pending) {
      const current = new AbortController();
      controller = current;
      pending = api<Session>('/api/session', undefined, current.signal)
        .then(result => {
          current.signal.throwIfAborted();
          state.value = result;
          loaded.value = true;
          return result;
        })
        .finally(() => {
          if (controller === current) {
            controller = null;
            pending = null;
          }
        });
    }
    return pending;
  }
  async function login(password: string) { await api('/api/login', { password }); await refresh(true); }
  async function logout() { await api('/api/logout', {}); invalidate(); loaded.value = true; }
  function invalidate() { cancelRefresh(); state.value.authenticated = false; loaded.value = false; }
  return { state, loaded, refresh, login, logout, invalidate };
});
