# CLAUDE.md

wpia-frontend: Angular 22 SPA (standalone, signals, **Optimus UI 2**, never PrimeNG; Transloco
fr/nl/en/it/es) over `wpia-api`. Copied from `Flashcards_frontend`; mirror it when in doubt.
Standard: foxugly-ops `STANDARD-frontend-layout.md`; `src/styles/_tokens.scss` is an exact copy.

**Public repo:** no secret, no personal data.

- `src/app/api/` is generated (`npm run api:gen`): never edit it.
- No hard-coded label: Transloco keys in the five languages (`i18n-parity.spec.ts`).
- API errors go through `apiErrorKey` (`src/app/shared/errors`).
- Tests: `npx ng test --watch=false`; build: `npm run build`.
- E2E: `npm run e2e` (Playwright, chromium, API mocked in `e2e/mock-api.ts`, invented data in `e2e/data.ts`:
  never real rulebook text). `npm run screenshots` (not in CI) writes PNGs to `e2e-screenshots/` or `$SHOTS_DIR`.
