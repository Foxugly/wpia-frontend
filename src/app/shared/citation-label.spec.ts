import { citationLabel } from './citation-label';

describe('citationLabel', () => {
  it('keeps an article label as is', () => {
    expect(citationLabel('WP 2025-2028, article 8.2')).toBe('WP 2025-2028, article 8.2');
    expect(citationLabel('WP 21.1')).toBe('WP 21.1');
  });

  it('does not repeat the source name when the number starts with it', () => {
    expect(citationLabel('WP 2025-2028, WP 1')).toBe('WP 1 (2025-2028)');
    expect(citationLabel('Water Polo 2026, Water Polo B3')).toBe('Water Polo B3 (2026)');
  });

  it('keeps an interpretation title after the edition', () => {
    expect(citationLabel('WP 2025-2028, WP 1 (A made-up title)')).toBe(
      'WP 1 (2025-2028) (A made-up title)',
    );
  });

  it('keeps a label whose number only shares part of the name', () => {
    expect(citationLabel('WP 2025-2028, WPX 1')).toBe('WP 2025-2028, WPX 1');
  });

  it('keeps the new API form as is, even with a comma in the title', () => {
    expect(citationLabel('WP 1 (2025-2028)')).toBe('WP 1 (2025-2028)');
    expect(citationLabel('WP 1 (2025-2028) (Made up, WP view)')).toBe(
      'WP 1 (2025-2028) (Made up, WP view)',
    );
  });
});
