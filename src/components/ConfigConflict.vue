<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { Configuration } from '../../shared/config';
import { VersionConflict } from '../api/client';
import { useConfigStore } from '../stores/config';
import { vGlassDialog } from '../features/appearance/glassDialog';
import { recoverDraft } from '../features/configuration/recover';
import { snapshot } from '../stores/snapshot';
import { useToastMessage } from '../composables/useToast';

const props = defineProps<{
  draft: Configuration | null;
  reloadAddresses?: (keep: boolean) => Promise<void>;
}>();
const emit = defineEmits<{ resolved: [draft: Configuration] }>();
const store = useConfigStore();
const dialog = ref<HTMLDialogElement | null>(null);
const busy = ref(false), address = ref(false), error = ref(''), warning = ref('');
const fields = ref<string[]>([]);
const notice = useToastMessage('success');

function open(cause: unknown, partial = false) {
  if (!(cause instanceof VersionConflict)) return false;
  fields.value = [];
  address.value = cause.resource === 'addresses';
  error.value = '';
  warning.value = partial ? '地址库已保存，订阅设置尚未保存。' : '';
  dialog.value?.showModal();
  return true;
}
async function resolve(keep: boolean) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    if (address.value && props.reloadAddresses) {
      await props.reloadAddresses(keep);
    } else {
      if (!store.data || !props.draft) throw new Error('当前草稿不可用');
      const base = store.data, draft = props.draft;
      const latest = await store.load(true);
      if (!dialog.value) return;
      const { result, conflicts } = keep ? recoverDraft(base, draft, latest) : { result: snapshot(latest), conflicts: [] };
      emit('resolved', result);
      if (conflicts.length) {
        warning.value = '以下字段在两端都有修改，草稿中保留了本地值。请核对后再保存。';
        fields.value = conflicts;
        return;
      }
    }
    dialog.value?.close();
    notice.value = keep ? '已加载最新版本，草稿未提交，请核对后保存' : '已使用服务器版本';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '重新加载失败';
  } finally { busy.value = false; }
}
defineExpose({ open });
onBeforeUnmount(() => dialog.value?.close());
</script>
<template>
  <Teleport to="body">
    <dialog ref="dialog" v-glass-dialog class="glass-dialog conflict-dialog" aria-labelledby="conflict-title"
      :aria-busy="busy" @cancel="busy && $event.preventDefault()">
      <h2 id="conflict-title">{{ address ? '地址库' : '配置' }}已有新版本</h2>
      <p v-if="warning">{{ warning }}</p>
      <template v-if="fields.length">
        <ul><li v-for="field in fields" :key="field">{{ field }}</li></ul>
        <button type="button" @click="dialog?.close()">返回核对</button>
      </template>
      <template v-else>
        <p>{{ address ? '保留草稿会保留整份本地地址列表。再次保存时，它将替换服务器列表。其他设置不受影响。' : '保留草稿会将你修改的字段带到最新配置中。未修改的字段使用服务器值。' }}加载后不会自动保存。</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="actions">
          <button type="button" :disabled="busy" @click="resolve(true)">加载新版并保留草稿</button>
          <button type="button" class="secondary" :disabled="busy" @click="resolve(false)">放弃草稿并加载新版</button>
          <button type="button" class="secondary" :disabled="busy" @click="dialog?.close()">暂不处理</button>
        </div>
      </template>
    </dialog>
  </Teleport>
</template>
<style scoped>
.conflict-dialog { width: min(480px, calc(100vw - 32px)); overflow-wrap: anywhere; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
