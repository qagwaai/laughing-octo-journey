import { getActiveLocaleCode } from '../../i18n/locale';

export interface DelayUnits {
  ms: string;
  seconds: string;
}

/** Replaces `{name}` placeholders in a localized template. */
export function fillText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** Formats a signal delay to three significant digits, in milliseconds below one second. */
export function formatSignalDelay(seconds: number, units: DelayUnits): string {
  const format = new Intl.NumberFormat(getActiveLocaleCode(), { maximumSignificantDigits: 3 });
  return seconds < 1
    ? fillText(units.ms, { value: format.format(seconds * 1000) })
    : fillText(units.seconds, { value: format.format(seconds) });
}

export function formatDistanceKm(distanceKm: number): string {
  return new Intl.NumberFormat(getActiveLocaleCode(), { maximumFractionDigits: distanceKm < 10 ? 3 : 0 }).format(distanceKm);
}

export function formatCallTime(iso: string): string {
  return new Intl.DateTimeFormat(getActiveLocaleCode(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}
