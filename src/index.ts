import { Hono } from "hono";
import {
  createSessionCookie,
  generateCsrfToken,
  hashPassword,
  parseSession,
  sessionSecure,
  verifyPassword,
} from "./auth";
import { csrfValid, withSecurityHeaders } from "./csrf";
import { initDb } from "./db";
import {
  createComment,
  createPost,
  createUser,
  deletePost,
  getPost,
  getReactionCounts,
  getUserByEmail,
  getUserByLogin,
  getUserByUsername,
  getUserAccentColor,
  getUserReaction,
  listComments,
  listPosts,
  searchPosts,
  toggleReaction,
  updatePost,
  updateUserAccentColor,
} from "./models";
import {
  authForm,
  csrfErrorPage,
  forbiddenPage,
  htmlPage,
  indexPage,
  notFoundPage,
  postForm,
  postPage,
  searchPage,
  settingsPage,
} from "./templates";
import type { Env, SessionData } from "./types";
import { jsonError, safeNext } from "./utils";
import {
  normalizeSearchQuery,
  validateBody,
  validateComment,
  validateEmail,
  validatePassword,
  validateReactionKind,
  validateTitle,
  validateUsername,
  validateAccentColor,
} from "./validation";

type AppEnv = { Bindings: Env; Variables: { session: SessionData | null } };

const app = new Hono<AppEnv>();

const STATIC_FILES = /^\/(style\.css|theme\.js|post\.js)$/;

async function getOrCreateSession(
  c: { req: { raw: Request }; env: Env; header: (name: string, value: string) => void }
): Promise<SessionData> {
  const existing = await parseSession(c.req.raw, c.env);
  if (existing) {
    if (existing.userId) {
      const accentColor = await getUserAccentColor(c.env.DB, existing.userId);
      return { ...existing, accentColor };
    }
    return existing;
  }

  const session: SessionData = { csrfToken: generateCsrfToken() };
  const cookie = await createSessionCookie(session, c.env, sessionSecure(c.req.raw));
  c.header("Set-Cookie", cookie);
  return session;
}

function requireLogin(session: SessionData | null): session is SessionData & { userId: number; username: string } {
  return !!(session?.userId && session?.username);
}

async function saveSession(
  c: { env: Env; header: (name: string, value: string) => void; req: { raw: Request } },
  session: SessionData
): Promise<void> {
  const cookie = await createSessionCookie(session, c.env, sessionSecure(c.req.raw));
  c.header("Set-Cookie", cookie);
}

app.use("*", async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (STATIC_FILES.test(path)) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  await next();
});

app.use("*", async (c, next) => {
  await initDb(c.env.DB);
  const session = await getOrCreateSession(c);
  c.set("session", session);
  await next();
});

app.use("*", async (c, next) => {
  const method = c.req.method;
  if (method === "GET" || method === "HEAD") {
    await next();
    return;
  }

  const session = c.get("session");
  let token = c.req.header("X-CSRF-Token") ?? null;

  if (!token) {
    const contentType = c.req.header("Content-Type") ?? "";
    if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const body = await c.req.parseBody();
      const field = body["csrf_token"];
      token = typeof field === "string" ? field : null;
    }
  }

  if (!csrfValid(session, token)) {
    const path = new URL(c.req.url).pathname;
    if (path.startsWith("/api/")) {
      return jsonError("Invalid or missing CSRF token.", 400);
    }
    const csrfToken = session?.csrfToken ?? generateCsrfToken();
    return csrfErrorPage(session, csrfToken);
  }
  await next();
});

app.get("/", async (c) => {
  const posts = await listPosts(c.env.DB);
  const session = c.get("session")!;
  return c.html(indexPage(posts, session.userId ? session : null, session.csrfToken));
});

app.get("/signup", async (c) => {
  const session = c.get("session")!;
  return c.html(authForm("signup", session.userId ? session : null, session.csrfToken));
});

