/**
 * Source-level rewriting for instance-node group membership.
 *
 * Sculta's `inst()` creates its instance nodes with the group named in that
 * statement, and native group()/setSolidGroup operations cannot reparent
 * instance nodes. This scanner finds `inst()` calls whose current group is a
 * readable string literal (or omitted, meaning the scene root) and rewrites
 * only their group argument (or inserts one when absent), preserving every
 * other source character. Calls whose group is an expression that cannot be
 * read statically are left alone; the service verifies that no source-group
 * instance node is left behind before committing.
 */

interface SignificantRange {
  start: number;
  end: number;
}

interface ParsedInstCall {
  currentGroup: string | null;
  groupValue: SignificantRange | null;
  atValue: SignificantRange | null;
  hasArguments: boolean;
  trailingComma: boolean;
}

export interface InstGroupRewriteResult {
  code: string;
  rewrittenCount: number;
}

function isIdentifierStart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z_]/.test(char);
}

function isIdentifierPart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_]/.test(char);
}

function isWhitespace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char);
}

function skipQuoted(code: string, index: number): number {
  const quote = code[index]!;
  let cursor = index + 1;
  while (cursor < code.length) {
    if (code[cursor] === '\\') {
      cursor += 2;
      continue;
    }
    if (code[cursor] === quote) return cursor + 1;
    cursor++;
  }
  return code.length;
}

function skipComment(code: string, index: number): number {
  const newline = code.indexOf('\n', index);
  return newline < 0 ? code.length : newline + 1;
}

function skipTrivia(code: string, index: number, end: number): number {
  let cursor = index;
  while (cursor < end) {
    if (isWhitespace(code[cursor])) {
      cursor++;
    } else if (code[cursor] === '#') {
      cursor = Math.min(skipComment(code, cursor), end);
    } else {
      break;
    }
  }
  return cursor;
}

function significantRange(code: string, start: number, end: number): SignificantRange | null {
  let cursor = start;
  let first = -1;
  let last = -1;
  while (cursor < end) {
    if (isWhitespace(code[cursor])) {
      cursor++;
      continue;
    }
    if (code[cursor] === '#') {
      cursor = Math.min(skipComment(code, cursor), end);
      continue;
    }
    if (code[cursor] === '"' || code[cursor] === "'") {
      const after = Math.min(skipQuoted(code, cursor), end);
      if (first < 0) first = cursor;
      last = after - 1;
      cursor = after;
      continue;
    }
    if (first < 0) first = cursor;
    last = cursor;
    cursor++;
  }
  return first < 0 ? null : { start: first, end: last + 1 };
}

function findTopLevelEquals(code: string, start: number, end: number): number | null {
  let depth = 0;
  let cursor = start;
  while (cursor < end) {
    if (code[cursor] === '#') {
      cursor = Math.min(skipComment(code, cursor), end);
      continue;
    }
    if (code[cursor] === '"' || code[cursor] === "'") {
      cursor = Math.min(skipQuoted(code, cursor), end);
      continue;
    }
    const char = code[cursor]!;
    if (char === '(' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === ']' || char === '}') depth = Math.max(0, depth - 1);
    else if (char === '=' && depth === 0) return cursor;
    cursor++;
  }
  return null;
}

function findMatchingParen(code: string, openParen: number): number {
  let depth = 0;
  let cursor = openParen;
  while (cursor < code.length) {
    if (code[cursor] === '#') {
      cursor = skipComment(code, cursor);
      continue;
    }
    if (code[cursor] === '"' || code[cursor] === "'") {
      cursor = skipQuoted(code, cursor);
      continue;
    }
    if (code[cursor] === '(') depth++;
    else if (code[cursor] === ')') {
      depth--;
      if (depth === 0) return cursor;
    }
    cursor++;
  }
  return -1;
}

function stringLiteralValue(text: string): string | null {
  if (text.length < 2) return null;
  const quote = text[0]!;
  if ((quote !== '"' && quote !== "'") || text[text.length - 1] !== quote) return null;
  return text.slice(1, -1);
}

