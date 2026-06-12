import { secretKey } from "./db";
import type { Env, SessionData } from "./types";
import { isSecureRequest, timingSafeEqual } from "./utils";

const SESSION_COOKIE = "session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 14;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function sign(data: string, secret: string): Promise<string> {
  const key = await getHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return bytesToHex(new Uint8Array(sig));
}

export function generateCsrfToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(bytes);
}

export async function createSessionCookie(
  data: SessionData,
  env: Env,
  secure: boolean
): Promise<string> {
  const payload = btoa(JSON.stringify(data));
  const sig = await sign(payload, secretKey(env));
  const value = `${payload}.${sig}`;
  const flags = [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE}`,
  ];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}

export async function parseSession(
  request: Request,
  env: Env
): Promise<SessionData | null> {
  const cookie = request.headers.get("Cookie");
  if (!cookie) return null;

  const match = cookie.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  if (!match) return null;

  const [payload, sig] = match[1].split(".");
  if (!payload || !sig) return null;

  const expected = await sign(payload, secretKey(env));
  if (!timingSafeEqual(sig, expected)) return null;

  try {
    const data = JSON.parse(atob(payload)) as SessionData;
    if (!data.csrfToken) return null;
    return data;
  } catch {
    return null;
  }
}

export function clearSessionCookie(secure: boolean): string {
  const flags = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2:100000:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = parseInt(parts[1], 10);
  const salt = hexToBytes(parts[2]);
  const expected = parts[3];

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return timingSafeEqual(bytesToHex(new Uint8Array(derived)), expected);
}

export function getCsrfFromRequest(request: Request): string | null {
  const header = request.headers.get("X-CSRF-Token");
  if (header) return header;

  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return null;
  }
  return null;
}

export async function getCsrfFromForm(request: Request): Promise<string | null> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await request.clone().formData();
    const token = form.get("csrf_token");
    return typeof token === "string" ? token : null;
  }
  if (contentType.includes("multipart/form-data")) {
    const form = await request.clone().formData();
    const token = form.get("csrf_token");
    return typeof token === "string" ? token : null;
  }
  return getCsrfFromRequest(request);
}

export function validateCsrf(
  session: SessionData | null,
  token: string | null
): boolean {
  if (!session || !token) return false;
  return timingSafeEqual(session.csrfToken, token);
}

export function sessionSecure(request: Request): boolean {
  return isSecureRequest(new URL(request.url));
}
