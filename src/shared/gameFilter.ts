import ignore, { type Ignore } from 'ignore';
import type { GameFilter } from './types';

export const DEFAULT_GAME_FILTER: GameFilter = { patterns: [] };

/**
 * Filter patterns use .gitignore syntax (via the `ignore` package), matched case-insensitively against paths relative to the game folder:
 * one pattern per line, `#` comments, `*` / `**` / `?` / `[abc]`, a leading or middle `/` anchors to the game folder, a trailing `/` matches folders only,
 * and `!` re-includes. Files matching the patterns are skipped. To back up only some files, ignore everything and re-include them:
 * lines `*`, then `!*` + `/` (folders), then `!*.sav`.
 */

export function normalizePatterns(list: string[]): string[] {
  return list.map((line) => line.replace(/\r/g, '').trim()).filter((line) => line !== '');
}

/** One pattern per line. */
export function parsePatterns(text: string): string[] {
  return normalizePatterns(text.split('\n'));
}

export function formatPatterns(patterns: string[]): string {
  return patterns.join('\n');
}

/** Accepts current filters as well as ones saved before patterns existed (a `mode` plus an `extensions` list). */
export function normalizeFilter(filter: (Partial<GameFilter> & { mode?: string; extensions?: string[] }) | null | undefined): GameFilter {
  if (!filter) return { patterns: [] };
  const extensions = (filter.extensions ?? []).map((ext) => ext.trim().replace(/^\*?\./, '')).filter((ext) => ext !== '');
  const legacy: string[] = [];
  if (filter.mode === 'blacklist') legacy.push(...extensions.map((ext) => `*.${ext}`));
  else if (filter.mode === 'whitelist' && extensions.length > 0) legacy.push('*', '!*/', ...extensions.map((ext) => `!*.${ext}`));
  return { patterns: normalizePatterns([...(filter.patterns ?? []), ...legacy]) };
}

const matcherCache = new WeakMap<string[], Ignore>();

function getMatcher(patterns: string[]): Ignore {
  let matcher = matcherCache.get(patterns);
  if (!matcher) {
    matcher = ignore().add(patterns);
    matcherCache.set(patterns, matcher);
  }
  return matcher;
}

/** `relativePath` is the file's path relative to the game's local folder. */
export function isFileIncluded(filter: GameFilter, relativePath: string): boolean {
  if (filter.patterns.length === 0) return true;
  const normalized = relativePath.replace(/\\+/g, '/').replace(/^(\.?\/)+/, '');
  let ignored = false;
  try {
    ignored = normalized !== '' && getMatcher(filter.patterns).ignores(normalized);
  } catch {
    ignored = false;
  }
  return !ignored;
}
