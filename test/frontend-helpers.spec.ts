import { describe, expect, it, vi, afterEach } from 'vitest';
import { filterLogs, formatLogTime, logEntryKey, logOperation } from '../src/features/logs/filter';
import { api, setUnauthorizedHandler } from '../src/api/client';

describe('log filtering and formatting', () => {
  it('filters by UTC+8 date window, operation type and keyword, and sorts descending', () => {
    const t1 = Date.parse('2026-11-29T00:05:00+08:00');
    const t2 = Date.parse('2026-11-29T23:55:00+08:00');
    const prevDay = Date.parse('2026-11-28T23:59:59+08:00');
    const logs = [
      { TYPE: 'Save_Config', IP: '203.0.113.1', CC: 'JP Tokyo', TIME: t1 },
      { TYPE: 'Get_SUB', IP: '203.0.113.2', CC: 'HK Hong Kong', TIME: t2 },
      { TYPE: 'Save_Config', IP: '203.0.113.3', CC: 'US LA', TIME: prevDay },
    ];
    const dayFiltered = filterLogs(logs, { date: '2026-11-29' });
    expect(dayFiltered.map(l => l.IP)).toEqual(['203.0.113.2', '203.0.113.1']);
    expect(filterLogs(logs, { type: 'Save_Config', date: '2026-11-29' }).map(l => l.IP)).toEqual(['203.0.113.1']);
    expect(filterLogs(logs, { search: '保存配置' }).map(l => l.IP)).toEqual(['203.0.113.1', '203.0.113.3']);
    expect(logOperation('Init_Config')).toBe('重置配置');
    expect(formatLogTime(t1)).toContain('2026');
    expect(formatLogTime('')).toBe('未知时间');
    expect(logEntryKey(logs[0]!, 0)).not.toBe(logEntryKey(logs[1]!, 1));
  });
});

describe('api client', () => {
  afterEach(() => {
    setUnauthorizedHandler(null);
    vi.restoreAllMocks();
  });

  it('invokes unauthorized handler on 401 except for /api/login', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ error: '请先登录' }), { status: 401, headers: { 'Content-Type': 'application/json' } }));

    await expect(api('/api/config')).rejects.toThrow('请先登录');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await expect(api('/api/login', { password: 'wrong' })).rejects.toThrow('请先登录');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
