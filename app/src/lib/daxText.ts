// DAX editor text commands (Home → Format / Find / Replace in the DAX view):
// a token-preserving formatter (only whitespace outside strings, quoted names
// and comments changes) plus find/replace over the query text.

interface Token {
  text: string
  /** String literal, quoted table name, bracketed name or comment: verbatim. */
  verbatim: boolean
}

function tokenize(text: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i)
      const stop = end < 0 ? text.length : end
      out.push({ text: text.slice(i, stop).trimEnd(), verbatim: true })
      i = stop
      continue
    }
    if (c === '-' && text[i + 1] === '-') {
      // DAX line comment: formatting used to split it into `- - note`
      // and swallow the rest of the line into the expression.
      const end = text.indexOf('\n', i)
      const stop = end < 0 ? text.length : end
      out.push({ text: text.slice(i, stop).trimEnd(), verbatim: true })
      i = stop
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end < 0 ? text.length : end + 2
      out.push({ text: text.slice(i, stop), verbatim: true })
      i = stop
      continue
    }
    if (c === '"' || c === "'" || c === '[') {
      const close = c === '[' ? ']' : c
      let j = i + 1
      while (j < text.length) {
        if (text[j] === close) {
          if (text[j + 1] === close) {
            j += 2
            continue
          }
          j++
          break
        }
        j++
      }
      out.push({ text: text.slice(i, j), verbatim: true })
      i = j
      continue
    }
    const word = /^[\p{L}_][\p{L}\p{N}_.]*/u.exec(text.slice(i))
    if (word) {
      out.push({ text: word[0], verbatim: false })
      i += word[0].length
      continue
    }
    // 1.5e10 and .5 are one number: splitting them (`1.5 e10`, `. 5`)
    // changed the expression's meaning.
    const number = /^(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(text.slice(i))
    if (number) {
      out.push({ text: number[0], verbatim: false })
      i += number[0].length
      continue
    }
    const op = /^(<=|>=|<>|==|=>|&&|\|\||:=)/.exec(text.slice(i))
    out.push({ text: op ? op[0] : c, verbatim: false })
    i += op ? op[0].length : 1
  }
  return out
}

const KEYWORDS = new Set([
  'DEFINE', 'MEASURE', 'COLUMN', 'TABLE', 'VAR', 'RETURN', 'EVALUATE', 'ORDER', 'BY', 'START',
  'AT', 'TRUE', 'FALSE', 'BLANK', 'IN', 'NOT', 'AND', 'OR',
])

/**
 * Formats DAX: keywords upper-cased, one argument per line inside parentheses
 * (indented by depth), `VAR`/`RETURN`/`EVALUATE`/`DEFINE` at line starts.
 * Idempotent; tokens (and therefore the meaning) are preserved exactly.
 */
export function formatDax(text: string): string {
  const tokens = tokenize(text)
  if (tokens.length === 0) return text
  const lines: string[] = []
  let line = ''
  let depth = 0
  const flush = () => {
    if (line.trim()) lines.push(line.trimEnd())
    line = ''
  }
  const indent = () => '    '.repeat(depth)
  for (let k = 0; k < tokens.length; k++) {
    const tok = tokens[k]
    const upper = tok.verbatim ? tok.text : tok.text.toUpperCase()
    const isKeyword = !tok.verbatim && KEYWORDS.has(upper)
    const shown = isKeyword ? upper : tok.text
    if (shown === '(' || shown === '{') {
      line += shown
      depth++
      flush()
      line = indent()
      continue
    }
    if (shown === ')' || shown === '}') {
      flush()
      depth = Math.max(0, depth - 1)
      line = indent() + shown
      continue
    }
    if (shown === ',') {
      line += ','
      flush()
      line = indent()
      continue
    }
    if (isKeyword && ['VAR', 'RETURN', 'EVALUATE', 'DEFINE', 'ORDER'].includes(upper) && line.trim()) {
      flush()
      line = indent()
    }
    // Sales[Amount] stays glued; a bare [Measure] after an operator
    // keeps its space.
    const glued = shown.startsWith('[') && /[\p{L}\p{N}_'\]]$/u.test(line.trimEnd())
    if (line.trim() && !line.endsWith(' ') && !glued && !line.endsWith('[')) line += ' '
    line += shown
    if (tok.verbatim && (tok.text.startsWith('//') || tok.text.startsWith('--'))) {
      flush()
      line = indent()
    }
  }
  flush()
  return lines.join('\n')
}

/** All match ranges of `needle` in `text` (case-insensitive unless told). */
export function findAll(text: string, needle: string, caseSensitive = false): { start: number; end: number }[] {
  if (!needle) return []
  if (caseSensitive) {
    const out: { start: number; end: number }[] = []
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + Math.max(1, needle.length))) {
      out.push({ start: i, end: i + needle.length })
    }
    return out
  }
  // Case folding can change length (İ folds to two code units), so
  // indices into the folded text are not indices into the original:
  // fold per code point and map every folded offset back.
  const pin = needle.toLowerCase()
  let hay = ''
  const origin: number[] = []
  for (let i = 0; i < text.length;) {
    const ch = String.fromCodePoint(text.codePointAt(i) ?? 0)
    const folded = ch.toLowerCase()
    for (let k = 0; k < folded.length; k++) origin.push(i)
    hay += folded
    i += ch.length
  }
  origin.push(text.length)
  const out: { start: number; end: number }[] = []
  for (let i = hay.indexOf(pin); i >= 0; i = hay.indexOf(pin, i + Math.max(1, pin.length))) {
    const lastOrigin = origin[i + pin.length - 1]
    out.push({ start: origin[i], end: lastOrigin + String.fromCodePoint(text.codePointAt(lastOrigin) ?? 0).length })
  }
  return out
}

