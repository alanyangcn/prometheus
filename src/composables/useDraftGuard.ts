import { inject, onBeforeUnmount, provide, type InjectionKey } from 'vue';

type Guard = () => Promise<boolean>;
const register: InjectionKey<(guard: Guard) => () => void> = Symbol('draftGuard');

export function provideDraftGuard() {
  let current: Guard | undefined;
  provide(register, guard => {
    current = guard;
    return () => { if (current === guard) current = undefined; };
  });
  return () => current?.() ?? Promise.resolve(true);
}

export function useDraftGuard(guard: Guard) {
  const unregister = inject(register)?.(guard);
  if (unregister) onBeforeUnmount(unregister);
}
