import type { Configuration, JsonValue } from '../../../shared/config';
import { snapshot } from '../../stores/snapshot';

function record(value: JsonValue | undefined): value is Configuration {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Only replay edits made in this tab. Lists are edited as a whole.
export function recoverDraft(base: Configuration, draft: Configuration, latest: Configuration) {
  const result = snapshot(latest);
  const conflicts: string[] = [];
  function apply(before: Configuration, local: Configuration, target: Configuration, prefix: string) {
    for (const [key, value] of Object.entries(local)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
      const old = before[key], remote = target[key];
      if (record(old) && record(value) && record(remote)) {
        apply(old, value, remote, prefix + key + '.');
        continue;
      }
      const edit = JSON.stringify(value);
      if (edit === JSON.stringify(old) || edit === JSON.stringify(remote)) continue;
      if (JSON.stringify(old) !== JSON.stringify(remote)) conflicts.push(prefix + key);
      target[key] = JSON.parse(edit);
    }
  }
  apply(base, draft, result, '');
  return { result, conflicts };
}
