// GPL-2.0; contributor copyrights: see THIRD_PARTY_NOTICES.md.

export interface IPDetails {
  ip: string;
  location: { country?: string; country_code?: string; state?: string; city?: string; latitude?: number; longitude?: number; timezone?: string };
  company: { name?: string; type?: string; abuser_score?: string | number };
  asn: { asn?: number; org?: string; type?: string; abuser_score?: string | number };
  [key: string]: unknown;
}

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function isPublicHost(hostname: string): boolean {
  const host = hostname.replace(/\.$/, '').toLowerCase();
  if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.startsWith('[')) {
    return false;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some(part => part > 255)) return false;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224) {
      return false;
    }
  }
  return true;
}

export function isPublicHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password && isPublicHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function converterBaseURL(value: string): string {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('转换服务地址无效');
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/(sub|version)\/?$/i, '').replace(/\/$/, '');
  return url.href.replace(/\/$/, '');
}

export function normalizeIP(data: Record<string, unknown>): IPDetails {
  const location = Object.keys(asObject(data.location)).length
    ? asObject(data.location)
    : { country: data.country, country_code: data.cc, state: data.state, city: data.city, latitude: data.lat, longitude: data.lon, timezone: data.timezone };
  const company = Object.keys(asObject(data.company)).length
    ? asObject(data.company)
    : { name: data.company_name, type: data.company_type, abuser_score: data.company_abuser_score };
  const asn = Object.keys(asObject(data.asn)).length
    ? asObject(data.asn)
    : { asn: data.asn_num, org: data.asn_org, type: data.asn_type, abuser_score: data.asn_abuser_score };
  return { ...data, ip: String(data.ip || ''), location, company, asn } as IPDetails;
}

export function locationMap(info: IPDetails): string | null {
  const latitude = info.location.latitude;
  const longitude = info.location.longitude;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=10/${latitude}/${longitude}`;
}
