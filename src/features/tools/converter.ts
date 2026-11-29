import { converterBaseURL } from '../../../shared/tools';
export { converterBaseURL };
export function converterKey(baseURL: string, config: string): string { return JSON.stringify([baseURL, config]); }
