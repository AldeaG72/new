/**
 * Where to send someone after signing in: only a path on this site. Rejects "//host",
 * "/\host" (browsers read a backslash as a slash, so it would leave the site) and any
 * value that resolves to another origin.
 */
export function safeNext(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || /[\u0000-\u001f]/.test(s)) return null;
  try {
    const base = "https://biletzel.invalid";
    const url = new URL(s, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}
