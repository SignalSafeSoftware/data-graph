export function mysqlSchemaMatches(
  pattern: string,
  database: string,
  literal: boolean,
) {
  if (literal) return pattern === database;
  let expression = "^";
  let escaped = false;
  for (const char of pattern) {
    if (!escaped && char === "\\") {
      escaped = true;
      continue;
    }
    if (!escaped && char === "%") expression += ".*";
    else if (!escaped && char === "_") expression += ".";
    else expression += char.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    escaped = false;
  }
  if (escaped) expression += "\\\\";
  return new RegExp(expression + "$", "s").test(database);
}
