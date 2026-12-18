const BASE = "http://local.invalid";

/**
 * The page to open after sign-in, taken from the `next` query parameter. Only a path on this site
 * is allowed. Anything else, including tricks like "/\evil.com" or "/<tab>/evil.com" that browsers
 * read as another host, becomes "/".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || next.trim() !== next || !next.startsWith("/")) return "/";
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return "/";
  }
  // Resolve the way a browser would, then require that we are still on our own origin.
  if (url.origin !== BASE) return "/";
  // The stripped, parsed form is what the router will see; it cannot start with "//" or "/\".
  return `${url.pathname}${url.search}${url.hash}`;
}
