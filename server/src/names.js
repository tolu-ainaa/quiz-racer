import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

const rude = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
export const NAME_MAX = 16;

/**
 * Tidy a nickname and check it. Returns { name } or { error }.
 * Letters and numbers from any language are fine. The rude-word list is English only.
 */
export function checkName(raw) {
  if (typeof raw !== 'string') return { error: 'Enter a nickname' };
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const length = [...name].length;
  if (length < 2 || length > NAME_MAX) return { error: `Use 2 to ${NAME_MAX} characters` };
  if (!/^[\p{L}\p{M}\p{N} ._-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return { error: 'Use letters and numbers' };
  // Also check without separators, so "b a d" doesn't slip through.
  if (rude.hasMatch(name) || rude.hasMatch(name.replace(/[ ._-]/g, ''))) return { error: 'Try a different nickname' };
  return { name };
}
