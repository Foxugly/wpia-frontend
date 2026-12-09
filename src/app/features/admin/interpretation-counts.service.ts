import { Injectable, inject, signal } from '@angular/core';

import { AdminService } from '../../api';

/** What is left to do on the interpretations, shown on their tab. */
@Injectable({ providedIn: 'root' })
export class InterpretationCountsService {
  private readonly api = inject(AdminService);
  /** Interpretations of a replaced edition, neither carried over nor archived. */
  readonly toCarry = signal(0);

  refresh(): void {
    this.api.adminInterpretationsSummary().subscribe({
      next: (s) => this.toCarry.set(s.to_carry),
      // A badge only: the page itself shows the error.
      error: () => undefined,
    });
  }
}
