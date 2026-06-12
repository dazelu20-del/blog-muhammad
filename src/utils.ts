export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeLike(pattern: string): string {
  return pattern.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export function wordPreview(text: string, maxLen = 150): string {
  const words = text.trim().split(/\s+/);
  let result = "";
  for (const word of words) {
    const next = result ? `${result} ${word}` : word;
    if (next.length > maxLen) break;
    result = next;
  }
  if (result.length < text.trim().length) {
    return `${result}...`;
  }
  return result;
}

export function safeNext(next: string | null | undefined): string {
  if (!next) return "/";
  if (!next.startsWith("/")) return "/";
  if (next.startsWith("//")) return "/";
  if (next.includes("\\")) return "/";
  return next;
}

export function jsonError(error: string, status: number): Response {
  return Response.json({ ok: false, error }, { status });
}

export function isSecureRequest(url: URL): boolean {
  return url.protocol === "https:";
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function darkenHex(hex: string, amount = 0.15): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = Math.max(0, Math.floor(parseInt(full.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.floor(parseInt(full.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.floor(parseInt(full.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function accentStyle(color: string | null | undefined): string {
  if (!color) return "";
  const hover = darkenHex(color);
  return ` style="--accent: ${color}; --accent-hover: ${hover}"`;
}
