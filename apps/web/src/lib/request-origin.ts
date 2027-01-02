/**
 * Validate browser Origin against the explicitly configured application origin.
 * Do not compare Host or X-Forwarded-Host: reverse proxies may rewrite them.
 * Missing or malformed configuration fails closed.
 */
export function isAllowedRequestOrigin(
  requestOrigin: string | null,
  configuredOrigin: string | undefined
): boolean {
  if (!requestOrigin || !configuredOrigin) return false;

  try {
    const expected = new URL(configuredOrigin);
    const actual = new URL(requestOrigin);

    if (
      (expected.protocol !== "https:" && expected.protocol !== "http:") ||
      (actual.protocol !== "https:" && actual.protocol !== "http:") ||
      expected.username ||
      expected.password ||
      actual.username ||
      actual.password
    ) {
      return false;
    }

    return actual.origin === expected.origin;
  } catch {
    return false;
  }
}
