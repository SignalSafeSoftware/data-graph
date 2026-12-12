interface SqlToken {
  next: number;
  mask: string;
}
function lineComment(source: string, index: number, mysql: boolean): SqlToken {
  if (
    mysql &&
    source.startsWith("--", index) &&
    !/\s/.test(source[index + 2] ?? " ")
  )
    throw new Error("Use whitespace after SQL line-comment markers.");
  const end = source.slice(index).search(/[\r\n]/);
  return { next: end < 0 ? source.length : index + end, mask: " " };
}
function blockComment(source: string, index: number): SqlToken {
  if (/^\/\*(?:!|[mM]!|\+)/.test(source.slice(index)))
    throw new Error("Executable SQL comments are not supported.");
  let next = index + 2;
  while (next < source.length) {
    if (source.startsWith("/*", next))
      throw new Error("Nested SQL comments are not supported.");
    if (source.startsWith("*/", next)) return { next: next + 2, mask: " " };
    next++;
  }
  throw new Error("Unclosed SQL comment.");
}
function quotedToken(source: string, index: number, quote: string): SqlToken {
  let next = index + 1;
  while (next < source.length) {
    if (source[next] === "\\")
      throw new Error(
        "Use doubled quotes instead of backslash escapes in SQL literals.",
      );
    if (source[next] !== quote) {
      next++;
      continue;
    }
    if (source[next + 1] !== quote) return { next: next + 1, mask: " quoted " };
    next += 2;
  }
  throw new Error("Unclosed SQL quote.");
}
function dollarQuoteTag(source: string, index: number, mysql: boolean) {
  if (mysql || source[index] !== "$" || /[\w$]/.test(source[index - 1] ?? " "))
    return undefined;
  return /^\$(?:[A-Za-z_]\w*)?\$/.exec(source.slice(index))?.[0];
}
function sqlToken(source: string, index: number, mysql: boolean): SqlToken {
  const char = source.charAt(index);
  if (source.startsWith("--", index) || (mysql && char === "#"))
    return lineComment(source, index, mysql);
  if (source.startsWith("/*", index)) return blockComment(source, index);
  if (char === "'" || char === '"' || char === "`")
    return quotedToken(source, index, char);
  const tag = dollarQuoteTag(source, index, mysql);
  if (tag) {
    const end = source.indexOf(tag, index + tag.length);
    if (end < 0) throw new Error("Unclosed SQL dollar quote.");
    return { next: end + tag.length, mask: " quoted " };
  }
  return { next: index + 1, mask: char };
}
/** Validate query boundaries without rewriting literals or quoted identifiers. */
export function singleResultStatement(sql: string, mysql = false): string {
  const source = sql.trim();
  let mask = "";
  let depth = 0;
  let separator = -1;
  for (let index = 0; index < source.length;) {
    const token = sqlToken(source, index, mysql);
    if (token.mask === "(") depth++;
    if (token.mask === ")" && --depth < 0)
      throw new Error("Unbalanced SQL parentheses.");
    if (token.mask === ";") separator = index;
    mask += token.mask;
    index = token.next;
  }
  if (depth !== 0) throw new Error("Unbalanced SQL parentheses.");
  if (!/^\s*(SELECT|WITH)\b/i.test(mask))
    throw new Error("Only read-only SELECT or WITH queries are supported.");
  if (/\bINTO\b/i.test(mask))
    throw new Error("SELECT INTO and file output are not supported.");
  if (mask.includes(";")) {
    if (!/^[^;]*;\s*$/.test(mask)) throw new Error("Run one query at a time.");
    return source.slice(0, separator);
  }
  return source;
}
