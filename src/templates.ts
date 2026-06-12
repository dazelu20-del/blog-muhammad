import type { Comment, Post, ReactionCounts, SessionData } from "./types";
import { accentStyle, escapeHtml, wordPreview } from "./utils";

interface LayoutOptions {
  title: string;
  session: SessionData | null;
  csrfToken: string;
  body: string;
  messages?: string[];
}

export function layout(opts: LayoutOptions): string {
  const userNav = opts.session?.userId
    ? `<span class="nav-user">${escapeHtml(opts.session.username!)}</span>
       <a href="/new">New Post</a>
       <a href="/settings">Color</a>
       <form method="post" action="/logout" class="inline-form">
         <input type="hidden" name="csrf_token" value="${escapeHtml(opts.csrfToken)}">
         <button type="submit" class="btn-link">Log out</button>
       </form>`
    : `<a href="/login">Log in</a>
       <a href="/signup">Sign up</a>`;

  const messages = (opts.messages ?? [])
    .map((m) => `<p class="error">${escapeHtml(m)}</p>`)
    .join("");

  const htmlAttrs = accentStyle(opts.session?.accentColor);

  return `<!DOCTYPE html>
<html lang="en"${htmlAttrs}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(opts.title)} — Blog</title>
  <meta name="csrf-token" content="${escapeHtml(opts.csrfToken)}">
  <link rel="stylesheet" href="/style.css">
  <script src="/theme.js" defer></script>
</head>
<body>
  <header class="site-header">
    <nav class="nav">
      <a href="/" class="logo">Blog</a>
      <form action="/search" method="get" class="search-form">
        <input type="search" name="q" placeholder="Search posts…" aria-label="Search posts">
        <button type="submit">Search</button>
      </form>
      <div class="nav-links">${userNav}</div>
    </nav>
  </header>
  <main class="container">
    ${messages}
    ${opts.body}
  </main>
  <button id="theme-toggle" type="button" aria-label="Toggle theme">Theme</button>
</body>
</html>`;
}

export function postCard(post: Post): string {
  const preview = wordPreview(post.body);
  const author = escapeHtml(post.author ?? "Unknown");
  const date = escapeHtml(post.created_at);
  return `<article class="post-card">
    <h2><a href="/post/${post.id}">${escapeHtml(post.title)}</a></h2>
    <p class="post-meta">By ${author} · ${date}</p>
    <p class="post-preview">${escapeHtml(preview)}</p>
  </article>`;
}

export function indexPage(posts: Post[], session: SessionData | null, csrfToken: string): string {
  const body =
    posts.length === 0
      ? `<div class="empty-state"><h1>Welcome</h1><p>No posts yet. Be the first to write one!</p></div>`
      : `<h1>Latest Posts</h1><div class="post-list">${posts.map(postCard).join("")}</div>`;

  return layout({ title: "Home", session, csrfToken, body });
}

export function postPage(
  post: Post,
  comments: Comment[],
  counts: ReactionCounts,
  userReaction: string | null,
  session: SessionData | null,
  csrfToken: string
): string {
  const edited =
    post.updated_at && post.updated_at !== post.created_at
      ? `<span class="edited">(edited)</span>`
      : "";

  const authorActions =
    session && session.userId === post.author_id
      ? `<div class="post-actions">
           <a href="/edit/${post.id}" class="btn btn-secondary">Edit</a>
           <form method="post" action="/delete/${post.id}" class="inline-form">
             <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
             <button type="submit" class="btn btn-danger">Delete</button>
           </form>
         </div>`
      : "";

  const commentList =
    comments.length === 0
      ? `<p class="muted">No comments yet.</p>`
      : `<ul class="comment-list">${comments
          .map(
            (c) => `<li class="comment">
              <p class="comment-body">${escapeHtml(c.body)}</p>
              <p class="comment-meta">${escapeHtml(c.author ?? "Unknown")} · ${escapeHtml(c.created_at)}</p>
            </li>`
          )
          .join("")}</ul>`;

  const commentForm = session
    ? `<form id="comment-form" class="comment-form">
         <label for="comment-body">Add a comment</label>
         <textarea id="comment-body" name="body" rows="3" maxlength="2000" required></textarea>
         <button type="submit" class="btn btn-primary">Post comment</button>
       </form>`
    : `<p class="muted"><a href="/login?next=/post/${post.id}">Log in</a> to comment.</p>`;

  const likeActive = userReaction === "like" ? " active" : "";
  const dislikeActive = userReaction === "dislike" ? " active" : "";

  const body = `<article class="post-detail">
    <h1>${escapeHtml(post.title)} ${edited}</h1>
    <p class="post-meta">By ${escapeHtml(post.author ?? "Unknown")} · ${escapeHtml(post.created_at)}</p>
    ${authorActions}
    <div class="post-body">${escapeHtml(post.body).replace(/\n/g, "<br>")}</div>
    <div class="reactions" id="reactions" data-post-id="${post.id}">
      <button type="button" class="reaction-btn${likeActive}" data-kind="like">👍 <span id="like-count">${counts.like}</span></button>
      <button type="button" class="reaction-btn${dislikeActive}" data-kind="dislike">👎 <span id="dislike-count">${counts.dislike}</span></button>
    </div>
    <section class="comments-section">
      <h2>Comments</h2>
      ${commentList}
      ${commentForm}
    </section>
  </article>
  <script src="/post.js" defer></script>`;

  return layout({ title: post.title, session, csrfToken, body });
}

