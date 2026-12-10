/**
 * Invented data for the mocked API. Never real rulebook text (copyright): the
 * article numbers look plausible, every sentence is made up for the tests.
 */
import type {
  AccountOut,
  AdminFeedback,
  AdminVersion,
  ArticleDetail,
  Citation,
  Conversation,
  Glossary,
  Hit,
  Interpretation,
  Message,
  Plan,
  QuestionCost,
  QuestionGap,
  Revision,
  RuleVersion,
  RuleVersionDetail,
  Source,
  UsageStats,
  User,
} from '../src/app/api';

export const PLAYER: User = {
  id: 7,
  email: 'player@example.test',
  first_name: 'Alex',
  last_name: 'Martin',
  ui_language: 'en' as User['ui_language'],
  is_superuser: false,
  mfa_enabled: false,
};

export const SUPERADMIN: User = {
  id: 1,
  email: 'admin@example.test',
  first_name: 'Sam',
  last_name: 'Admin',
  ui_language: 'en' as User['ui_language'],
  is_superuser: true,
  mfa_enabled: true,
};

export const PASSWORD = 'correct horse battery';
export const TOTP = '123456';

export const VERSIONS: RuleVersion[] = [
  {
    id: 1,
    source: 'WP',
    edition: '2025-2028',
    language: 'en' as RuleVersion['language'],
    valid_from: '2025-01-01',
    valid_to: null,
    active: true,
  },
  {
    id: 2,
    source: 'WP',
    edition: '2025-2028',
    language: 'fr' as RuleVersion['language'],
    valid_from: '2025-01-01',
    valid_to: null,
    active: true,
  },
];

type Art = RuleVersionDetail['articles'][number];

const art = (
  id: number,
  number: string,
  title: string,
  section: string,
  parent: number | null,
  text: string,
): Art => ({
  id,
  number,
  title,
  section,
  parent,
  text,
});

/** The rulebook, invented: three chapters of made-up sentences. */
export const ARTICLES: Art[] = [
  art(
    100,
    '8',
    'Play of the ball',
    'Rules of play',
    null,
    'This chapter describes how the ball moves between the players of both teams.',
  ),
  art(
    101,
    '8.1',
    '',
    'Rules of play',
    100,
    'A player may hold the ball with one hand only, except the goalkeeper inside the marked area.',
  ),
  art(
    102,
    '8.2',
    '',
    'Rules of play',
    100,
    'A player who is tackled must not push the ball under the surface on purpose.',
  ),
  art(
    200,
    '20',
    'Ordinary fouls',
    'Fouls',
    null,
    'An ordinary foul is a minor breach sanctioned by a free throw to the opposing team.',
  ),
  art(
    201,
    '20.1',
    '',
    'Fouls',
    200,
    'The free throw is taken from the place of the foul, without delay, by any player of the team.',
  ),
  art(
    202,
    '20.2',
    '',
    'Fouls',
    200,
    'The referee shows the direction of the attack with the arm after each whistle.',
  ),
  art(
    300,
    '21',
    'Exclusion fouls',
    'Fouls',
    null,
    'An exclusion foul sends the offending player to the re-entry area for a fixed time.',
  ),
  art(
    301,
    '21.1',
    '',
    'Fouls',
    300,
    'The excluded player leaves the field of play without interfering with the game.',
  ),
];

export function versionDetail(id: number): RuleVersionDetail | undefined {
  const v = VERSIONS.find((x) => x.id === id);
  return v && { ...v, articles: ARTICLES };
}

