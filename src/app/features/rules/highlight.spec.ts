import { highlight } from './highlight';

const hits = (text: string, query: string) => highlight(text, query).filter((p) => p.hit).map((p) => p.text);

describe('highlight', () => {
  it('marks whole words, whatever the case, the accents or the plural', () => {
    expect(hits('Les Pénalités et la pénalité.', 'penalites')).toEqual(['Pénalités', 'pénalité']);
  });

  it('leaves short and common words alone', () => {
    expect(hits('Le ballon est dans la main', 'dans la main')).toEqual(['main']);
    expect(hits('de la', 'de la')).toEqual([]);
  });

  it('loses nothing of the text', () => {
    const text = 'Un 🤽 joueur — exclu !';
    expect(highlight(text, 'joueur exclu').map((p) => p.text).join('')).toBe(text);
    expect(hits(text, 'joueur exclu')).toEqual(['joueur', 'exclu']);
  });
});
