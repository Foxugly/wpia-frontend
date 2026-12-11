import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoPipe, TranslocoService, provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';

import { LocalDatePipe, formatLocalDate } from './local-date';

/** Intl puts (narrow) no-break spaces before « PM »: compare on plain spaces. */
const plain = (s: string) => s.replace(/[  ]/g, ' ');
const AT = '2026-12-09T13:05:00Z';
const fmt = (value: string | null | undefined, lang: string, style?: Parameters<typeof formatLocalDate>[2]) =>
  plain(formatLocalDate(value, lang, style, 'UTC'));

describe('formatLocalDate', () => {
  it('writes a date and time the way each UI language does', () => {
    expect(fmt(AT, 'fr')).toBe('9 déc. 2026, 13:05');
    expect(fmt(AT, 'nl')).toBe('9 dec 2026, 13:05');
    expect(fmt(AT, 'en')).toBe('Dec 9, 2026, 1:05 PM');
    expect(fmt(AT, 'it')).toBe('9 dic 2026, 13:05');
    expect(fmt(AT, 'es')).toBe('9 dic 2026, 13:05');
  });

  it('has a date-only, a time-only and a short day style', () => {
    expect(fmt(AT, 'fr', 'date')).toBe('9 déc. 2026');
    expect(fmt(AT, 'en', 'date')).toBe('Dec 9, 2026');
    expect(fmt(AT, 'fr', 'time')).toBe('13:05');
    expect(fmt(AT, 'en', 'time')).toBe('1:05 PM');
    expect(fmt(AT, 'nl', 'day')).toBe('9 dec');
    expect(fmt(AT, 'en', 'day')).toBe('Dec 9');
  });

  it('reads a bare « YYYY-MM-DD » as that calendar day, whatever the time zone', () => {
    expect(plain(formatLocalDate('2031-01-31', 'fr', 'date'))).toBe('31 janv. 2031');
    expect(plain(formatLocalDate('2031-01-31', 'en', 'date'))).toBe('Jan 31, 2031');
  });

  it('shows nothing for no date and the raw value for an unreadable one', () => {
    expect(formatLocalDate(null, 'fr')).toBe('');
    expect(formatLocalDate('', 'fr')).toBe('');
    expect(formatLocalDate('soon', 'fr')).toBe('soon');
  });
});

@Component({
  standalone: true,
  imports: [LocalDatePipe, TranslocoPipe],
  // Like the app's pages: OnPush, re-checked by TranslocoPipe on a language switch.
  template: `<b>{{ 'k' | transloco }}</b><span>{{ at() | localDate }}</span><i>{{ at() | localDate: 'time' }}</i>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly at = signal(AT);
}

describe('LocalDatePipe', () => {
  it('follows the active Transloco language, also after a switch', async () => {
    TestBed.configureTestingModule({
      providers: [provideTransloco({ config: { availableLangs: ['fr', 'nl', 'en', 'it', 'es'], defaultLang: 'fr', reRenderOnLangChange: true }, loader: class { getTranslation = () => of({ k: 'k' }); } })],
    });
    const fixture = TestBed.createComponent(Host);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(plain(el.querySelector('span')!.textContent!)).toMatch(/^9 déc\. 2026, \d\d:05$/);
    expect(el.querySelector('i')!.textContent).toMatch(/^\d\d:05$/);

    TestBed.inject(TranslocoService).setActiveLang('en');
    await fixture.whenStable();
    expect(plain(el.querySelector('span')!.textContent!)).toMatch(/^Dec 9, 2026, \d{1,2}:05 [AP]M$/);

    TestBed.inject(TranslocoService).setActiveLang('nl');
    await fixture.whenStable();
    expect(plain(el.querySelector('span')!.textContent!)).toMatch(/^9 dec 2026, \d\d:05$/);
  });
});