export function articleDetail(id: number): ArticleDetail | undefined {
  const a = ARTICLES.find((x) => x.id === id);
  if (!a) return undefined;
  const children = ARTICLES.filter((x) => x.parent === a.id).map((c) => ({
    id: c.id,
    number: c.number,
    title: c.title,
    included: c.number.endsWith('.1'),
    text: c.text,
  }));
  const interpretations =
    a.id === 102
      ? [
          {
            id: 1,
            title: 'Ball under water during a counter-attack',
            text: 'An invented reading: the referee looks at the intent of the player, not at how long the ball stayed under.',
            origin: 'Referees seminar',
            date: '2025-09-14',
          },
        ]
      : [];
  const link = (x: Art | undefined) => (x ? { id: x.id, number: x.number, title: x.title } : null);
  const ancestors = a.parent === null ? [] : [link(ARTICLES.find((x) => x.id === a.parent))!];
  const at = ARTICLES.indexOf(a);
  return {
    ...a,
    included: true,
    version: VERSIONS[0],
    interpretations,
    children,
    ancestors,
    previous: link(ARTICLES[at - 1]),
    next: link(ARTICLES[at + 1]),
  };
}

export const HITS: Hit[] = [
  { version: VERSIONS[0], article: 102, number: '8.2', title: '', text: ARTICLES[2].text },
  { version: VERSIONS[0], article: 201, number: '20.1', title: '', text: ARTICLES[4].text },
];

export const ANSWER_CITATIONS: Citation[] = [
  {
    position: 1,
    label: 'WP 8.2',
    quote: 'A player who is tackled must not push the ball under the surface on purpose.',
    article: 102,
    interpretation: null,
    link: 102,
  },
  {
    position: 2,
    label: 'WP 20.1',
    quote: 'The free throw is taken from the place of the foul, without delay.',
    article: 201,
    interpretation: null,
    // 20.1 is read as part of rule 20: the page to open is 20's.
    link: 200,
  },
];

/** Split into several `delta` frames by the mock, as the API streams it. */
export const ANSWER_TEXT =
  'No. A tackled player must **not push the ball under water** [1]. ' +
  'The referee then awards a **free throw** to the other team, taken at once from the place of the foul [2].';

export const QUESTION = 'Can a player keep the ball under water when tackled?';

export function answerMessage(id: number): Message {
  return {
    id,
    role: 'assistant' as Message['role'],
    text: ANSWER_TEXT,
    covered: true,
    created_at: '2026-12-09T10:15:00Z',
    citations: ANSWER_CITATIONS,
    reported: false,
  };
}

export const CONVERSATIONS: Conversation[] = [
  {
    id: 41,
    title: 'Time-out in the last minute',
    created_at: '2026-12-08T18:02:00Z',
    updated_at: '2026-12-08T18:03:00Z',
  },
  {
    id: 40,
    title: 'Goalkeeper crossing half-way',
    created_at: '2026-12-07T09:30:00Z',
    updated_at: '2026-12-07T09:31:00Z',
  },
];

export const SOURCES: Source[] = [
  { id: 1, name: 'Water polo rules', slug: 'wp', organisation: 'Invented federation', priority: 1 },
  {
    id: 2,
    name: 'Referee guidelines',
    slug: 'ref',
    organisation: 'Invented federation',
    priority: 2,
  },
];

export const ADMIN_VERSIONS: AdminVersion[] = [
  {
    id: 1,
    source: 1,
    source_name: 'Water polo rules',
    edition: '2025-2028',
    language: 'en' as AdminVersion['language'],
    valid_from: '2025-01-01',
    valid_to: null,
    file_name: 'wp-2025-en.pdf',
    state: 'ready' as AdminVersion['state'],
    active: true,
    articles: 412,
    missing_embeddings: 0,
    embedding: null,
    created_at: '2026-11-30T08:00:00Z',
  },
  {
    id: 2,
    source: 1,
    source_name: 'Water polo rules',
    edition: '2025-2028',
    language: 'fr' as AdminVersion['language'],
    valid_from: '2025-01-01',
    valid_to: null,
    file_name: 'wp-2025-fr.pdf',
    state: 'ready' as AdminVersion['state'],
    active: true,
    articles: 409,
    missing_embeddings: 0,
    embedding: null,
    created_at: '2026-11-30T08:05:00Z',
  },
  {
    id: 3,
    source: 2,
    source_name: 'Referee guidelines',
    edition: '2026',
    language: 'en' as AdminVersion['language'],
    valid_from: null,
    valid_to: null,
    file_name: 'ref-2026.pdf',
    state: 'ready' as AdminVersion['state'],
    active: false,
    articles: 96,
    missing_embeddings: 58,
    embedding: {
      state: 'running' as NonNullable<AdminVersion['embedding']>['state'],
      done: 38,
      total: 96,
      updated_at: '2026-12-09T07:52:00Z',
      error: '',
    },
    created_at: '2026-12-09T07:40:00Z',
  },
];

