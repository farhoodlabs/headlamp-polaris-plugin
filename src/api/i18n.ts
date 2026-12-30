import { useTranslation } from '@kinvolk/headlamp-plugin/lib';
import { PLUGIN_NAME } from './settings';

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export const english: Translate = (key, values) =>
  key.replace(/{{(\w+)}}/g, (match, name) => String(values?.[name] ?? match));

// The hook isn't present on older supported hosts. Resolve it once so the hook
// order stays stable. Keep labels and accessible names visible during startup.
const useHostTranslation = useTranslation ?? (() => null);
export function usePolarisTranslation(): Translate {
  const host = useHostTranslation(PLUGIN_NAME);
  if (!host?.ready || !host.i18n) return english;
  return (key, values) =>
    host.t(key, { ...values, nsSeparator: false, keySeparator: false }) || english(key, values);
}
