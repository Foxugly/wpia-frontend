import { TestBed } from '@angular/core/testing';

describe('api config', () => {
  afterEach(() => {
    delete window.__WPIA__;
  });

  // A fresh import of app.config is slow on a loaded runner: give it room (was flaky at 5 s).
  it('uses the runtime base path', { timeout: 30_000 }, async () => {
    window.__WPIA__ = { apiBaseUrl: 'https://x.test' };
    // app.config reads the runtime config when evaluated, so import it fresh.
    vi.resetModules();
    const { appConfig } = await import('../app.config');
    const { Configuration: FreshConfiguration } = await import('../api');
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const conf = TestBed.inject(FreshConfiguration);
    expect(conf.basePath).toBe('https://x.test');
    expect(conf.withCredentials).toBe(false);
  });
});