export const INTERPRETATIONS: Interpretation[] = [
  {
    id: 1,
    articles: [102],
    article_links: [{ id: 102, number: '8.2', title: ARTICLES.find((x) => x.id === 102)!.title }],
    version: VERSIONS[0].id,
    version_label: 'WP 2025-2028 (en)',
    title: 'Ball under water during a counter-attack',
    text: 'An invented reading: the referee looks at the intent of the player.',
    origin: 'Referees seminar',
    date: '2025-09-14',
    state: 'current' as Interpretation['state'],
    carried_to: null,
    group: null,
    translated_from: null,
    translation_stale: false,
    translations: [],
    status: 'validated' as Interpretation['status'],
    author: 'admin' as Interpretation['author'],
    source_message: null,
  },
  {
    id: 2,
    articles: [201],
    article_links: [{ id: 201, number: '20.1', title: ARTICLES.find((x) => x.id === 201)!.title }],
    version: VERSIONS[0].id,
    version_label: 'WP 2025-2028 (en)',
    title: 'Free throw taken from the wrong place',
    text: 'An invented reading: a small distance is tolerated if it brings no advantage.',
    origin: 'Technical committee',
    date: '2026-02-03',
    state: 'current' as Interpretation['state'],
    carried_to: null,
    group: null,
    translated_from: null,
    translation_stale: false,
    translations: [],
    status: 'validated' as Interpretation['status'],
    author: 'admin' as Interpretation['author'],
    source_message: null,
  },
];

/** The history of an interpretation: created, then its text edited. */
export function interpretationHistory(id: number): Revision[] {
  const note = INTERPRETATIONS.find((x) => x.id === id);
  if (!note) return [];
  const base = {
    title: note.title,
    origin: note.origin ?? '',
    status: 'validated' as Revision['status'],
    version_label: note.version_label,
    articles: note.article_links.map((a) => ({ id: a.id, number: a.number })),
  };
  type Op = NonNullable<Revision['diff']>[number]['op'];
  const before = 'An invented reading: the referee looks at the player.';
  return [
    {
      ...base,
      id: id * 10 + 2,
      at: '2026-02-04T09:00:00Z',
      action: 'edit' as Revision['action'],
      user: 'admin@example.test',
      text: note.text,
      diff: [
        { op: 'equal' as Op, text: 'An invented reading: the referee looks at the ' },
        { op: 'insert' as Op, text: 'intent of the ' },
        { op: 'equal' as Op, text: 'player.' },
      ],
    },
    {
      ...base,
      id: id * 10 + 1,
      at: '2026-02-03T09:00:00Z',
      action: 'create' as Revision['action'],
      user: null,
      text: before,
      diff: null,
    },
  ];
}

export const GLOSSARY: Glossary[] = [
  {
    id: 1,
    term_fr: 'coup franc',
    synonyms_fr: ['jet franc'],
    terms_en: ['free throw'],
    active: true,
  },
  {
    id: 2,
    term_fr: 'exclusion',
    synonyms_fr: [],
    terms_en: ['exclusion foul', 'ejection'],
    active: true,
  },
  {
    id: 3,
    term_fr: 'zone de rentrée',
    synonyms_fr: ['zone de réentrée'],
    terms_en: ['re-entry area'],
    active: false,
  },
];

