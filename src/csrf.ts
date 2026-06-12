import type { SessionData } from "./types";
import { timingSafeEqual } from "./utils";

export function getCsrfToken(request: Request, session: SessionData | null): string | null {
  const header = request.headers.get("X-CSRF-Token");
  if (header) return header;
  return null;
}

export async function extractCsrfToken(request: Request): Promise<string | null> {
  const header = request.headers.get("X-CSRF-Token");
  if (header) return header;

  const contentType = request.headers.get("Content-Type") ?? "";
  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const form = await request.clone().formData();
    const token = form.get("csrf_token");
    return typeof token === "string" ? token : null;
  }
  return null;
}

export function csrfValid(session: SessionData | null, token: string | null): boolean {
  if (!session || !token) return false;
  return timingSafeEqual(session.csrfToken, token);
}

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
