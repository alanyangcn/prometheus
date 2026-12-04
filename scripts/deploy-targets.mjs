#!/usr/bin/env node
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const configFile = join(root, 'deploy.local.json');
if (!existsSync(configFile)) {
  console.error('Missing deploy.local.json. Copy deploy.local.example.json to deploy.local.json and fill in your Cloudflare accounts.');
  process.exit(1);
}

const args = process.argv.slice(2);
const targetIdx = args.indexOf('--target');
const onlyTarget = targetIdx !== -1 ? args[targetIdx + 1] : null;
const skipBuild = args.includes('--skip-build');

const { targets } = JSON.parse(readFileSync(configFile, 'utf8'));
if (!Array.isArray(targets) || !targets.length) {
  console.error('deploy.local.json has no targets.');
  process.exit(1);
}

const selected = onlyTarget ? targets.filter(t => t.label === onlyTarget) : targets;
if (!selected.length) {
  console.error(`Target "${onlyTarget}" not found in deploy.local.json.`);
  process.exit(1);
}

if (!skipBuild) {
  console.log('==> Building project once (pnpm run build)...');
  execFileSync('pnpm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
}

const wranglerBin = join(root, 'node_modules', '.bin', 'wrangler');

for (const t of selected) {
  const workerName = t.name || 'prometheus';
  console.log(`\n==> Deploying [${t.label}] (${workerName} -> ${t.custom_domain || 'workers.dev'})...`);
  const cfg = {
    name: workerName,
    main: join(root, 'dist', workerName.replace(/-/g, '_'), 'index.js'),
    compatibility_date: '2026-10-10',
    account_id: t.account_id,
    assets: {
      directory: join(root, 'dist', 'client'),
      not_found_handling: 'none',
      html_handling: 'none',
      run_worker_first: true,
      binding: 'ASSETS',
    },
    observability: { enabled: true },
    keep_vars: true,
    kv_namespaces: [{ binding: 'STORAGE', id: t.kv_id }],
    workers_dev: true,
    preview_urls: false,
    ...(t.custom_domain && t.zone_name
      ? { routes: [{ pattern: t.custom_domain, zone_name: t.zone_name, custom_domain: true }] }
      : {}),
  };

  const tmpPath = join(tmpdir(), `wrangler-${t.label}-${Date.now()}.json`);
  writeFileSync(tmpPath, JSON.stringify(cfg, null, 2));
  try {
    execFileSync(wranglerBin, ['deploy', '-c', tmpPath, '--keep-vars'], {
      cwd: tmpdir(),
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: t.account_id },
      stdio: 'inherit',
    });
  } finally {
    try { unlinkSync(tmpPath); } catch {}
  }
}

console.log(`\nDone: deployed ${selected.length} target(s).`);
