import { ref, onMounted, onUnmounted } from 'vue';

export function useTheme() {
  const themeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function savedTheme() { try { return localStorage.getItem('prometheus-theme'); } catch { return null; } }
  const initialSaved = savedTheme();
  const dark = ref(initialSaved ? initialSaved === 'dark' : themeQuery.matches);
  function applyTheme(value: boolean) {
    dark.value = value;
    document.documentElement.dataset.theme = value ? 'dark' : 'light';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = value ? '#0f172a' : '#242044';
  }
  applyTheme(dark.value);
  function followSystem(event: MediaQueryListEvent) { if (!savedTheme()) applyTheme(event.matches); }
  function toggleTheme() {
    applyTheme(!dark.value);
    try { localStorage.setItem('prometheus-theme', dark.value ? 'dark' : 'light'); } catch { /* Storage may be disabled. */ }
  }
  onMounted(() => themeQuery.addEventListener('change', followSystem));
  onUnmounted(() => themeQuery.removeEventListener('change', followSystem));

  return { dark, toggleTheme };
}