function parseInstCall(code: string, openParen: number, closeParen: number): ParsedInstCall | null {
  const segments: Array<[number, number]> = [];
  let depth = 0;
  let segmentStart = openParen + 1;
  let cursor = openParen + 1;
  while (cursor < closeParen) {
    if (code[cursor] === '#') {
      cursor = Math.min(skipComment(code, cursor), closeParen);
      continue;
    }
    if (code[cursor] === '"' || code[cursor] === "'") {
      cursor = Math.min(skipQuoted(code, cursor), closeParen);
      continue;
    }
    const char = code[cursor]!;
    if (char === '(' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === ']' || char === '}') depth = Math.max(0, depth - 1);
    else if (char === ',' && depth === 0) {
      segments.push([segmentStart, cursor]);
      segmentStart = cursor + 1;
    }
    cursor++;
  }
  segments.push([segmentStart, closeParen]);

  let groupValue: SignificantRange | null = null;
  let atValue: SignificantRange | null = null;
  let hasArguments = false;
  for (const [start, end] of segments) {
    const value = significantRange(code, start, end);
    if (!value) continue;
    hasArguments = true;
    const equals = findTopLevelEquals(code, value.start, value.end);
    if (equals === null) continue;
    const keywordRange = significantRange(code, value.start, equals);
    const keyword = keywordRange ? code.slice(keywordRange.start, keywordRange.end) : '';
    if (keyword === 'group') groupValue = significantRange(code, equals + 1, value.end);
    else if (keyword === 'at') atValue = significantRange(code, equals + 1, value.end);
  }

  let currentGroup: string | null = '';
  if (groupValue) {
    currentGroup = stringLiteralValue(code.slice(groupValue.start, groupValue.end));
  }
  const trailingComma =
    segments.length > 1
    && significantRange(code, segments[segments.length - 1]![0], segments[segments.length - 1]![1]) === null;
  return { currentGroup, groupValue, atValue, hasArguments, trailingComma };
}

function quotedGroup(group: string): string {
  return JSON.stringify(group);
}

/**
 * Rewrite the `group=` argument of every `inst()` call whose current group is
 * `fromGroup` to `toGroup`. An omitted group argument means the scene root.
 */
export function rewriteInstGroupCalls(
  code: string,
  fromGroup: string,
  toGroup: string,
): InstGroupRewriteResult {
  if (fromGroup === toGroup) return { code, rewrittenCount: 0 };
  const edits: Array<{ start: number; end: number; text: string }> = [];
  let rewrittenCount = 0;
  let cursor = 0;
  while (cursor < code.length) {
    const char = code[cursor]!;
    if (char === '#') {
      cursor = skipComment(code, cursor);
      continue;
    }
    if (char === '"' || char === "'") {
      cursor = skipQuoted(code, cursor);
      continue;
    }
    if (!isIdentifierStart(char)) {
      cursor++;
      continue;
    }
    const tokenStart = cursor;
    while (cursor < code.length && isIdentifierPart(code[cursor])) cursor++;
    if (code.slice(tokenStart, cursor) !== 'inst') continue;
    const openParen = skipTrivia(code, cursor, code.length);
    if (code[openParen] !== '(') continue;
    const closeParen = findMatchingParen(code, openParen);
    if (closeParen < 0) break;
    const call = parseInstCall(code, openParen, closeParen);
    if (call?.currentGroup === fromGroup) {
      rewrittenCount++;
      const groupLiteral = quotedGroup(toGroup);
      if (call.groupValue) {
        edits.push({ start: call.groupValue.start, end: call.groupValue.end, text: groupLiteral });
      } else {
        const suffix = call.hasArguments
          ? call.trailingComma ? `group=${groupLiteral},` : `, group=${groupLiteral}`
          : `group=${groupLiteral}`;
        edits.push({ start: closeParen, end: closeParen, text: suffix });
      }
    }
    cursor = closeParen + 1;
  }
  if (edits.length === 0) return { code, rewrittenCount: 0 };
  edits.sort((left, right) => right.start - left.start);
  let updated = code;
  for (const edit of edits) {
    updated = updated.slice(0, edit.start) + edit.text + updated.slice(edit.end);
  }
  return { code: updated, rewrittenCount };
}

