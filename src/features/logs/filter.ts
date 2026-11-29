export interface LogEntry {
  TYPE?: string;
  IP?: string;
  ASN?: string;
  CC?: string;
  URL?: string;
  UA?: string;
  TIME?: number | string;
}

export const LOG_OPERATIONS: Record<string, string> = {
  Get_SUB: '获取订阅',
  Get_Best_SUB: '获取优选订阅',
  Save_Config: '保存配置',
  Save_Custom_IPs: '保存地址库',
  Init_Config: '重置配置',
  Admin_Login: '访问管理页面',
};

const shanghaiFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function formatLogTime(value: unknown): string {
  if (value === null || value === undefined || value === '') return '未知时间';
  const date = new Date(Number(value));
  return Number.isFinite(date.getTime()) ? shanghaiFormatter.format(date) : '未知时间';
}

export function logOperation(value: unknown): string {
  const key = String(value || '');
  return LOG_OPERATIONS[key] || key || '未知操作';
}

export function filterLogs(logs: LogEntry[], filters: { search?: string; type?: string; date?: string }): LogEntry[] {
  const keyword = (filters.search || '').trim().toLowerCase();
  const type = filters.type || '';
  const day = filters.date ? Date.parse(`${filters.date}T00:00:00+08:00`) : null;
  const validDay = day !== null && Number.isFinite(day) ? day : null;
  return logs
    .filter(entry =>
      (!type || entry.TYPE === type) &&
      (!keyword || [entry.IP, entry.CC, logOperation(entry.TYPE)].join(' ').toLowerCase().includes(keyword)) &&
      (validDay === null || (Number(entry.TIME) >= validDay && Number(entry.TIME) < validDay + 86400000)),
    )
    .sort((a, b) => Number(b.TIME || 0) - Number(a.TIME || 0));
}

export function logEntryKey(entry: LogEntry, index: number): string {
  return `${entry.TIME ?? ''}-${entry.TYPE ?? ''}-${entry.IP ?? ''}-${index}`;
}
