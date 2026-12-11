import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

/**
 * `datetime` « 9 déc. 2026, 13:05 », `date` « 9 déc. 2026 », `time` « 13:05 »,
 * `day` « 9 déc. » (chart ticks). The month is written out, so no language mixes
 * up day and month.
 */
export type LocalDateStyle = 'datetime' | 'date' | 'time' | 'day';

const OPTIONS: Record<LocalDateStyle, Intl.DateTimeFormatOptions> = {
  datetime: { dateStyle: 'medium', timeStyle: 'short' },
  date: { dateStyle: 'medium' },
  time: { timeStyle: 'short' },
  day: { day: 'numeric', month: 'short' },
};

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(lang: string, style: LocalDateStyle, timeZone?: string): Intl.DateTimeFormat {
  const key = `${lang}|${style}|${timeZone ?? ''}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(lang, { ...OPTIONS[style], timeZone });
    formatters.set(key, f);
  }
  return f;
}

/** A bare « 2031-01-31 » is that calendar day (`new Date()` would read it as UTC midnight). */
function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  const day = DAY_ONLY.exec(value);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12) : new Date(value);
}

/** A date written the way the UI language `lang` writes it. */
export function formatLocalDate(
  value: string | Date | null | undefined,
  lang: string,
  style: LocalDateStyle = 'datetime',
  timeZone?: string,
): string {
  if (value == null || value === '') return '';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return formatter(lang, style, typeof value === 'string' && DAY_ONLY.test(value) ? undefined : timeZone).format(date);
}

/**
 * `{{ x.created_at | localDate }}`: every date of the UI goes through here, in the
 * active Transloco language. Impure so a language switch re-renders it; the Intl
 * formatters are cached, so a check costs one `format()`.
 */
@Pipe({ name: 'localDate', standalone: true, pure: false })
export class LocalDatePipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  transform(value: string | Date | null | undefined, style: LocalDateStyle = 'datetime'): string {
    return formatLocalDate(value, this.transloco.getActiveLang(), style);
  }
}