/** The next match at or after `from`, wrapping to the first; `null` if none. */
export function findNext(text: string, needle: string, from: number, caseSensitive = false): { start: number; end: number } | null {
  const all = findAll(text, needle, caseSensitive)
  return all.find((m) => m.start >= from) ?? all[0] ?? null
}

/** Replaces every match; returns the new text and how many were replaced. */
export function replaceAll(text: string, needle: string, replacement: string, caseSensitive = false): { text: string; count: number } {
  const matches = findAll(text, needle, caseSensitive)
  let out = ''
  let last = 0
  for (const m of matches) {
    out += text.slice(last, m.start) + replacement
    last = m.end
  }
  return { text: out + text.slice(last), count: matches.length }
}

/**
 * One TSV field for Copy: a cell containing a tab, newline or quote is
 * quoted (quotes doubled), as Excel expects on paste. Unquoted, one
 * such cell silently shifted every following column and row.
 */
export function tsvField(text: string): string {
  // A cell a spreadsheet would run as a formula (=, +, @, or - before
  // a non-number) is quoted with a leading apostrophe, as Excel's own
  // text marker: pasted results must stay data, never execute.
  const guarded = /^[=+@]/.test(text) || /^-[^0-9.]/.test(text) ? `'${text}` : text
  return /[\t\n\r"]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
}

/** A DAX result as TSV (header + rows), safe to paste into a spreadsheet. */
export function resultToTsv(
  columns: readonly { name: string }[],
  rows: readonly (readonly { text: string; isBlank: boolean }[])[],
): string {
  const head = columns.map((c) => tsvField(c.name)).join('\t')
  const body = rows.map((r) => r.map((c) => tsvField(c.isBlank ? '' : c.text)).join('\t')).join('\n')
  return body ? `${head}\n${body}` : head
}

/**
 * Indents (`outdent: false`) or outdents the lines a selection touches,
 * for Tab / Shift+Tab in the query editor. Tab used to replace a
 * multiline selection with a single tab character, deleting the text.
 * Returns the new text and the selection covering the touched lines.
 */
export function indentLines(
  text: string,
  selStart: number,
  selEnd: number,
  outdent: boolean,
): { text: string; start: number; end: number } {
  const start = text.lastIndexOf('\n', selStart - 1) + 1
  const endBreak = text.indexOf('\n', Math.max(selStart, selEnd - 1))
  const end = endBreak < 0 ? text.length : endBreak
  const lines = text.slice(start, end).split('\n')
  const changed = lines
    .map((l) => (outdent ? l.replace(/^\t|^ {1,4}/, '') : l.trim() === '' ? l : `\t${l}`))
    .join('\n')
  return {
    text: text.slice(0, start) + changed + text.slice(end),
    start,
    end: start + changed.length,
  }
}
