import JavaScriptObfuscator from 'javascript-obfuscator';
import type { Plugin } from 'vite';

/** Transform browser bundles before Vite computes their final content hashes. */
export function obfuscateClient(): Plugin {
  return {
    name: 'prometheus-client-obfuscation',
    apply: 'build',
    enforce: 'post',
    renderChunk(code, chunk) {
      if (this.environment.name !== 'client') return null;
      if (chunk.moduleIds.length > 0 && chunk.moduleIds.every(id => id.includes('/node_modules/'))) return null;
      const result = JavaScriptObfuscator.obfuscate(code, {
        target: 'browser-no-eval',
        seed: 20261010,
        compact: true,
        identifierNamesGenerator: 'hexadecimal',
        renameGlobals: false,
        renameProperties: false,
        stringArray: true,
        stringArrayThreshold: 0.5,
        stringArrayEncoding: ['rc4'],
        // Vite analyzes literal dynamic imports after renderChunk to attach lazy CSS.
        reservedStrings: ['^\\./.*\\.(?:js|css)$'],
        controlFlowFlattening: false,
        deadCodeInjection: false,
        debugProtection: false,
        selfDefending: false,
        sourceMap: false,
      });
      return { code: result.getObfuscatedCode(), map: null };
    },
  };
}
