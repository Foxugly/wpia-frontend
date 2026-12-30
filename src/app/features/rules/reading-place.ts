import { Injectable } from '@angular/core';

/** Where the reader is in the rulebook, kept while the page is open. */
@Injectable({ providedIn: 'root' })
export class ReadingPlace {
  /** Opened chapters, by version. */
  private readonly chapters = new Map<number, ReadonlySet<number>>();
  /** The article opened from the rulebook, then the ones paged to. */
  private article: number | null = null;

  open(version: number): ReadonlySet<number> {
    return this.chapters.get(version) ?? new Set();
  }

  remember(version: number, chapters: ReadonlySet<number>): void {
    this.chapters.set(version, chapters);
  }

  leaveFor(article: number): void {
    this.article = article;
  }

  /** Only follows a reader who came from the rulebook, not one sent by a citation. */
  turnedTo(article: number): void {
    if (this.article !== null) this.article = article;
  }

  /** The article to come back to, once. */
  back(): number | null {
    const article = this.article;
    this.article = null;
    return article;
  }
}
