import type { Page, Route } from '@playwright/test';

import type { Plan, User } from '../src/app/api';
import * as data from './data';

/** Same origin as the SPA (served by e2e/serve.mjs): no CORS to fake. */
export const BASE_URL = 'http://127.0.0.1:4300';

type Json = unknown;
type Reply = { status: number; body?: Json; text?: string; contentType?: string };
type Handler = (req: {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
}) => Reply | undefined;

const json = (body: Json, status = 200): Reply => ({ status, body });
const error = (status: number, code: string, detail = code): Reply =>
  json({ code, detail }, status);
const page = <T>(results: T[]): Reply =>
  json({ count: results.length, next: null, previous: null, results });

/** `event: <kind>\ndata: <json>\n\n`, the frames of `POST ask/` (wpia-api apps/api/views/chat.py). */
export function frame(kind: string, payload: Json): string {
  return `event: ${kind}\ndata: ${JSON.stringify(payload)}\n\n`;
}

/** The answer cut into `delta` frames of a few words, as the model streams it. */
export function answerFrames(conversation: number, messageId: number): string {
  const words = data.ANSWER_TEXT.split(/(?<= )/);
  let out = frame('start', { conversation });
  for (let i = 0; i < words.length; i += 4)
    out += frame('delta', { text: words.slice(i, i + 4).join('') });
  return out + frame('done', { message: data.answerMessage(messageId) });
}

/**
 * The wpia-api, in memory, behind `page.route`. One instance per test: lists
 * that the admin pages edit (plans) are copies. Any call it does not know is
 * answered 501 and recorded in `unhandled`, which the fixture asserts empty.
 */
export class MockApi {
  /** Who the refresh cookie belongs to; null = a guest. */
  session: User | null = null;
  /** Today's questions left; null = unlimited. */
  remaining: number | null = 3;
  limit: number | null = 5;
  /** `POST ask/` answers 429 quota_exceeded. */
  quotaExceeded = false;
  plans: Plan[] = data.PLANS.map((p) => ({ ...p }));
  conversations = data.CONVERSATIONS.map((c) => ({ ...c }));
  readonly unhandled: string[] = [];
  readonly calls: string[] = [];
  private nextId = 100;

  signIn(user: User): this {
    this.session = user;
    return this;
  }

