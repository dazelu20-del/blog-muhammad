import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import worker from "../src/index";
import { initDb } from "../src/db";

async function fetchApp(
  path: string,
  init: RequestInit = {},
  cookies = ""
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (cookies) headers.set("Cookie", cookies);
  const request = new Request(`http://localhost${path}`, { ...init, headers });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function extractCsrf(html: string): string {
  const inputMatch = html.match(/name="csrf_token" value="([^"]+)"/);
  if (inputMatch) return inputMatch[1];
  const metaMatch = html.match(/name="csrf-token" content="([^"]+)"/);
  if (metaMatch) return metaMatch[1];
  throw new Error("CSRF token not found");
}

function getCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  if (setCookies.length) {
    return setCookies.map((c) => c.split(";")[0]).join("; ");
  }
  const single = response.headers.get("Set-Cookie");
  return single ? single.split(";")[0] : "";
}

async function signupAndLogin(username: string, email: string, password: string) {
  let res = await fetchApp("/signup");
  let cookies = getCookies(res);
  let csrf = extractCsrf(await res.text());

  res = await fetchApp(
    "/signup",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf_token: csrf, username, email, password }),
    },
    cookies
  );
  expect(res.status).toBe(302);

  res = await fetchApp("/login");
  cookies = getCookies(res) || cookies;
  csrf = extractCsrf(await res.text());

  res = await fetchApp(
    "/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf_token: csrf, username, password }),
    },
    cookies
  );
  expect(res.status).toBe(302);
  return getCookies(res) || cookies;
}

beforeEach(async () => {
  await initDb(env.DB);
  await env.DB.exec("DELETE FROM reactions");
  await env.DB.exec("DELETE FROM comments");
  await env.DB.exec("DELETE FROM posts");
  await env.DB.exec("DELETE FROM users");
});

describe("home", () => {
  it("GET / returns 200", async () => {
    const res = await fetchApp("/");
    expect(res.status).toBe(200);
  });
});

describe("auth", () => {
  it("sign up and log in", async () => {
    const cookies = await signupAndLogin("alice", "alice@example.com", "password123");
    const res = await fetchApp("/new", {}, cookies);
    expect(res.status).toBe(200);
  });

  it("can log in with email address", async () => {
    let res = await fetchApp("/signup");
    let cookies = getCookies(res);
    let csrf = extractCsrf(await res.text());

    res = await fetchApp(
      "/signup",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          username: "emailuser",
          email: "emailuser@example.com",
          password: "password123",
        }),
      },
      cookies
    );
    expect(res.status).toBe(302);

    res = await fetchApp("/login");
    cookies = getCookies(res) || cookies;
    csrf = extractCsrf(await res.text());

    res = await fetchApp(
      "/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          username: "emailuser@example.com",
          password: "password123",
        }),
      },
      cookies
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
  });

  it("rejects duplicate username case-insensitively", async () => {
    await signupAndLogin("Alice", "a@example.com", "password123");
    let res = await fetchApp("/signup");
    const cookies = getCookies(res);
    const csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/signup",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          username: "alice",
          email: "b@example.com",
          password: "password123",
        }),
      },
      cookies
    );
    expect(res.status).toBe(400);
  });

  it("wrong password returns 400", async () => {
    await signupAndLogin("bob", "bob@example.com", "password123");
    let res = await fetchApp("/login");
    const cookies = getCookies(res);
    const csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, username: "bob", password: "wrongpass" }),
      },
      cookies
    );
    expect(res.status).toBe(400);
  });

  it("redirects guest from protected route", async () => {
    const res = await fetchApp("/new");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("/login?next=/new");
  });

  it("blocks open redirect", async () => {
    await signupAndLogin("carol", "carol@example.com", "password123");
    let res = await fetchApp("/login?next=//evil.com");
    let cookies = getCookies(res);
    let csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          username: "carol",
          password: "password123",
          next: "//evil.com",
        }),
      },
      cookies
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
  });
});