app.post("/signup", async (c) => {
  const session = c.get("session")!;
  const form = await c.req.parseBody();
  const username = String(form.username ?? "").trim();
  const email = String(form.email ?? "").trim();
  const password = String(form.password ?? "");

  const errors: string[] = [];
  const uErr = validateUsername(username);
  if (uErr) errors.push(uErr);
  const eErr = validateEmail(email);
  if (eErr) errors.push(eErr);
  const pErr = validatePassword(password);
  if (pErr) errors.push(pErr);

  if (errors.length === 0) {
    const existingUser = await getUserByUsername(c.env.DB, username);
    if (existingUser) errors.push("That username is already taken.");
    const existingEmail = await getUserByEmail(c.env.DB, email);
    if (existingEmail) errors.push("That email is already registered.");
  }

  if (errors.length > 0) {
    return c.html(authForm("signup", null, session.csrfToken, errors), 400);
  }

  try {
    const passwordHash = await hashPassword(password);
    await createUser(c.env.DB, username, email, passwordHash);
  } catch {
    return c.html(
      authForm("signup", null, session.csrfToken, ["That username is already taken."]),
      400
    );
  }

  return c.redirect("/login", 302);
});

app.get("/login", async (c) => {
  const session = c.get("session")!;
  const next = c.req.query("next") ?? "/";
  return c.html(authForm("login", session.userId ? session : null, session.csrfToken, [], next));
});

app.post("/login", async (c) => {
  const session = c.get("session")!;
  const form = await c.req.parseBody();
  const login = String(form.username ?? "").trim();
  const password = String(form.password ?? "");
  const next = safeNext(String(form.next ?? "/"));

  const user = await getUserByLogin(c.env.DB, login);
  const valid = user && (await verifyPassword(password, user.password_hash));

  if (!valid) {
    return c.html(
      authForm("login", null, session.csrfToken, ["Invalid username or password."], next),
      400
    );
  }

  const newSession: SessionData = {
    userId: user!.id,
    username: user!.username,
    csrfToken: session.csrfToken,
    accentColor: user!.accent_color ?? null,
  };
  await saveSession(c, newSession);
  return c.redirect(next, 302);
});

app.post("/logout", async (c) => {
  const guestSession: SessionData = { csrfToken: generateCsrfToken() };
  const cookie = await createSessionCookie(guestSession, c.env, sessionSecure(c.req.raw));
  c.header("Set-Cookie", cookie);
  return c.redirect("/", 302);
});

app.get("/settings", async (c) => {
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect("/login?next=/settings", 302);
  }
  return c.html(settingsPage(session, session.csrfToken));
});

app.post("/settings", async (c) => {
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect("/login?next=/settings", 302);
  }

  const form = await c.req.parseBody();
  const reset = form.reset === "1";

  if (reset) {
    await updateUserAccentColor(c.env.DB, session.userId, null);
    const updated: SessionData = { ...session, accentColor: null };
    await saveSession(c, updated);
    return c.redirect("/settings", 302);
  }

  const accentColor = String(form.accent_color ?? "");
  const err = validateAccentColor(accentColor);
  if (err) {
    return c.html(settingsPage(session, session.csrfToken, [err]), 400);
  }

  await updateUserAccentColor(c.env.DB, session.userId, accentColor);
  const updated: SessionData = { ...session, accentColor };
  await saveSession(c, updated);
  return c.redirect("/settings", 302);
});

app.get("/new", async (c) => {
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect("/login?next=/new", 302);
  }
  return c.html(postForm("new", session, session.csrfToken));
});

app.post("/new", async (c) => {
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect("/login?next=/new", 302);
  }

  const form = await c.req.parseBody();
  const title = String(form.title ?? "");
  const body = String(form.body ?? "");

  const errors: string[] = [];
  const tErr = validateTitle(title);
  if (tErr) errors.push(tErr);
  const bErr = validateBody(body);
  if (bErr) errors.push(bErr);

  if (errors.length > 0) {
    return c.html(postForm("new", session, session.csrfToken, undefined, errors), 400);
  }

  const id = await createPost(c.env.DB, session.userId, title.trim(), body.trim());
  return c.redirect(`/post/${id}`, 302);
});

