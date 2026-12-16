import { Injectable, inject, signal } from '@angular/core';

import { AdminService } from '../../api';

/** The questions left to handle, shown on their tab: the open rows' count, one row fetched. */
@Injectable({ providedIn: 'root' })
export class QuestionCountsService {
  private readonly api = inject(AdminService);
  /** Answers not covered, reported or citing unread articles, not handled yet. */
  readonly open = signal(0);

  refresh(): void {
    this.api.adminQuestionsList({ handled: false, pageSize: 1 }).subscribe({
      next: (p) => this.open.set(p.count),
      // A badge only: the page itself shows the error.
      error: () => undefined,
    });
  }
}
