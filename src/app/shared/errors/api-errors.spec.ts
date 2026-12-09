import { HttpErrorResponse } from '@angular/common/http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { API_ERROR_CODES, apiErrorKey } from './api-errors';

const err = (status: number, code?: string) =>
  new HttpErrorResponse({ status, error: code ? { code, detail: 'x' } : null });

describe('apiErrorKey', () => {
  it.each(API_ERROR_CODES)('maps %s to errors.<code>', (code) => expect(apiErrorKey(err(400, code))).toBe(`errors.${code}`));
  it('maps unknown codes to the generic message', () => expect(apiErrorKey(err(400, 'weird'))).toBe('errors.generic'));
  it('maps 429 / network / 5xx', () => {
    expect(apiErrorKey(err(429))).toBe('errors.throttled');
    expect(apiErrorKey(err(429, 'throttled'))).toBe('errors.throttled');
    expect(apiErrorKey(err(429, 'too_many_asks'))).toBe('errors.too_many_asks');
    expect(apiErrorKey(err(0))).toBe('errors.network');
    expect(apiErrorKey(err(502))).toBe('errors.network');
  });
  it('every code has a message in every language', () => {
    for (const lang of ['fr', 'nl', 'en', 'it', 'es']) {
      const catalog = JSON.parse(readFileSync(join(process.cwd(), 'public', 'i18n', `${lang}.json`), 'utf-8'));
      for (const code of API_ERROR_CODES) expect(catalog.errors[code], `${lang}: ${code}`).toBeTruthy();
    }
  });
});
