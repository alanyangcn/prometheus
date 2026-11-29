import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { Session } from '../../shared/config';
export const useSessionStore = defineStore('session', () => {
  const state = ref<Session>({ configured: false, authenticated: false, storage: false });
  const loaded = ref(false);
  let pending: Promise<Session> | null = null;
  async function refresh(force = false): Promise<Session> {
    if (!force && loaded.value) return state.value;
    if (!pending) {
      pending = api<Session>('/api/session')
        .then(result => { state.value = result; loaded.value = true; return result; })
        .finally(() => { pending = null; });
    }
    return pending;
  }
  async function login(password: string) { await api('/api/login', { password }); await refresh(true); }
  async function logout() { await api('/api/logout', {}); state.value.authenticated = false; loaded.value = true; }
  function invalidate() { state.value.authenticated = false; loaded.value = false; }
  return { state, loaded, refresh, login, logout, invalidate };
});