export function authForm(
  kind: "login" | "signup",
  session: SessionData | null,
  csrfToken: string,
  messages: string[] = [],
  next = "/"
): string {
  const title = kind === "login" ? "Log in" : "Sign up";
  const fields =
    kind === "signup"
      ? `<label for="username">Username</label>
         <input id="username" name="username" type="text" required maxlength="30" autocomplete="username">
         <label for="email">Email</label>
         <input id="email" name="email" type="email" required autocomplete="email">
         <label for="password">Password</label>
         <input id="password" name="password" type="password" required minlength="8" autocomplete="new-password">`
      : `<label for="username">Username or email</label>
         <input id="username" name="username" type="text" required autocomplete="username">
         <label for="password">Password</label>
         <input id="password" name="password" type="password" required autocomplete="current-password">
         <p class="muted">Use the username you signed up with, or your email address.</p>`;

  const body = `<div class="form-card">
    <h1>${title}</h1>
    <form method="post" action="/${kind}${kind === "login" ? `?next=${encodeURIComponent(next)}` : ""}">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
      ${kind === "login" ? `<input type="hidden" name="next" value="${escapeHtml(next)}">` : ""}
      ${fields}
      <button type="submit" class="btn btn-primary">${title}</button>
    </form>
    <p class="muted">${kind === "login" ? "No account?" : "Already registered?"} <a href="/${kind === "login" ? "signup" : "login"}">${kind === "login" ? "Sign up" : "Log in"}</a></p>
  </div>`;

  return layout({ title, session, csrfToken, body, messages });
}

export function postForm(
  kind: "new" | "edit",
  session: SessionData,
  csrfToken: string,
  post?: Post,
  messages: string[] = []
): string {
  const title = kind === "new" ? "New Post" : "Edit Post";
  const action = kind === "new" ? "/new" : `/edit/${post!.id}`;
  const postTitle = post?.title ?? "";
  const postBody = post?.body ?? "";

  const body = `<div class="form-card">
    <h1>${title}</h1>
    <form method="post" action="${action}">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
      <label for="title">Title</label>
      <input id="title" name="title" type="text" required maxlength="200" value="${escapeHtml(postTitle)}">
      <label for="body">Body</label>
      <textarea id="body" name="body" rows="12" required maxlength="20000">${escapeHtml(postBody)}</textarea>
      <button type="submit" class="btn btn-primary">${kind === "new" ? "Publish" : "Save"}</button>
    </form>
  </div>`;

  return layout({ title, session, csrfToken, body, messages });
}

export function searchPage(
  query: string,
  posts: Post[],
  session: SessionData | null,
  csrfToken: string
): string {
  let content: string;
  if (!query) {
    content = `<div class="empty-state"><h1>Search</h1><p>Enter a search term to find posts.</p></div>`;
  } else if (posts.length === 0) {
    content = `<h1>Search results for "${escapeHtml(query)}"</h1><p class="muted">No posts matched your search.</p>`;
  } else {
    content = `<h1>Search results for "${escapeHtml(query)}"</h1><div class="post-list">${posts.map(postCard).join("")}</div>`;
  }

  return layout({ title: "Search", session, csrfToken, body: content });
}

export function settingsPage(
  session: SessionData,
  csrfToken: string,
  messages: string[] = []
): string {
  const current = session.accentColor ?? "#3b6cf4";
  const body = `<div class="form-card">
    <h1>Your color</h1>
    <p class="muted">Pick an accent color for links, buttons, and highlights while you're signed in.</p>
    <form method="post" action="/settings" class="color-form">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
      <label for="accent_color">Accent color</label>
      <div class="color-picker-row">
        <input type="color" id="accent_color" name="accent_color" value="${escapeHtml(current)}">
        <span class="color-preview" id="color-preview">${escapeHtml(current)}</span>
      </div>
      <button type="submit" class="btn btn-primary">Save color</button>
    </form>
    <form method="post" action="/settings" class="reset-color-form">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
      <input type="hidden" name="reset" value="1">
      <button type="submit" class="btn btn-secondary">Reset to default</button>
    </form>
  </div>`;

  return layout({ title: "Your color", session, csrfToken, body, messages });
}

export function htmlPage(body: string, status = 400): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export function notFoundPage(session: SessionData | null, csrfToken: string): Response {
  const body = layout({
    title: "Not Found",
    session,
    csrfToken,
    body: `<div class="empty-state"><h1>404</h1><p>That page does not exist.</p><a href="/">Go home</a></div>`,
  });
  return htmlPage(body, 404);
}

export function forbiddenPage(session: SessionData | null, csrfToken: string): Response {
  const body = layout({
    title: "Forbidden",
    session,
    csrfToken,
    body: `<div class="empty-state"><h1>403</h1><p>You do not have permission to do that.</p></div>`,
  });
  return htmlPage(body, 403);
}

export function csrfErrorPage(session: SessionData | null, csrfToken: string): Response {
  const body = layout({
    title: "Bad Request",
    session,
    csrfToken,
    body: `<div class="empty-state"><h1>400</h1><p>Invalid or missing CSRF token.</p></div>`,
  });
  return htmlPage(body, 400);
}
