/** Preserve canonical UTF-16 ordering used by graph IDs and layout keys. */
export function compareGraphKeys(left: string, right: string): number {
  return Number(left > right) - Number(left < right);
}
