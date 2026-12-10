import type { ColumnConfig, TableRow } from '../types';

/**
 * Tiny, dependency-free arithmetic evaluator for calculated columns.
 * Grammar: numbers, column references (`[Unit price]` or `unit_price`),
 * parentheses, + - * / %, and abs/round/ceil/floor/min/max/coalesce.
 * There is deliberately no comparison, boolean or assignment support.
 */

export interface ExpressionRef {
  id: string;
  key: string;
  label: string;
}

export type CompiledExpression =
  | { ok: true; evaluate: (resolve: (key: string) => number | null) => number | null }
  | { ok: false; error: string };

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' };

const FUNCTIONS = new Set([
  'abs',
  'round',
  'ceil',
  'floor',
  'min',
  'max',
  'coalesce',
]);

const normalizeRef = (value: string) =>
  value.trim().toLowerCase().replace(/\s+/g, ' ');

function tokenize(input: string): Token[] | string {
  const tokens: Token[] = [];
  let index = 0;

  while (index < input.length) {
    const char = input[index];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (/[0-9.]/.test(char)) {
      let text = '';
      while (index < input.length && /[0-9.]/.test(input[index])) {
        text += input[index];
        index += 1;
      }
      const value = Number(text);
      if (!Number.isFinite(value)) return `“${text}” is not a number.`;
      tokens.push({ kind: 'number', value });
      continue;
    }

    if (char === '[') {
      const end = input.indexOf(']', index + 1);
      if (end < 0) return 'A column reference is missing its closing ].';
      const name = input.slice(index + 1, end).trim();
      if (name === '') return 'A column reference is empty.';
      tokens.push({ kind: 'ident', value: name });
      index = end + 1;
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      let text = '';
      while (index < input.length && /[A-Za-z0-9_ ]/.test(input[index])) {
        text += input[index];
        index += 1;
      }
      tokens.push({ kind: 'ident', value: text.trim() });
      continue;
    }

    if ('+-*/%'.includes(char)) {
      tokens.push({ kind: 'op', value: char });
      index += 1;
      continue;
    }

    if (char === '(') {
      tokens.push({ kind: 'lparen' });
      index += 1;
      continue;
    }

    if (char === ')') {
      tokens.push({ kind: 'rparen' });
      index += 1;
      continue;
    }

    if (char === ',') {
      tokens.push({ kind: 'comma' });
      index += 1;
      continue;
    }

    return `Unexpected character “${char}”.`;
  }

  return tokens;
}

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'ref'; key: string }
  | { kind: 'negate'; node: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

/** Resolves a reference against the table's columns, keys taking priority. */
function buildRefMap(refs: ExpressionRef[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const ref of refs) {
    for (const candidate of [ref.id, ref.key, ref.label]) {
      const key = normalizeRef(candidate);
      if (key !== '' && !map.has(key)) map.set(key, ref.key);
    }
  }
  return map;
}

export function compileExpression(
  input: string,
  refs: ExpressionRef[],
): CompiledExpression {
  const source = input.trim();
  if (source === '') return { ok: false, error: 'Enter an expression.' };

  const tokens = tokenize(source);
  if (typeof tokens === 'string') return { ok: false, error: tokens };

  const refMap = buildRefMap(refs);
  let position = 0;
  let failure: string | null = null;

  const fail = (message: string): never => {
    throw new Error(message);
  };
  const peek = () => tokens[position];
  const next = () => tokens[position++];

  const parsePrimary = (): Node => {
    const token = next();
    if (!token) fail('The expression ends unexpectedly.');
    if (token!.kind === 'number') return { kind: 'number', value: token!.value };
    if (token!.kind === 'lparen') {
      const node = parseAdditive();
      const close = next();
      if (!close || close.kind !== 'rparen') fail('Missing a closing ).');
      return node;
    }
    if (token!.kind === 'ident') {
      const name = token!.value;
      const following = peek();
      if (following && following.kind === 'lparen') {
        const lower = name.toLowerCase();
        if (!FUNCTIONS.has(lower)) {
          fail(`Unknown function “${name}”.`);
        }
        next();
        const args: Node[] = [];
        if (peek() && peek()!.kind !== 'rparen') {
          args.push(parseAdditive());
          while (peek() && peek()!.kind === 'comma') {
            next();
            args.push(parseAdditive());
          }
        }
        const close = next();
        if (!close || close.kind !== 'rparen') {
          fail(`Missing a closing ) after ${name}(.`);
        }
        if (lower === 'round' || lower === 'abs' || lower === 'ceil' || lower === 'floor') {
          if (args.length < 1 || args.length > 2) {
            fail(`${name}() takes one or two arguments.`);
          }
        }
        if (lower !== 'coalesce' && lower !== 'min' && lower !== 'max') {
          if (args.length === 0) fail(`${name}() needs an argument.`);
        }
        if (lower === 'coalesce' && args.length === 0) {
          fail('coalesce() needs at least one argument.');
        }
        return { kind: 'call', name: lower, args };
      }

      const key = refMap.get(normalizeRef(name));
      if (!key) {
        return fail(`Unknown column “${name}”.`);
      }
      return { kind: 'ref', key };
    }
    return fail('Expected a number, column name or (.');
  };

  const parseUnary = (): Node => {
    const token = peek();
    if (token && token.kind === 'op' && (token.value === '-' || token.value === '+')) {
      next();
      const node = parseUnary();
      return token.value === '-' ? { kind: 'negate', node } : node;
    }
    return parsePrimary();
  };

  const parseTerm = (): Node => {
    let node = parseUnary();
    while (true) {
      const token = peek();
      if (!token || token.kind !== 'op' || !'*/%'.includes(token.value)) break;
      next();
      node = { kind: 'binary', op: token.value, left: node, right: parseUnary() };
    }
    return node;
  };

  const parseAdditive = (): Node => {
    let node = parseTerm();
    while (true) {
      const token = peek();
      if (!token || token.kind !== 'op' || !'+-'.includes(token.value)) break;
      next();
      node = { kind: 'binary', op: token.value, left: node, right: parseTerm() };
    }
    return node;
  };

  let tree: Node;
  try {
    tree = parseAdditive();
    if (position < tokens.length) fail('Unexpected text after the expression.');
  } catch (problem) {
    failure = problem instanceof Error ? problem.message : 'Invalid expression.';
    return { ok: false, error: failure };
  }

  const evaluateNode = (node: Node, resolve: (key: string) => number | null): number | null => {
    switch (node.kind) {
      case 'number':
        return node.value;
      case 'ref':
        return resolve(node.key);
      case 'negate': {
        const value = evaluateNode(node.node, resolve);
        return value == null ? null : -value;
      }
      case 'binary': {
        const left = evaluateNode(node.left, resolve);
        const right = evaluateNode(node.right, resolve);
        if (left == null || right == null) return null;
        const value =
          node.op === '+'
            ? left + right
            : node.op === '-'
              ? left - right
              : node.op === '*'
                ? left * right
                : node.op === '/'
                  ? right === 0
                    ? NaN
                    : left / right
                  : right === 0
                    ? NaN
                    : left % right;
        return Number.isFinite(value) ? value : null;
      }
      case 'call': {
        const args = node.args.map((arg) => evaluateNode(arg, resolve));
        if (node.name === 'coalesce') {
          const found = args.find((value) => value != null);
          return found ?? null;
        }
        if (args.some((value) => value == null)) return null;
        const numbers = args as number[];
        switch (node.name) {
          case 'abs':
            return Math.abs(numbers[0]);
          case 'ceil':
            return Math.ceil(numbers[0]);
          case 'floor':
            return Math.floor(numbers[0]);
          case 'round': {
            const digits = Math.max(0, Math.min(6, Math.round(numbers[1] ?? 0)));
            const factor = 10 ** digits;
            return Math.round(numbers[0] * factor) / factor;
          }
          case 'min':
            return numbers.length === 0 ? null : Math.min(...numbers);
          case 'max':
            return numbers.length === 0 ? null : Math.max(...numbers);
          default:
            return null;
        }
      }
      default:
        return null;
    }
  };

  return {
    ok: true,
    evaluate: (resolve) => {
      const value = evaluateNode(tree, resolve);
      return value != null && Number.isFinite(value) ? value : null;
    },
  };
}

/**
 * Fills calculated columns into row values (without mutating the stored rows).
 * `resolve` lets callers include committed edits so results follow them.
 */
export function applyComputedColumns(
  rows: TableRow[],
  configs: ColumnConfig[],
  resolve?: (row: TableRow, config: ColumnConfig) => unknown,
): TableRow[] {
  const computed = configs.filter(
    (config) => typeof config.computed === 'string' && config.computed !== '',
  );
  if (computed.length === 0) return rows;

  const compiled = new Map<string, CompiledExpression>();
  for (const config of computed) {
    compiled.set(config.id, compileExpression(config.computed ?? '', configs));
  }

  const valueOf = (row: TableRow, config: ColumnConfig): unknown =>
    resolve ? resolve(row, config) : row.values[config.key];

  const fill = (row: TableRow): TableRow => {
    const values = { ...row.values };
    for (const config of computed) {
      const expression = compiled.get(config.id);
      if (!expression || !expression.ok) continue;
      const result = expression.evaluate((key) => {
        const target = configs.find((candidate) => candidate.key === key);
        if (!target) return null;
        const raw = target === config ? values[target.key] : valueOf(row, target);
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
      });
      if (result != null) values[config.key] = result;
    }
    return row.children
      ? { ...row, values, children: row.children.map(fill) }
      : { ...row, values };
  };

  return rows.map(fill);
}