  async install(page: Page): Promise<void> {
    await page.route(`${BASE_URL}/api/**`, (route) => this.handle(route));
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname.replace(/^\/api\/v1\//, '');
    let body: Record<string, unknown> = {};
    try {
      body = (request.postDataJSON() as Record<string, unknown>) ?? {};
    } catch {
      /* multipart or empty */
    }
    this.calls.push(`${method} ${path}`);
    const reply = this.route(method, path, url.searchParams, body);
    if (!reply) {
      this.unhandled.push(`${method} ${url.pathname}${url.search}`);
      await route.fulfill({
        status: 501,
        json: { code: 'not_mocked', detail: `${method} ${url.pathname}` },
      });
      return;
    }
    if (reply.status === 204) {
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill(
      reply.text !== undefined
        ? { status: reply.status, body: reply.text, contentType: reply.contentType ?? 'text/plain' }
        : { status: reply.status, json: reply.body },
    );
  }

  private route(
    method: string,
    path: string,
    query: URLSearchParams,
    body: Record<string, unknown>,
  ): Reply | undefined {
    const handlers = this.table.find(([pattern]) => pattern.test(path))?.[1];
    return handlers?.[method]?.({ method, path, query, body });
  }

  private idOf(path: string): number {
    return Number(/(\d+)\/$/.exec(path)?.[1]);
  }

  private readonly table: [RegExp, Record<string, Handler>][] = [
    // --- auth ---------------------------------------------------------------
    [
      /^auth\/refresh\/$/,
      {
        POST: () =>
          this.session
            ? json({ access: 'access-token' })
            : json({ detail: 'No refresh cookie.' }, 401),
      },
    ],
    [
      /^auth\/me\/$/,
      {
        GET: () =>
          this.session ? json({ user: this.session }) : json({ detail: 'Not signed in.' }, 401),
        PATCH: ({ body }) => {
          if (this.session) this.session = { ...this.session, ...body } as User;
          return json(this.session);
        },
      },
    ],
    [
      /^auth\/login\/$/,
      {
        POST: ({ body }) => {
          const user = [data.PLAYER, data.SUPERADMIN].find((u) => u.email === body['email']);
          if (!user || body['password'] !== data.PASSWORD)
            return json({ detail: 'Invalid credentials.' }, 401);
          if (user.is_superuser) return json({ mfa_required: true, mfa_token: 'mfa-token' });
          this.session = user;
          return json({ access: 'access-token', user });
        },
      },
    ],
    [
      /^auth\/mfa\/verify\/$/,
      {
        POST: ({ body }) => {
          if (body['mfa_token'] !== 'mfa-token' || body['code'] !== data.TOTP)
            return error(400, 'invalid_code', 'Invalid code.');
          this.session = data.SUPERADMIN;
          return json({ access: 'access-token', user: data.SUPERADMIN });
        },
      },
    ],
    [/^auth\/logout\/$/, { POST: () => ((this.session = null), { status: 204 }) }],
    [/^auth\/register\/$/, { POST: () => ({ status: 204 }) }],
    [
      /^auth\/invite\/accept\/$/,
      {
        POST: ({ body }) =>
          body['key'] === 'signup-key' ? json({ detail: 'ok' }) : error(400, 'invalid_link'),
      },
    ],
    [/^auth\/password\/reset\/$/, { POST: () => ({ status: 204 }) }],

    // --- chat ---------------------------------------------------------------
    [
      /^usage\/$/,
      {
        GET: () => {
          const resets = new Date();
          resets.setHours(24, 0, 0, 0);
          const used = this.limit === null ? 2 : this.limit - (this.remaining ?? 0);
          return json({
            plan: 'Free',
            limit: this.limit,
            used,
            remaining: this.remaining,
            resets_at: resets.toISOString(),
          });
        },
      },
    ],
    [
      /^ask\/$/,
      {
        POST: ({ body }) => {
          if (this.quotaExceeded)
            return error(429, 'quota_exceeded', 'No questions left today for this account.');
          const conversation = Number(body['conversation']) || this.nextId++;
          if (!this.conversations.some((c) => c.id === conversation)) {
            const now = new Date().toISOString();
            this.conversations.unshift({
              id: conversation,
              title: String(body['question']).slice(0, 200),
              created_at: now,
              updated_at: now,
            });
          }
          if (this.remaining !== null) this.remaining = Math.max(0, this.remaining - 1);
          return {
            status: 200,
            text: answerFrames(conversation, this.nextId++),
            contentType: 'text/event-stream',
          };
        },
      },
    ],
    [/^conversations\/$/, { GET: () => page(this.conversations) }],
    [
      /^conversations\/\d+\/$/,
      {
        GET: ({ path }) => {
          const c = this.conversations.find((x) => x.id === this.idOf(path));
          if (!c) return json({ detail: 'Not found.' }, 404);
          const question = {
            id: 1,
            role: 'user',
            text: data.QUESTION,
            covered: null,
            created_at: c.created_at,
            citations: [],
            reported: false,
          };
          return json({ ...c, messages: [question, data.answerMessage(2)] });
        },
        DELETE: ({ path }) => {
          this.conversations = this.conversations.filter((x) => x.id !== this.idOf(path));
          return { status: 204 };
        },
      },
    ],
    [/^feedback\/$/, { POST: () => ({ status: 204 }) }],

    // --- rules --------------------------------------------------------------
    [/^rules\/$/, { GET: () => json(data.VERSIONS) }],
    [/^rules\/search\/$/, { GET: () => json(data.HITS) }],
    [
      /^rules\/\d+\/$/,
      {
        GET: ({ path }) =>
          json(
            data.versionDetail(this.idOf(path)) ?? { detail: 'Not found.' },
            data.versionDetail(this.idOf(path)) ? 200 : 404,
          ),
      },
    ],
    [
      /^articles\/\d+\/$/,
      {
        GET: ({ path }) =>
          json(
            data.articleDetail(this.idOf(path)) ?? { detail: 'Not found.' },
            data.articleDetail(this.idOf(path)) ? 200 : 404,
          ),
      },
    ],

    // --- admin --------------------------------------------------------------
    [/^admin\/versions\/$/, { GET: () => json(data.ADMIN_VERSIONS) }],
    [/^admin\/sources\/$/, { GET: () => json(data.SOURCES) }],
    [/^admin\/interpretations\/$/, { GET: () => page(data.INTERPRETATIONS) }],
    [/^admin\/interpretations\/summary\/$/, { GET: () => json({ to_carry: 0, drafts: 0, translations_stale: 0 }) }],
    [
      /^admin\/interpretations\/\d+\/history\/$/,
      { GET: ({ path }) => json(data.interpretationHistory(Number(/(\d+)\/history\/$/.exec(path)?.[1]))) },
    ],
    [/^admin\/glossary\/$/, { GET: () => json(data.GLOSSARY) }],
    [/^admin\/feedback\/$/, { GET: () => page(data.FEEDBACK) }],
    [
      /^admin\/questions\/$/,
      {
        // Filtered like the API: the state (the tab's badge counts the open ones) and the reason.
        GET: ({ query }) => {
          const handled = query.get('handled');
          const reason = query.get('reason');
          return page(
            data.QUESTION_GAPS.filter(
              (q) =>
                (!handled || String(q.handled) === handled) &&
                (!reason || (q.reasons as string[]).includes(reason)),
            ),
          );
        },
      },
    ],
    [
      /^admin\/questions\/\d+\/$/,
      {
        PATCH: ({ path, body }) =>
          json({ ...data.QUESTION_GAPS.find((q) => q.id === this.idOf(path)), ...body }),
      },
    ],
    [/^admin\/users\/$/, { GET: () => page(data.ACCOUNTS) }],
    [
      /^admin\/usage\/$/,
      { GET: ({ query }) => json(data.usageStats(Number(query.get('days')) || 30)) },
    ],
    [/^admin\/usage\/questions\/$/, { GET: () => page(data.QUESTION_COSTS) }],
    [
      /^admin\/plans\/$/,
      {
        GET: () => json(this.plans),
        POST: ({ body }) => {
          const plan: Plan = {
            id: this.nextId++,
            name: String(body['name']),
            daily_questions: (body['daily_questions'] as number | null) ?? null,
            is_default: false,
            position: this.plans.length,
            users: 0,
          };
          this.plans.push(plan);
          return json(plan, 201);
        },
      },
    ],
    [
      /^admin\/plans\/\d+\/$/,
      {
        PATCH: ({ path, body }) => {
          const id = this.idOf(path);
          if (body['is_default']) this.plans = this.plans.map((p) => ({ ...p, is_default: false }));
          this.plans = this.plans.map((p) => (p.id === id ? { ...p, ...body } : p));
          return json(this.plans.find((p) => p.id === id));
        },
        DELETE: ({ path }) => {
          this.plans = this.plans.filter((p) => p.id !== this.idOf(path));
          return { status: 204 };
        },
      },
    ],
  ];
}
