# wpia-frontend: deployment (wpia.foxugly.com)

Angular SPA served as static files by nginx at `wpia.foxugly.com`. It calls the API at
`wpia-api.foxugly.com` cross-origin (no WebSocket). Turnstile guards « mot de passe oublié ». Fleet-wide rules:
`~/.claude/CLAUDE.md`, `OPERATIONS.md` §3.10/3.11/3.22. Backend side and box bootstrap
(user `wpia`, `/srv/wpia`, IAM, SSM): `wpia-api/deploy/README.md`. **The whole go-live procedure,
in order: `wpia-api/deploy/MISE-EN-LIGNE.md`.**

| What | Where | Owner / mode |
|---|---|---|
| Docroot | `/srv/wpia/wpia-frontend/dist/wpia-frontend/browser` | `wpia:www-data`, dirs `2750`, files `640` |
| Bundle generations | `/srv/wpia/wpia-frontend/dist/.bundle-{current,prev}` (+ `.release`) | same, outside the docroot |
| Root's mirror | `/var/lib/fleet-deploy/wpia-frontend.git` | `root:root 700` |
| Runtime fetch | `/usr/local/sbin/wpia-frontend-runtime-fetch.sh` + `wpia-frontend-runtime-fetch.service` | `root:root` |
| Vhost | `/etc/nginx/sites-available/wpia.foxugly.com` (symlinked in `sites-enabled`) | `root:root 0644` |
| Runtime snippets | `/etc/nginx/snippets/wpia-frontend-runtime.conf` (SSM), `…-runtime-version.conf` (deploy) | `root:root 0644` |

`wpia` is not in `www-data`; nginx reads the bundle through the group, set by root at the
end of every deploy. Runtime config: `API_BASE_URL`, `TURNSTILE_SITE_KEY`, `SENTRY_DSN`,
`SENTRY_ENV` under `/wpia-frontend/prod` (the deploy writes the release SHA).

## How a deploy runs

Push to `main` → `deploy.yml` calls `ci.yml` (tests + build) → the `deploy` job
(`environment: production`, OIDC role `wpia-frontend-deploy`):

1. **Head guard**: a run whose SHA is no longer the head of `main` stops green; an unreadable
   answer from GitHub fails red.
2. `npm ci && npm run build`; the built `index.html` must contain `<script data-theme-init="">`
   and `</head>` (the strings the vhost's `sub_filter` matches); `tar` of
   `dist/wpia-frontend/browser` → `s3://foxugly-deploy/builds/wpia-frontend/<sha>.tar.gz`.
3. SSM `AWS-RunShellScript` (root, dash, `set -eu` first), the list in the workflow:
   - fetch the SHA into root's bare mirror; install the runtime-fetch script and unit **from the
     mirror only** (never from `/srv/wpia`);
   - root downloads the bundle into a private `mktemp -d`; **`wpia`** extracts it from stdin into
     `dist/.bundle-new`, then runs `deploy/publish-bundle.sh` (read from the mirror into a root-owned
     0644 temp file): rotation to `.bundle-current`/`.bundle-prev` only when the SHA changes
     (`.release` in each generation, so a retry keeps the previous one); current files except
     `index.html` (no delete), then the previous generation's missing files, then `index.html`
     last via `index.html.new` + `mv`, then a prune of what is in neither generation. No request
     sees an `index.html` referencing a missing file, and a tab opened before the deploy keeps its
     lazy chunks for one more deploy. A generation holding a symlink is refused before any change
     (nginx reads the docroot as `www-data`, which can read every site's `.env`; the vhost also
     sets `disable_symlinks on`);
   - permissions as root: owner root and no "other" bits first (wpia locked out), `chgrp -R -h
     www-data`, dirs `2750`, files `640`, owner back to `wpia`;
   - vhost from the mirror with a `.deploybak` copy, rolled back if `nginx -t` fails; version
     snippet `set $wpia_version "<short sha> (<date>)"; set $wpia_release "<full sha>";` (the
     footer version and the SPA's Sentry `release`);
   - restart `wpia-frontend-runtime-fetch`, then an explicit
     `nginx -t && systemctl reload nginx` (the fetch skips its reload when the snippet is unchanged).
4. Public check (3 tries, `--max-time 10`): `https://wpia.foxugly.com/` answers 200 with
   `window.__WPIA__={apiBaseUrl:"https://…`, the theme script nonced (no `data-theme-init` left)
   and `window.__WPIA_VERSION="<short sha> (`.

## Runtime config (SSM `/wpia-frontend/prod`, all String, public)

| Name | Example | Rule |
|---|---|---|
| `API_BASE_URL` | `https://wpia-api.foxugly.com` | required, an `https://` origin |
| `TURNSTILE_SITE_KEY` | `0x4AAA…` | public site key of the Turnstile widget; set with the API's secret, or neither |
| `SENTRY_DSN` | `https://<key>@o….ingest.de.sentry.io/<id>` | optional (empty = Sentry off); project `wpia-frontend` |
| `SENTRY_ENV` | `production` | optional |

The fetch script refuses any value containing `"`, `\`, `'`, `$`, `;`, `<`, `>` or a control
character (newline included): each value lands in an nginx `set "…"` and in a JS string inside
`<script>`. A refused value writes nothing and fails the unit, so the deploy goes red. With a
DSN, it also writes `$wpia_csp_report` (`; report-uri https://<host>/api/<id>/security/?sentry_key=<key>`)
so CSP violations reach Sentry. The Sentry `release` is not an SSM value: the deploy writes the
full SHA (`$wpia_release`) in `wpia-frontend-runtime-version.conf`.

To change a value: edit SSM, then `sudo systemctl restart wpia-frontend-runtime-fetch`
(it reloads nginx itself when the snippet changed).

## First deploy on an empty box

The deploy creates `/srv/wpia` and `/srv/wpia/wpia-frontend` itself, but **user `wpia` must
exist** (created by the wpia-api bootstrap) and the SSM parameters above must be set, or the
runtime fetch fails and the run is red. Nothing else is needed on the box (no node, no clone).
GitHub environment `production` secrets: `AWS_DEPLOY_ROLE_ARN`, `EC2_INSTANCE_ID`.

## Checks on the box

```bash
sudo find /srv/wpia/wpia-frontend ! -type l \( -perm /022 -o -perm /004 \)   # empty
sudo find /srv/wpia/wpia-frontend -type d ! -perm 2750                       # empty
stat -c '%U:%G %a' /srv/wpia/wpia-frontend                                   # wpia:www-data 2750
systemctl show wpia-frontend-runtime-fetch -p NoNewPrivileges -p ProtectSystem -p PrivateTmp
curl -s https://wpia.foxugly.com/ | grep -o 'window.__WPIA_VERSION="[^"]*"'
```
