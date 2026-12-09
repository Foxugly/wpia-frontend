import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';
import { TreeNode } from '@openng/optimus-ui/api';
import { TextareaModule } from '@openng/optimus-ui/textarea';
import { TreeSelectModule } from '@openng/optimus-ui/treeselect';

import { AdminService, Article, Interpretation, RuleVersion, RulesService } from '../../api';
import { AdminPage } from './admin-page';

/** The longest title the API takes. */
const TITLE_MAX = 200;

const short = (text: string): string => (text.length > 80 ? `${text.slice(0, 79)}…` : text);

/** The node of that key, at any depth. */
export function findNode<T>(nodes: TreeNode<T>[], key: string): TreeNode<T> | null {
  for (const node of nodes) {
    if (node.key === key) return node;
    const below = findNode(node.children ?? [], key);
    if (below) return below;
  }
  return null;
}

/**
 * The articles of a version as a tree, by their parents, in the rulebook's order. A root in a
 * section (an appendix) sits under a node of that section, which cannot be picked.
 */
export function articleTree(articles: Article[]): TreeNode<Article>[] {
  const nodes = new Map<number, TreeNode<Article>>();
  for (const a of articles) {
    nodes.set(a.id, { key: String(a.id), label: `${a.number} ${short(a.title || a.text)}`.trim(), data: a, children: [], leaf: true });
  }
  const roots: TreeNode<Article>[] = [];
  const sections = new Map<string, TreeNode<Article>>();
  for (const a of articles) {
    const node = nodes.get(a.id)!;
    const parent = a.parent === null ? undefined : nodes.get(a.parent);
    if (parent) {
      parent.children!.push(node);
      parent.leaf = false;
    } else if (a.section) {
      let section = sections.get(a.section);
      if (!section) {
        section = { key: `section:${a.section}`, label: a.section, selectable: false, children: [], leaf: false };
        sections.set(a.section, section);
        roots.push(section);
      }
      section.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/** `/admin/interpretations`: official readings attached to one or several articles of a version. */
@Component({
  selector: 'app-admin-interpretations',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule, TextareaModule, TreeSelectModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <form class="admin-form" (ngSubmit)="submit()">
      <h2>{{ (editing() ? 'common.edit' : 'common.add') | transloco }}</h2>
      @if (fromQuestion() || fromReport()) { <p-message class="from-question" severity="info" [text]="'admin.interpretations.from_question' | transloco" /> }
      @if (editing(); as e) { <span class="muted">{{ e.version_label }}</span> }
      <label for="i-version">{{ 'admin.interpretations.version' | transloco }}</label>
      <select id="i-version" name="version" [ngModel]="version()" (ngModelChange)="pick($event)">
        @for (v of versions(); track v.id) { <option [ngValue]="v.id">{{ v.source }} {{ v.edition }} ({{ v.language }})</option> }
      </select>
      <label for="i-article">{{ 'admin.interpretations.number' | transloco }}</label>
      <!-- Picking a chapter does not pick its articles: no propagation. -->
      <p-treeselect
        inputId="i-article"
        name="articles"
        [options]="tree()"
        [(ngModel)]="picked"
        selectionMode="checkbox"
        display="chip"
        [propagateSelectionUp]="false"
        [propagateSelectionDown]="false"
        [filter]="true"
        filterBy="label"
        [filterPlaceholder]="'admin.interpretations.find' | transloco"
        [placeholder]="'admin.interpretations.pick' | transloco"
        [emptyMessage]="'admin.interpretations.no_article' | transloco"
        [showClear]="true"
        scrollHeight="24rem"
        [fluid]="true"
        appendTo="body"
      />
      @for (a of chosen(); track a.id) { <span class="muted found">{{ a.number }} {{ a.title || a.text }}</span> }
      <label for="i-title">{{ 'admin.interpretations.title' | transloco }}</label>
      <input pInputText id="i-title" name="title" [(ngModel)]="title" />
      <label for="i-text">{{ 'admin.interpretations.text' | transloco }}</label>
      <textarea pTextarea id="i-text" name="text" rows="5" [(ngModel)]="text"></textarea>
      <label for="i-origin">{{ 'admin.interpretations.origin' | transloco }}</label>
      <input pInputText id="i-origin" name="origin" [(ngModel)]="origin" />
      <div class="admin-row">
        <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
        @if (editing()) { <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="edit(null)" /> }
      </div>
    </form>
    @for (i of rows(); track i.id) {
      <article class="card">
        <span class="muted">{{ i.version_label }} · {{ numbers(i) }} {{ i.origin }}</span>
        <p><strong>{{ i.title }}</strong></p>
        <p>{{ i.text }}</p>
        <div class="admin-row">
          <p-button size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(i)" />
          <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(i)" />
        </div>
      </article>
    }
    @if (rows().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="fetch(page + 1)" /> }
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InterpretationsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly rules = inject(RulesService);
  protected readonly rows = signal<Interpretation[]>([]);
  protected readonly count = signal(0);
  protected readonly versions = signal<RuleVersion[]>([]);
  protected readonly version = signal<number | null>(null);
  protected readonly editing = signal<Interpretation | null>(null);
  private readonly articles = signal<Article[]>([]);
  protected readonly tree = computed(() => articleTree(this.articles()));
  /** The nodes ticked in the tree (a section has no article: never kept). */
  protected readonly picked = signal<TreeNode<Article>[]>([]);
  protected readonly chosen = computed(() =>
    (this.picked() ?? []).flatMap((n) => (n.data ? [n.data] : [])).sort((a, b) => this.order(a) - this.order(b)),
  );
  protected title = '';
  protected text = '';
  protected origin = '';
  protected page = 1;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** The « Questions à traiter » row this form started from: saving marks it handled. */
  protected readonly fromQuestion = signal<number | null>(null);
  /** The « Signalements » report this form started from: saving marks it handled. */
  protected readonly fromReport = signal<number | null>(null);
  /** The articles to start on (a citation's, or the edited interpretation's), ticked once their version is loaded. */
  private start: number[] = [];

  constructor() {
    super();
    const params = this.route.snapshot.queryParamMap;
    const question = Number(params.get('question'));
    const report = Number(params.get('feedback'));
    const asked = (params.get('text') ?? '').trim();
    const version = Number(params.get('version'));
    const article = Number(params.get('article'));
    if (article > 0) this.start = [article];
    if (question > 0) this.fromQuestion.set(question);
    if (report > 0) this.fromReport.set(report);
    if (asked) {
      this.title = asked.length > TITLE_MAX ? `${asked.slice(0, TITLE_MAX - 1)}…` : asked;
      this.text = asked;
    }
    this.fetch(1);
    this.load(this.rules.rulesList(), (list) => {
      this.versions.set(list);
      const first = list.find((v) => v.id === version) ?? list[0];
      if (first) this.pick(first.id);
    });
  }

  protected pick(id: number): void {
    this.version.set(id);
    this.articles.set([]);
    this.picked.set([]);
    this.load(this.rules.rulesRetrieve({ id }), (v) => {
      if (this.version() !== id) return;
      this.articles.set(v.articles);
      const start = this.start;
      this.start = [];
      this.picked.set(start.flatMap((pk) => findNode(this.tree(), String(pk)) ?? []));
    });
  }

  protected edit(i: Interpretation | null): void {
    this.editing.set(i);
    this.title = i?.title ?? '';
    this.text = i?.text ?? '';
    this.origin = i?.origin ?? '';
    if (i) {
      // Its version's tree, its articles ticked.
      this.start = [...i.articles];
      this.pick(i.version);
    } else {
      this.picked.set([]);
    }
  }

  /** Its article numbers, in the rulebook's order. */
  protected numbers(i: Interpretation): string {
    return i.article_links.map((a) => a.number).join(', ');
  }

  private order(a: Article): number {
    return this.articles().indexOf(a);
  }

  protected submit(): void {
    const body = { title: this.title.trim(), text: this.text.trim(), origin: this.origin.trim() };
    if (!body.title || !body.text) return;
    const editing = this.editing();
    const articles = this.chosen().map((a) => a.id);
    if (!articles.length) {
      this.errorKey.set('admin.interpretations.unknown_article');
      return;
    }
    const call = editing
      ? this.api.adminInterpretationsPartialUpdate({ id: editing.id, patchedInterpretation: { ...body, articles } })
      : this.api.adminInterpretationsCreate({ interpretation: { ...body, articles } as Interpretation });
    const question = editing ? null : this.fromQuestion();
    const report = editing ? null : this.fromReport();
    this.save(call, () => {
      this.edit(null);
      this.fetch(1);
      if (question !== null) this.handled(question);
      if (report !== null) this.reportHandled(report);
    });
  }

  /** The question is answered by the new interpretation: off the « to do » list, and out of the URL. */
  private handled(question: number): void {
    this.fromQuestion.set(null);
    this.load(this.api.adminQuestionsPartialUpdate({ id: question, patchedQuestionGap: { handled: true } }), () => undefined);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** The report is answered by the new interpretation. */
  private reportHandled(report: number): void {
    this.fromReport.set(null);
    this.load(this.api.adminFeedbackPartialUpdate({ id: report, patchedAdminFeedback: { handled: true } }), () => undefined);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  protected remove(i: Interpretation): void {
    this.confirmDelete(i.title, () => this.save(this.api.adminInterpretationsDestroy({ id: i.id }), () => this.fetch(1), false));
  }

  protected fetch(page: number): void {
    this.page = page;
    this.load(this.api.adminInterpretationsList({ page }), (p) => {
      this.count.set(p.count);
      this.rows.update((list) => (page === 1 ? p.results : [...list, ...p.results]));
    });
  }
}
