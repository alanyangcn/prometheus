import { execFileSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { cloudflare } from '@cloudflare/vite-plugin';
import { obfuscateClient } from './build/obfuscation.ts';

function injectStorageKvBinding(): Plugin {
  return {
    name: 'prometheus-inject-storage-kv',
    closeBundle() {
      const kvId = process.env.STORAGE_KV_ID?.trim();
      if (!kvId) return;
      const wranglerPath = fileURLToPath(new URL('./dist/prometheus/wrangler.json', import.meta.url));
      if (!existsSync(wranglerPath)) return;
      const cfg = JSON.parse(readFileSync(wranglerPath, 'utf8'));
      const existing = Array.isArray(cfg.kv_namespaces) ? cfg.kv_namespaces : [];
      if (!existing.some((ns: { binding?: string }) => ns?.binding === 'STORAGE')) {
        cfg.kv_namespaces = [...existing, { binding: 'STORAGE', id: kvId }];
        writeFileSync(wranglerPath, JSON.stringify(cfg));
      }
    },
  };
}

function buildRevision(): string {
  const sha = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA;
  if (sha && /^[a-f0-9]{40}$/i.test(sha)) return sha.slice(0, 8);
  try {
    const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return git('rev-parse', 'HEAD').slice(0, 8) + (git('status', '--porcelain') ? '-dev' : '');
  } catch { return 'local'; }
}

export default defineConfig({
  define: { 'import.meta.env.VITE_BUILD_REVISION': JSON.stringify(buildRevision()) },
  plugins: [vue(), cloudflare(), obfuscateClient(), injectStorageKvBinding()],
  build: { minify: true, cssMinify: true, sourcemap: false },
  environments: { client: { build: {
    rollupOptions: {
      input: {
        photography: fileURLToPath(new URL('./index.html', import.meta.url)),
        management: fileURLToPath(new URL('./admin.html', import.meta.url)),
      },
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/vue/') || id.includes('/node_modules/@vue/') || id.includes('/node_modules/vue-router/') || id.includes('/node_modules/pinia/')) {
            return 'vendor';
          }
        },
      },
    },
  } } },
});
