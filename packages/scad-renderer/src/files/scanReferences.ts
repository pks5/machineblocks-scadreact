export type ReferenceKind = 'use' | 'include' | 'import' | 'surface';

export interface ScannedReference {
  kind: ReferenceKind;
  /** The decoded path, or the source text of a non-literal argument. */
  reference: string;
  line: number;
  column: number;
  problem?: 'dynamic' | 'malformed';
}

interface Token {
  type: 'identifier' | 'string' | 'punctuation' | 'library';
  value: string;
  start: number;
  end: number;
  kind?: 'use' | 'include';
  malformed?: boolean;
}

const IDENTIFIER = /[A-Za-z0-9_$]/;
const TWO_CHAR_OPERATORS = new Set(['==', '!=', '<=', '>=', '&&', '||']);
const OPENING = new Set(['(', '[', '{']);
const CLOSING = new Set([')', ']', '}']);

/**
 * Finds `use <…>`, `include <…>`, `import(…)` and `surface(…)` references in SCAD source,
 * following OpenSCAD's lexical rules for comments, strings and library statements.
 */
export function scanReferences(source: string): ScannedReference[] {
  const tokens = tokenize(source);
  const locate = createLocator(source);
  const references: ScannedReference[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'library') {
      references.push({
        kind: token.kind!,
        reference: token.value,
        ...locate(token.start),
        ...(token.malformed ? { problem: 'malformed' as const } : {}),
      });
      continue;
    }
    if (token.type !== 'identifier' || (token.value !== 'import' && token.value !== 'surface')) continue;
    if (tokens[i + 1]?.value !== '(' || tokens[i + 1].type !== 'punctuation') continue;
    const previous = tokens[i - 1];
    if (previous?.type === 'identifier' && (previous.value === 'module' || previous.value === 'function')) continue;

    const kind = token.value;
    const argument = fileArgument(tokens, i + 2);
    if (!argument || argument.length === 0) {
      references.push({ kind, reference: '', ...locate(token.start), problem: 'malformed' });
    } else if (argument.length === 1 && argument[0].type === 'string') {
      references.push({ kind, reference: argument[0].value, ...locate(argument[0].start + 1) });
    } else {
      const text = source.slice(argument[0].start, argument[argument.length - 1].end);
      references.push({ kind, reference: text, ...locate(argument[0].start), problem: 'dynamic' });
    }
  }
  return references;
}

/**
 * Tokens of the file argument of a call whose arguments start at `start`: the argument named
 * `file`, else the first positional one. Undefined when the call is not closed.
 */
function fileArgument(tokens: Token[], start: number): Token[] | undefined {
  const args: Token[][] = [[]];
  let depth = 0;
  let i = start;
  for (; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'punctuation') {
      if (depth === 0 && token.value === ')') break;
      if (depth === 0 && token.value === ',') {
        args.push([]);
        continue;
      }
      if (OPENING.has(token.value)) depth++;
      else if (CLOSING.has(token.value)) depth--;
    }
    args[args.length - 1].push(token);
  }
  if (i >= tokens.length) return undefined;

  const isNamed = (arg: Token[]) => arg.length >= 2 && arg[0].type === 'identifier' && arg[1].value === '=' && arg[1].type === 'punctuation';
  const named = args.find((arg) => isNamed(arg) && arg[0].value === 'file');
  if (named) return named.slice(2);
  return args.find((arg) => arg.length > 0 && !isNamed(arg));
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const length = source.length;
  let i = 0;
  while (i < length) {
    const char = source[i];
    if (char === '/' && source[i + 1] === '/') {
      while (i < length && source[i] !== '\n') i++;
    } else if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? length : end + 2;
    } else if (char === '"') {
      i = readString(source, i, tokens);
    } else if (IDENTIFIER.test(char)) {
      const start = i;
      while (i < length && IDENTIFIER.test(source[i])) i++;
      const value = source.slice(start, i);
      if (value === 'use' || value === 'include') i = readLibrary(source, start, i, value, tokens);
      else tokens.push({ type: 'identifier', value, start, end: i });
    } else if (/\s/.test(char)) {
      i++;
    } else {
      const pair = source.slice(i, i + 2);
      const value = TWO_CHAR_OPERATORS.has(pair) ? pair : char;
      tokens.push({ type: 'punctuation', value, start: i, end: i + value.length });
      i += value.length;
    }
  }
  return tokens;
}

/** Reads `use <path>` / `include <path>`, or emits the keyword as identifier if no `<` follows. */
function readLibrary(source: string, start: number, end: number, keyword: 'use' | 'include', tokens: Token[]): number {
  let i = end;
  while (i < source.length && ' \t\r\n'.includes(source[i])) i++;
  if (source[i] !== '<') {
    tokens.push({ type: 'identifier', value: keyword, start, end });
    return end;
  }
  const pathStart = i + 1;
  let pathEnd = pathStart;
  while (pathEnd < source.length && source[pathEnd] !== '>' && source[pathEnd] !== '\n') pathEnd++;
  const closed = source[pathEnd] === '>';
  tokens.push({
    type: 'library',
    kind: keyword,
    value: source.slice(pathStart, pathEnd).replace(/\r$/, ''),
    start: pathStart,
    end: pathEnd,
    malformed: !closed || pathEnd === pathStart,
  });
  return closed ? pathEnd + 1 : pathEnd;
}

/** Reads a string literal starting at the opening quote, decoding OpenSCAD escapes. */
function readString(source: string, start: number, tokens: Token[]): number {
  let value = '';
  let i = start + 1;
  while (i < source.length && source[i] !== '"') {
    if (source[i] !== '\\') {
      value += source[i++];
      continue;
    }
    const next = source[i + 1];
    const hex = (digits: number) => {
      const text = source.slice(i + 2, i + 2 + digits);
      return /^[0-9a-fA-F]+$/.test(text) && text.length === digits ? Number.parseInt(text, 16) : null;
    };
    const simple: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"' };
    if (next in simple) {
      value += simple[next];
      i += 2;
    } else if (next === 'x' && hex(2) !== null) {
      value += String.fromCodePoint(hex(2)!);
      i += 4;
    } else if (next === 'u' && hex(4) !== null) {
      value += String.fromCodePoint(hex(4)!);
      i += 6;
    } else if (next === 'U' && hex(6) !== null && hex(6)! <= 0x10ffff) {
      value += String.fromCodePoint(hex(6)!);
      i += 8;
    } else {
      value += '\\';
      i += 1;
    }
  }
  tokens.push({ type: 'string', value, start, end: Math.min(i + 1, source.length) });
  return i + 1;
}

function createLocator(source: string): (offset: number) => { line: number; column: number } {
  const lineStarts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') lineStarts.push(i + 1);
  return (offset) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lineStarts[middle] <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low + 1, column: offset - lineStarts[low] + 1 };
  };
}
