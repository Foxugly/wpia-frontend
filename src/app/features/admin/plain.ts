/** An answer without its « [n] » citation markers (the admin lists show the bare text). */
export const plain = (text: string): string => text.replace(/\s*(\[\d{1,3}\])+/g, '');
