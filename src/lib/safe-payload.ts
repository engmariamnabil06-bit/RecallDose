/**
 * Reading an API payload that may be missing the part you expect.
 *
 * A response can arrive without the object a page assumes: an older deploy, a
 * partial failure, a shape change on one endpoint. Dereferencing it then blanks
 * the whole page, and a blank black screen is the worst failure there is,
 * because the student cannot tell whether the site broke or they did. Every read
 * of a payload goes through these, so a missing field becomes a zero or an empty
 * list and the page still says something true.
 */
export function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asRecord<T extends Record<string, unknown>>(value: unknown, fallback: T): T {
  return value && typeof value === "object" ? ({ ...fallback, ...(value as T) }) : fallback;
}