app.get("/post/:id", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;
  const post = await getPost(c.env.DB, id);
  if (!post) return notFoundPage(session.userId ? session : null, session.csrfToken);

  const comments = await listComments(c.env.DB, id);
  const counts = await getReactionCounts(c.env.DB, id);
  const userReaction = session.userId
    ? await getUserReaction(c.env.DB, id, session.userId)
    : null;

  return c.html(
    postPage(post, comments, counts, userReaction, session.userId ? session : null, session.csrfToken)
  );
});

app.get("/edit/:id", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect(`/login?next=/edit/${id}`, 302);
  }

  const post = await getPost(c.env.DB, id);
  if (!post) return notFoundPage(session, session.csrfToken);
  if (post.author_id !== session.userId) return forbiddenPage(session, session.csrfToken);

  return c.html(postForm("edit", session, session.csrfToken, post));
});

app.post("/edit/:id", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect(`/login?next=/edit/${id}`, 302);
  }

  const post = await getPost(c.env.DB, id);
  if (!post) return notFoundPage(session, session.csrfToken);
  if (post.author_id !== session.userId) return forbiddenPage(session, session.csrfToken);

  const form = await c.req.parseBody();
  const title = String(form.title ?? "");
  const body = String(form.body ?? "");

  const errors: string[] = [];
  const tErr = validateTitle(title);
  if (tErr) errors.push(tErr);
  const bErr = validateBody(body);
  if (bErr) errors.push(bErr);

  if (errors.length > 0) {
    return c.html(postForm("edit", session, session.csrfToken, post, errors), 400);
  }

  await updatePost(c.env.DB, id, title.trim(), body.trim());
  return c.redirect(`/post/${id}`, 302);
});

app.post("/delete/:id", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;
  if (!requireLogin(session)) {
    return c.redirect(`/login?next=/post/${id}`, 302);
  }

  const post = await getPost(c.env.DB, id);
  if (!post) return notFoundPage(session, session.csrfToken);
  if (post.author_id !== session.userId) return forbiddenPage(session, session.csrfToken);

  await deletePost(c.env.DB, id);
  return c.redirect("/", 302);
});

app.get("/search", async (c) => {
  const session = c.get("session")!;
  const query = normalizeSearchQuery(c.req.query("q"));
  const posts = query ? await searchPosts(c.env.DB, query) : [];
  return c.html(searchPage(query, posts, session.userId ? session : null, session.csrfToken));
});

app.post("/api/post/:id/comment", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;

  if (!requireLogin(session)) {
    return jsonError("Please log in first.", 401);
  }

  const post = await getPost(c.env.DB, id);
  if (!post) return jsonError("Post not found.", 404);

  let body: unknown;
  try {
    const json = await c.req.json();
    body = json.body;
  } catch {
    return jsonError("Comment must be text.", 400);
  }

  const err = validateComment(body);
  if (err) return jsonError(err, 400);

  const comment = await createComment(c.env.DB, id, session.userId, (body as string).trim());
  return Response.json(
    {
      ok: true,
      comment: {
        id: comment.id,
        post_id: comment.post_id,
        body: comment.body,
        created_at: comment.created_at,
        author: comment.author,
      },
    },
    { status: 201 }
  );
});

app.post("/api/post/:id/react", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const session = c.get("session")!;

  if (!requireLogin(session)) {
    return jsonError("Please log in first.", 401);
  }

  const post = await getPost(c.env.DB, id);
  if (!post) return jsonError("Post not found.", 404);

  let kind: unknown;
  try {
    const json = await c.req.json();
    kind = json.kind;
  } catch {
    return jsonError("Reaction must be 'like' or 'dislike'.", 400);
  }

  const err = validateReactionKind(kind);
  if (err) return jsonError(err, 400);

  const reaction = await toggleReaction(c.env.DB, id, session.userId, kind as "like" | "dislike");
  const counts = await getReactionCounts(c.env.DB, id);

  return Response.json({ ok: true, reaction, counts });
});

app.all("*", async (c) => {
  const session = c.get("session")!;
  return notFoundPage(session.userId ? session : null, session.csrfToken);
});

export default {
  fetch: async (request: Request, env: Env, ctx: ExecutionContext) => {
    const response = await app.fetch(request, env, ctx);
    return withSecurityHeaders(response);
  },
};