export const FEEDBACK: AdminFeedback[] = [
  {
    id: 1,
    email: 'player@example.test',
    question: 'How long is an exclusion?',
    answer: 'An invented answer about the exclusion time [1].',
    comment: 'The answer forgot the case of a penalty.',
    handled: false,
    citations: [{ position: 1, label: 'WP 21.1', article: 301, version: 1 }],
    created_at: '2026-12-08T20:11:00Z',
  },
  {
    id: 2,
    email: 'coach@example.test',
    question: 'Who takes the free throw?',
    answer: 'Any player of the team [1].',
    comment: '',
    handled: true,
    citations: [{ position: 1, label: 'WP 20.1', article: 201, version: 1 }],
    created_at: '2026-12-06T14:52:00Z',
  },
];

export const PLANS: Plan[] = [
  { id: 1, name: 'Free', daily_questions: 5, is_default: true, position: 0, users: 18 },
  { id: 2, name: 'Referee', daily_questions: 50, is_default: false, position: 1, users: 4 },
  { id: 3, name: 'Federation', daily_questions: null, is_default: false, position: 2, users: 1 },
];

export const ACCOUNTS: AccountOut[] = [
  {
    id: 1,
    email: 'admin@example.test',
    first_name: 'Sam',
    last_name: 'Admin',
    invited: false,
    is_active: true,
    is_superuser: true,
    last_login: '2026-12-09T08:00:00Z',
    date_joined: '2026-11-20T10:00:00Z',
    plan: null,
    plan_until: null,
    plan_in_force: null,
    questions_today: 3,
  },
  {
    id: 7,
    email: 'player@example.test',
    first_name: 'Alex',
    last_name: 'Martin',
    invited: false,
    is_active: true,
    is_superuser: false,
    last_login: '2026-12-09T09:12:00Z',
    date_joined: '2026-12-01T17:20:00Z',
    plan: null,
    plan_until: null,
    plan_in_force: 'Free',
    questions_today: 2,
  },
  {
    id: 8,
    email: 'referee@example.test',
    first_name: 'Jo',
    last_name: 'Peeters',
    invited: false,
    is_active: true,
    is_superuser: false,
    last_login: '2026-12-08T21:40:00Z',
    date_joined: '2026-12-02T11:00:00Z',
    plan: 2,
    plan_until: '2027-06-30',
    plan_in_force: 'Referee',
    questions_today: 11,
  },
  {
    id: 9,
    email: 'new.member@example.test',
    first_name: '',
    last_name: '',
    invited: true,
    is_active: true,
    is_superuser: false,
    last_login: null,
    date_joined: '2026-12-09T07:00:00Z',
    plan: null,
    plan_until: null,
    plan_in_force: 'Free',
    questions_today: 0,
  },
  {
    id: 10,
    email: 'blocked@example.test',
    first_name: 'Chris',
    last_name: 'Doe',
    invited: false,
    is_active: false,
    is_superuser: false,
    last_login: '2026-12-03T12:00:00Z',
    date_joined: '2026-12-01T09:00:00Z',
    plan: null,
    plan_until: null,
    plan_in_force: 'Free',
    questions_today: 0,
  },
];

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Costs over `days` days ending today, with a believable weekly shape. */
export function usageStats(days: number): UsageStats {
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  const byDay: UsageStats['by_day'] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    const questions = ((i * 7 + 3) % 11) + (d.getDay() === 6 || d.getDay() === 0 ? 6 : 1);
    byDay.push({
      day: iso(d),
      questions,
      input_tokens: questions * 5200,
      output_tokens: questions * 410,
      cache_read_tokens: questions * 3100,
      cache_write_tokens: questions * 600,
      cost: (questions * 0.0213).toFixed(4),
    });
  }
  const sum = (
    k: 'questions' | 'input_tokens' | 'output_tokens' | 'cache_read_tokens' | 'cache_write_tokens',
  ): number => byDay.reduce((n, r) => n + r[k], 0);
  const questions = sum('questions');
  const cost = (questions * 0.0213).toFixed(4);
  const share = (f: number) => ({
    questions: Math.round(questions * f),
    input_tokens: Math.round(sum('input_tokens') * f),
    output_tokens: Math.round(sum('output_tokens') * f),
    cache_read_tokens: Math.round(sum('cache_read_tokens') * f),
    cache_write_tokens: Math.round(sum('cache_write_tokens') * f),
    cost: (Number(cost) * f).toFixed(4),
  });
  return {
    since: iso(since),
    totals: {
      questions,
      input_tokens: sum('input_tokens'),
      output_tokens: sum('output_tokens'),
      cache_read_tokens: sum('cache_read_tokens'),
      cache_write_tokens: sum('cache_write_tokens'),
      cost,
    },
    by_day: byDay,
    by_user: [
      { user: 8, email: 'referee@example.test', ...share(0.46) },
      { user: 7, email: 'player@example.test', ...share(0.31) },
      { user: 1, email: 'admin@example.test', ...share(0.23) },
    ],
    by_model: [
      { kind: 'ask', model: 'claude-model-a', calls: questions, ...share(0.97) },
      {
        kind: 'embed_query',
        model: 'voyage-model-b',
        calls: questions,
        ...share(0.02),
        questions: 0,
      },
      { kind: 'embed_document', model: 'voyage-model-b', calls: 3, ...share(0.01), questions: 0 },
    ],
  };
}

