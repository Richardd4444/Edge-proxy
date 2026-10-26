import type { EdgeConfig, HttpMethod, MatchType, PathRule } from './types';

// Semántica obligatoria: exact > prefix más largo > glob; empate → mayor priority.

const TYPE_RANK: Record<MatchType, number> = { exact: 0, prefix: 1, glob: 2 };

export function comparePrecedence(a: PathRule, b: PathRule): number {
  const byType = TYPE_RANK[a.match.type] - TYPE_RANK[b.match.type];
  if (byType !== 0) return byType;
  if (a.match.type === 'prefix') {
    const byLength = b.match.pattern.length - a.match.pattern.length;
    if (byLength !== 0) return byLength;
  }
  const byPriority = (b.priority ?? 0) - (a.priority ?? 0);
  if (byPriority !== 0) return byPriority;
  return a.id.localeCompare(b.id);
}

export function sortByPrecedence(paths: readonly PathRule[]): PathRule[] {
  return [...paths].sort(comparePrecedence);
}

function globToRegExp(glob: string): RegExp {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i] ?? '';
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        source += '.*';
        i++;
      } else {
        source += '[^/]*';
      }
    } else if (ch === '?') {
      source += '[^/]';
    } else {
      source += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

export function matchesPath(rule: PathRule, path: string, method: HttpMethod): boolean {
  const { type, pattern, methods } = rule.match;
  if (methods && methods.length > 0 && !methods.includes(method)) return false;
  switch (type) {
    case 'exact':
      return path === pattern;
    case 'prefix':
      return path.startsWith(pattern);
    case 'glob':
      return globToRegExp(pattern).test(path);
  }
}

export interface ResolvedRule {
  rule: PathRule | null;
  /** Reglas que coincidían pero perdieron por precedencia. */
  shadowed: PathRule[];
}

export function resolvePathRule(config: EdgeConfig, path: string, method: HttpMethod): ResolvedRule {
  const candidates = sortByPrecedence(config.paths.filter((r) => matchesPath(r, path, method)));
  const [rule = null, ...shadowed] = candidates;
  return { rule, shadowed };
}

export function describeMatch(rule: PathRule): string {
  const methods = rule.match.methods?.length ? rule.match.methods.join(', ') : 'todos los métodos';
  return `${rule.match.type} ${rule.match.pattern} · ${methods}`;
}