function isInstGroupInSubtree(candidate: string, target: string): boolean {
  return candidate === target || candidate.startsWith(`${target}/`);
}

function formatInstDelta(value: number): string {
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function shiftExpression(axis: string, delta: number): string {
  if (delta === 0) return axis;
  const magnitude = formatInstDelta(Math.abs(delta));
  return delta > 0 ? `${axis} + ${magnitude}` : `${axis} - ${magnitude}`;
}

/**
 * A single-position `at=(x,y,z)` is wrapped as a one-element list; a list
 * expression (literal, comprehension or variable) is iterated directly.
 */
function translatedAtExpression(atText: string, delta: readonly [number, number, number]): string {
  const text = atText.trim();
  let iterable = `(${text})`;
  if (text.startsWith('(')) {
    const close = findMatchingParen(text, 0);
    if (close === text.length - 1) {
      const inner = text.slice(1, close).trim();
      if (!inner.startsWith('[')) iterable = `[${text}]`;
    }
  }
  const body = [
    shiftExpression('_gx', delta[0]),
    shiftExpression('_gy', delta[1]),
    shiftExpression('_gz', delta[2]),
  ].join(', ');
  return `[(${body}) for (_gx, _gy, _gz) in ${iterable}]`;
}

export interface InstTranslationResult {
  code: string;
  rewrittenCount: number;
}

/**
 * Add a translation to every `inst()` call whose literal group argument is the
 * target group or one of its descendants. The translation is applied by
 * wrapping the call's `at=` expression, so every copy from the call moves
 * together and non-target calls keep their source characters. Calls with a
 * non-literal group argument cannot be matched and are left untouched.
 */
export function translateInstGroupCalls(
  code: string,
  targetGroup: string,
  delta: readonly [number, number, number],
): InstTranslationResult {
  if (targetGroup === '') throw new Error('Group translation requires a named group');
  const edits: Array<{ start: number; end: number; text: string }> = [];
  let rewrittenCount = 0;
  let cursor = 0;
  while (cursor < code.length) {
    const char = code[cursor]!;
    if (char === '#') {
      cursor = skipComment(code, cursor);
      continue;
    }
    if (char === '"' || char === "'") {
      cursor = skipQuoted(code, cursor);
      continue;
    }
    if (!isIdentifierStart(char)) {
      cursor++;
      continue;
    }
    const tokenStart = cursor;
    while (cursor < code.length && isIdentifierPart(code[cursor])) cursor++;
    if (code.slice(tokenStart, cursor) !== 'inst') continue;
    const openParen = skipTrivia(code, cursor, code.length);
    if (code[openParen] !== '(') continue;
    const closeParen = findMatchingParen(code, openParen);
    if (closeParen < 0) break;
    const call = parseInstCall(code, openParen, closeParen);
    if (call && call.currentGroup !== null && isInstGroupInSubtree(call.currentGroup, targetGroup)) {
      if (!call.atValue) {
        throw new Error(`inst() call in group "${call.currentGroup}" has no at= argument to translate`);
      }
      const atText = code.slice(call.atValue.start, call.atValue.end);
      edits.push({
        start: call.atValue.start,
        end: call.atValue.end,
        text: translatedAtExpression(atText, delta),
      });
      rewrittenCount++;
    }
    cursor = closeParen + 1;
  }
  if (edits.length === 0) return { code, rewrittenCount: 0 };
  edits.sort((left, right) => right.start - left.start);
  let updated = code;
  for (const edit of edits) {
    updated = updated.slice(0, edit.start) + edit.text + updated.slice(edit.end);
  }
  return { code: updated, rewrittenCount };
}
