<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
import { VersionConflict } from '../api/client';
import { showToast } from '../composables/useToast';
import { vGlassDialog } from '../features/appearance/glassDialog';
import { decryptBackup, encryptBackup, type previewBackup } from '../features/configuration/backup';
import { downloadBlob } from '../features/tools/download';
import { useConfigStore } from '../stores/config';

const store = useConfigStore();
const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const restoring = ref(false), busy = ref(false), error = ref('');
const password = ref(''), repeat = ref('');
const preview = shallowRef<ReturnType<typeof previewBackup> | null>(null);

function clear() {
  password.value = repeat.value = error.value = '';
  preview.value = null;
  if (input.value) input.value.value = '';
}
function open(restore: boolean) {
  clear();
  restoring.value = restore;
  nextTick(() => dialog.value?.showModal());
}
async function refresh() {
  if (busy.value) return;
  busy.value = true;
  try {
    await store.load(true);
    showToast('已重新读取配置');
  } catch { showToast('配置刷新失败，请稍后重试', 'error'); }
  finally { busy.value = false; }
}
async function prepare() {
  if (!store.data || busy.value || preview.value) return;
  busy.value = true;
  error.value = '';
  try {
    if (restoring.value) {
      const file = input.value?.files?.[0];
      if (!file) throw new Error('请选择备份文件');
      const result = await decryptBackup(file, password.value, store.data);
      if (!dialog.value?.open) return;
      preview.value = result;
      password.value = '';
    } else {
      if (password.value !== repeat.value) throw new Error('两次输入的口令不一致');
      const blob = await encryptBackup(store.data, password.value);
      if (!dialog.value?.open) return;
      downloadBlob(blob, 'prometheus-' + new Date().toISOString().slice(0, 10) + '.pmb');
      dialog.value.close();
    }
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '无法处理备份'; }
  finally { busy.value = false; }
}
async function restore() {
  if (busy.value || !preview.value?.changes.length) return;
  busy.value = true;
  error.value = '';
  try {
    await store.save(preview.value.patch);
    dialog.value?.close();
    showToast('已恢复配置，请在客户端更新订阅');
  } catch (cause) {
    preview.value = null;
    error.value = cause instanceof VersionConflict
      ? '服务器配置已变化，本次未恢复。请先关闭弹窗并刷新配置，再重新核对备份。'
      : '无法确认恢复结果，请刷新配置并检查备份兼容性。';
  } finally { busy.value = false; }
}
onBeforeUnmount(() => { dialog.value?.close(); clear(); });
</script>
<template>
  <section class="card backup-panel" aria-labelledby="maintenance-title">
    <h2 id="maintenance-title">配置维护</h2>
    <p>备份当前已加载的设置。其他设备修改过配置时，请先刷新。</p>
    <div class="actions">
      <button type="button" class="secondary" :disabled="busy" @click="refresh">刷新配置</button>
      <button type="button" class="secondary" :disabled="busy" @click="open(false)">加密备份</button>
      <button type="button" class="secondary" :disabled="busy" @click="open(true)">恢复备份</button>
    </div>
  </section>
  <Teleport to="body">
    <dialog ref="dialog" v-glass-dialog class="glass-dialog backup-dialog" aria-labelledby="backup-title"
      :aria-busy="busy" @cancel="busy && $event.preventDefault()" @close="clear">
      <h2 id="backup-title">{{ restoring ? '恢复本地备份' : '创建加密备份' }}</h2>
      <p>包含节点设置、订阅来源、转换设置和代理账号。实例身份、订阅令牌、自定义地址库和日志不在备份范围内。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="preview">
        <p v-if="preview.changes.length">将更新以下分组中的设置，请确认备份来源可信。当前设置会被覆盖。</p>
        <p v-else>备份与当前设置相同，无需恢复。</p>
        <ul><li v-for="group in preview.changes" :key="group">{{ group }}</li></ul>
        <div class="actions">
          <button v-if="preview.changes.length" type="button" :disabled="busy" @click="restore">确认恢复</button>
          <button type="button" class="secondary" :disabled="busy" @click="dialog?.close()">关闭</button>
        </div>
      </template>
      <form v-else @submit.prevent="prepare">
        <label v-if="restoring">备份文件（.pmb）<input ref="input" type="file" accept=".pmb" required :disabled="busy" /></label>
        <p v-else>请使用独立口令，至少 12 个字符。口令仅在本机使用，遗失后无法找回。</p>
        <label>备份口令<input v-model="password" type="password" autocomplete="new-password" required :disabled="busy" /></label>
        <label v-if="!restoring">再次输入口令<input v-model="repeat" type="password" autocomplete="new-password" required :disabled="busy" /></label>
        <div class="actions">
          <button type="submit" :disabled="busy">{{ busy ? '处理中…' : restoring ? '解密并预览' : '下载加密备份' }}</button>
          <button type="button" class="secondary" :disabled="busy" @click="dialog?.close()">取消</button>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>
<style scoped>
.backup-panel { margin-top: 20px; }
.backup-panel p { color: var(--muted); font-size: 13px; line-height: 1.7; }
.backup-dialog { width: min(480px, calc(100vw - 32px)); }
.backup-dialog label { display: grid; gap: 7px; margin-top: 14px; }
.backup-dialog input { width: 100%; min-width: 0; }
</style>
