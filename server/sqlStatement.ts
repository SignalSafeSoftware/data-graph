/** Validate query boundaries without rewriting literals or quoted identifiers. */
export function singleResultStatement(sql: string, mysql = false): string {
  const source = sql.trim();
  let mask = "";
  let depth = 0;
  let separator = -1;
  for (let index = 0; index < source.length;) {
    const char = source[index] ?? "";
    if (source.startsWith("--", index) || (mysql && char === "#")) {
      if (
        mysql &&
        source.startsWith("--", index) &&
        !/\s/.test(source[index + 2] ?? " ")
      )
        throw new Error("Use whitespace after SQL line-comment markers.");
      const end = source.slice(index).search(/[\r\n]/);
      index = end < 0 ? source.length : index + end;
      mask += " ";
    } else if (source.startsWith("/*", index)) {
      if (/^\/\*(?:!|[mM]!|\+)/.test(source.slice(index)))
        throw new Error("Executable SQL comments are not supported.");
      let nesting = 1;
      index += 2;
      while (index < source.length && nesting) {
        if (source.startsWith("/*", index))
          throw new Error("Nested SQL comments are not supported.");
        else if (source.startsWith("*/", index)) {
          nesting--;
          index += 2;
        } else index++;
      }
      if (nesting) throw new Error("Unclosed SQL comment.");
      mask += " ";
    } else if (char === "'" || char === '"' || char === "`") {
      const quote = char;
      let closed = false;
      index++;
      while (index < source.length) {
        if (source[index] === "\\")
          throw new Error(
            "Use doubled quotes instead of backslash escapes in SQL literals.",
          );
        if (source[index] === quote) {
          if (source[index + 1] === quote) {
            index += 2;
            continue;
          }
          index++;
          closed = true;
          break;
        }
        index++;
      }
      if (!closed) throw new Error("Unclosed SQL quote.");
      mask += " quoted ";
    } else if (
      !mysql &&
      !/[A-Za-z_0-9$]/.test(source[index - 1] ?? " ") &&
      char === "$" &&
      /^\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$/.test(source.slice(index))
    ) {
      const tag = source
        .slice(index)
        .match(/^\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$/)?.[0];
      if (!tag) throw new Error("Invalid SQL quote.");
      const end = source.indexOf(tag, index + tag.length);
      if (end < 0) throw new Error("Unclosed SQL dollar quote.");
      index = end + tag.length;
      mask += " quoted ";
    } else {
      if (char === "(") depth++;
      if (char === ")" && --depth < 0)
        throw new Error("Unbalanced SQL parentheses.");
      if (char === ";") separator = index;
      mask += char;
      index++;
    }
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
