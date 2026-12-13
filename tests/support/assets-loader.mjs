import { readFile } from "node:fs/promises";

// Match Vite asset imports while leaving every JavaScript module real.
export async function resolve(specifier, context, nextResolve) {
  if (/\.(?:css|woff)(?:\?(?:raw|url))?$/.test(specifier)) {
    const [path, query] = specifier.split("?");
    const result = await nextResolve(path, context);
    return { ...result, url: result.url + (query ? "?" + query : "") };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (/\.(?:css|woff)(?:\?(?:raw|url))?$/.test(url)) {
    const location = new URL(url);
    const query = location.search;
    location.search = "";
    const value =
      query === "?raw"
        ? await readFile(location, "utf8")
        : query === "?url"
          ? location.href
          : "";
    return {
      format: "module",
      source: "export default " + JSON.stringify(value),
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
