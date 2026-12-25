const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a canonical UUID string (used before querying uuid-typed columns). */
export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}
