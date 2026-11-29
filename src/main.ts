import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { setUnauthorizedHandler } from './api/client';
import { glassSelect } from './directives/glassSelect';
import router from './router';
import { useConfigStore } from './stores/config';
import { useSessionStore } from './stores/session';
import './style.css';
import './styles/checkbox.css';
import './styles/select.css';

const pinia = createPinia();
setUnauthorizedHandler(() => {
  useSessionStore(pinia).invalidate();
  useConfigStore(pinia).clear();
  if (router.currentRoute.value.path !== '/spark') void router.replace('/spark');
});
createApp(App).directive('glass-select', glassSelect).use(pinia).use(router).mount('#app');