describe("posts", () => {
  it("author can create, edit, delete", async () => {
    const cookies = await signupAndLogin("dave", "dave@example.com", "password123");

    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          title: "Hello",
          body: "World content here",
        }),
      },
      cookies
    );
    expect(res.status).toBe(302);
    const loc = res.headers.get("Location")!;
    const postId = loc.match(/\/post\/(\d+)/)![1];

    res = await fetchApp(`/post/${postId}`, {}, cookies);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Hello");

    res = await fetchApp(`/edit/${postId}`, {}, cookies);
    csrf = extractCsrf(await res.text());
    res = await fetchApp(
      `/edit/${postId}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrf_token: csrf,
          title: "Updated",
          body: "New body",
        }),
      },
      cookies
    );
    expect(res.status).toBe(302);

    const eveCookies = await signupAndLogin("eve", "eve@example.com", "password123");
    res = await fetchApp("/", {}, eveCookies);
    const eveCsrf = extractCsrf(await res.text());
    res = await fetchApp(
      `/edit/${postId}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: eveCsrf, title: "Hack", body: "Hack" }),
      },
      eveCookies
    );
    expect(res.status).toBe(403);

    res = await fetchApp(`/edit/${postId}`, {}, cookies);
    csrf = extractCsrf(await res.text());
    res = await fetchApp(
      `/delete/${postId}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf }),
      },
      cookies
    );
    expect(res.status).toBe(302);
  });

  it("returns 404 for unknown post", async () => {
    const res = await fetchApp("/post/99999");
    expect(res.status).toBe(404);
  });
});

describe("comments", () => {
  it("logged-in user can comment", async () => {
    const cookies = await signupAndLogin("frank", "frank@example.com", "password123");
    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, title: "T", body: "B" }),
      },
      cookies
    );
    const postId = res.headers.get("Location")!.match(/\/post\/(\d+)/)![1];

    res = await fetchApp(`/post/${postId}`, {}, cookies);
    csrf = extractCsrf(await res.text());
    res = await fetchApp(
      `/api/post/${postId}/comment`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ body: "Nice post!" }),
      },
      cookies
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.comment.body).toBe("Nice post!");
  });

  it("guest gets 401", async () => {
    const cookies = await signupAndLogin("grace", "grace@example.com", "password123");
    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, title: "T", body: "B" }),
      },
      cookies
    );
    const postId = res.headers.get("Location")!.match(/\/post\/(\d+)/)![1];

    res = await fetchApp(`/post/${postId}`);
    const guestCookies = getCookies(res) || "";
    csrf = extractCsrf(await res.text());
    res = await fetchApp(
      `/api/post/${postId}/comment`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ body: "Hi" }),
      },
      guestCookies
    );
    expect(res.status).toBe(401);
  });
});

describe("reactions", () => {
  it("toggles reactions", async () => {
    const cookies = await signupAndLogin("henry", "henry@example.com", "password123");
    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, title: "React", body: "Body" }),
      },
      cookies
    );
    const postId = res.headers.get("Location")!.match(/\/post\/(\d+)/)![1];
    res = await fetchApp(`/post/${postId}`, {}, cookies);
    csrf = extractCsrf(await res.text());

    res = await fetchApp(
      `/api/post/${postId}/react`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ kind: "like" }),
      },
      cookies
    );
    expect(res.status).toBe(200);
    let data = await res.json();
    expect(data.reaction).toBe("like");
    expect(data.counts.like).toBe(1);

    res = await fetchApp(
      `/api/post/${postId}/react`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ kind: "like" }),
      },
      cookies
    );
    data = await res.json();
    expect(data.reaction).toBe(null);
    expect(data.counts.like).toBe(0);
  });
});

describe("search", () => {
  it("empty query shows prompt not all posts", async () => {
    const cookies = await signupAndLogin("iris", "iris@example.com", "password123");
    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, title: "FindMe", body: "secret" }),
      },
      cookies
    );

    res = await fetchApp("/search");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Enter a search term");
    expect(html).not.toContain("FindMe");
  });

  it("finds posts and treats % literally", async () => {
    const cookies = await signupAndLogin("jack", "jack@example.com", "password123");
    let res = await fetchApp("/new", {}, cookies);
    let csrf = extractCsrf(await res.text());
    await fetchApp(
      "/new",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, title: "100% done", body: "body" }),
      },
      cookies
    );

    res = await fetchApp("/search?q=100%25");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("100% done");

    res = await fetchApp(`/search?q=${encodeURIComponent("%")}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("100% done");
  });
});

describe("csrf", () => {
  it("POST without token returns 400", async () => {
    const res = await fetchApp("/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: "x", password: "password123" }),
    });
    expect(res.status).toBe(400);
  });

  it("API without token returns 400 not 401", async () => {
    const res = await fetchApp("/api/post/1/comment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: "hi" }),
    });
    expect(res.status).toBe(400);
  });
});

describe("security headers", () => {
  it("sets CSP and X-Frame-Options", async () => {
    const res = await fetchApp("/");
    expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'self'");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });
});

describe("color settings", () => {
  it("guest is redirected from settings", async () => {
    const res = await fetchApp("/settings");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("/login?next=/settings");
  });

  it("logged-in user can save and reset accent color", async () => {
    const cookies = await signupAndLogin("coloruser", "color@example.com", "password123");

    let res = await fetchApp("/settings", {}, cookies);
    expect(res.status).toBe(200);
    let csrf = extractCsrf(await res.text());

    res = await fetchApp(
      "/settings",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, accent_color: "#e91e63" }),
      },
      cookies
    );
    expect(res.status).toBe(302);

    res = await fetchApp("/", {}, cookies);
    const html = await res.text();
    expect(html).toContain('style="--accent: #e91e63');

    res = await fetchApp("/settings", {}, cookies);
    csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/settings",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, reset: "1" }),
      },
      cookies
    );
    expect(res.status).toBe(302);

    res = await fetchApp("/", {}, cookies);
    expect(await res.text()).not.toContain("#e91e63");
  });

  it("rejects invalid color", async () => {
    const cookies = await signupAndLogin("badcolor", "badcolor@example.com", "password123");
    let res = await fetchApp("/settings", {}, cookies);
    const csrf = extractCsrf(await res.text());
    res = await fetchApp(
      "/settings",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf_token: csrf, accent_color: "not-a-color" }),
      },
      cookies
    );
    expect(res.status).toBe(400);
  });
});

describe("database", () => {
  it("tables exist after init", async () => {
    await initDb(env.DB);
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'"
    ).all<{ name: string }>();
    const names = (tables.results ?? []).map((t) => t.name);
    expect(names).toContain("users");
    expect(names).toContain("posts");
    expect(names).toContain("comments");
    expect(names).toContain("reactions");
  });
});
