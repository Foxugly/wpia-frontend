import { Injectable, computed, inject, signal } from '@angular/core';

import { AdminService } from '../../api';

/** What is left to do on the interpretations, shown on their tab. */
@Injectable({ providedIn: 'root' })
export class InterpretationCountsService {
  private readonly api = inject(AdminService);
  /** Interpretations of a replaced edition, neither carried over nor archived. */
  readonly toCarry = signal(0);
  /** Claude's drafts, to validate or delete. */
  readonly drafts = signal(0);
  /** Everything waiting for the superadmin. */
  readonly waiting = computed(() => this.toCarry() + this.drafts());

  refresh(): void {
    this.api.adminInterpretationsSummary().subscribe({
      next: (s) => {
        this.toCarry.set(s.to_carry);
        this.drafts.set(s.drafts);
      },
      // A badge only: the page itself shows the error.
      error: () => undefined,
    });
  }
}
