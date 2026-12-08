import { describe, expect, it } from 'vitest';
import type { Event } from '@sentry/angular';

import { FILTERED, scrubBreadcrumb, scrubEvent, scrubUrl } from './sentry-scrub';

describe('scrubUrl', () => {
  it.each([
    ['/x?code=123456', `/x?code=${FILTERED}`],
    ['/x?mfa_token=abc&a=1', `/x?mfa_token=${FILTERED}&a=1`],
    ['/login?returnUrl=%2Fsite%2F1', `/login?returnUrl=${FILTERED}`],
    ['/x?access=a&refresh=r&password=p', `/x?access=${FILTERED}&refresh=${FILTERED}&password=${FILTERED}`],
    ['https://wpia.foxugly.com/fr/invite/MQ-abc-123', `https://wpia.foxugly.com/fr/invite/${FILTERED}`],
    ['from /nl/reset/MQ-k?x=1 to /login', `from /nl/reset/${FILTERED}?x=1 to /login`],
  ])('%s', (input, expected) => {
    expect(scrubUrl(input)).toBe(expected);
  });

  it('leaves clean URLs alone', () => {
    expect(scrubUrl('/api/v1/sites/')).toBe('/api/v1/sites/');
    expect(scrubUrl(undefined)).toBeUndefined();
  });
});

describe('scrubEvent', () => {
  it.each(['key', 'new_password', 'current_password', 'turnstile_token', 'mfa_token', 'code', 'totp_code', 'totpCode', 'password', 'refresh', 'access', 'recovery_codes', 'secret'])(
    'masks %s in the request body, extra and breadcrumb data',
    (key) => {
      const event = {
        request: { data: { [key]: 'SECRET', keep: 'ok', nested: { [key]: 'SECRET' } } },
        extra: { [key]: 'SECRET' },
        breadcrumbs: [{ category: 'fetch', data: { [key]: 'SECRET', url: '/a' } }],
      } as unknown as Event;
      const out = JSON.stringify(scrubEvent(event));
      expect(out).not.toContain('SECRET');
      expect(out).toContain('"keep":"ok"');
    },
  );

  it('masks a JSON string body', () => {
    const event = { request: { data: '{"password":"hunter2","code":"123456"}' } } as unknown as Event;
    expect(JSON.stringify(scrubEvent(event))).not.toMatch(/hunter2|123456/);
  });

  it('drops the Authorization header, cookies and the Cookie header', () => {
    const event = {
      request: {
        headers: { Authorization: 'Bearer SECRET', authorization: 'Bearer SECRET', Cookie: 'refresh=SECRET', Accept: 'x' },
        cookies: { refresh: 'SECRET' },
      },
    } as unknown as Event;
    const out = scrubEvent(event);
    expect(JSON.stringify(out)).not.toContain('SECRET');
    expect(out.request?.headers?.['Accept']).toBe('x');
    expect(out.request?.cookies).toBeUndefined();
  });

  it('masks exception and message text carrying a token in a URL', () => {
    const event = {
      message: 'GET /x?code=999',
      exception: { values: [{ value: 'failed /y?mfa_token=abc' }] },
    } as unknown as Event;
    const out = JSON.stringify(scrubEvent(event));
    expect(out).not.toMatch(/999|abc/);
  });
});

describe('scrubBreadcrumb', () => {
  it('masks data keys and URLs', () => {
    const b = scrubBreadcrumb({ message: 'GET /x?code=1', data: { url: '/x?token=t', refresh: 'R' } });
    expect(JSON.stringify(b)).not.toMatch(/"R"|=1|=t/);
  });
});

it('a mailed link key never leaves in the page URL, the Referer or a navigation breadcrumb', () => {
  const url = 'https://wpia.foxugly.com/fr/invite/MQ-SECRET';
  const event = {
    request: { url, headers: { Referer: url } },
    transaction: '/fr/reset/MQ-SECRET',
    breadcrumbs: [{ category: 'navigation', data: { from: '/fr/invite/MQ-SECRET', to: '/login' } }],
  } as unknown as Event;
  expect(JSON.stringify(scrubEvent(event))).not.toContain('SECRET');
});

it('a mailed link key never leaves in a stack frame (inline script: filename = page URL)', () => {
  const url = 'https://wpia.foxugly.com/fr/invite/MQ-SECRET';
  const event = {
    exception: { values: [{ value: 'x', stacktrace: { frames: [{ filename: url, abs_path: url, lineno: 3 }] } }] },
  } as unknown as Event;
  const out = JSON.stringify(scrubEvent(event));
  expect(out).not.toContain('SECRET');
  expect(out).toContain('"lineno":3');
});