export const QUESTION_COSTS: QuestionCost[] = [
  {
    id: 91,
    created_at: '2026-12-09T09:12:31Z',
    user: 7,
    email: 'player@example.test',
    text: 'Can a player keep the ball under water when tackled?',
    calls: 2,
    input_tokens: 5310,
    output_tokens: 402,
    cache_read_tokens: 3120,
    cache_write_tokens: 0,
    cost: '0.0198',
  },
  {
    id: 90,
    created_at: '2026-12-08T21:40:02Z',
    user: 8,
    email: 'referee@example.test',
    text: 'How long does an exclusion last in extra time?',
    calls: 2,
    input_tokens: 5544,
    output_tokens: 455,
    cache_read_tokens: 3010,
    cache_write_tokens: 640,
    cost: '0.0231',
  },
  {
    id: 89,
    created_at: '2026-12-08T19:05:47Z',
    user: 1,
    email: 'admin@example.test',
    text: 'Where is the free throw taken after a foul in the 2 m area?',
    calls: 2,
    input_tokens: 4980,
    output_tokens: 388,
    cache_read_tokens: 3200,
    cache_write_tokens: 0,
    cost: '0.0187',
  },
];

export const QUESTION_GAPS: QuestionGap[] = [
  {
    id: 1,
    created_at: '2026-12-09T08:41:00Z',
    question_id: 120,
    email: 'referee@example.test',
    question: 'Can the goalkeeper score directly from a goal throw?',
    answer: 'The rules given do not answer this question.',
    reasons: ['not_covered' as QuestionGap['reasons'][number]],
    comment: null,
    handled: false,
    citations: [],
    unread_citations: [],
  },
  {
    id: 2,
    created_at: '2026-12-08T20:11:00Z',
    question_id: 118,
    email: 'player@example.test',
    question: 'How long is an exclusion?',
    answer: 'An invented answer about the exclusion time [1].',
    reasons: ['feedback' as QuestionGap['reasons'][number]],
    comment: 'The answer forgot the case of a penalty.',
    handled: false,
    citations: [{ position: 1, label: 'WP 21.1', article: 301, version: 1 }],
    unread_citations: [],
  },
  {
    id: 3,
    created_at: '2026-12-08T18:02:00Z',
    question_id: 117,
    email: 'coach@example.test',
    question: 'When may a team call a timeout?',
    answer: 'An invented answer citing article 5.3 [1] and article 9.9.',
    reasons: ['citation_unread' as QuestionGap['reasons'][number]],
    comment: null,
    handled: false,
    citations: [
      { position: 1, label: 'WP 5.3', article: 302, version: 1 },
      // A national rule whose number repeats the source name (invented).
      { position: 2, label: 'WP 2025-2028, WP 1', article: 302, version: 1 },
    ],
    unread_citations: ['9.9'],
  },
];
