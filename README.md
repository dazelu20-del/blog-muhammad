# Blog

A personal blog built on **Cloudflare Workers + D1**. Signed-in users can write posts, pick a custom accent color, and manage their content. Visitors can read posts, search, comment, and react (like / dislike).

Design spec: [`task-11.md`](task-11.md)  
Deploy runbook: [`SKILL.md`](SKILL.md)

## Features

- **Accounts** — sign up, log in (username or email), log out
- **Posts** — create, edit, delete (author only)
- **Comments & reactions** — JSON API with live updates on the post page
- **Search** — case-insensitive substring match on title and body
- **Themes** — light / dark toggle (saved in `localStorage`)
- **Custom color** — signed-in users can set a personal accent color at `/settings`
- **Security** — PBKDF2 password hashing, CSRF on every POST, security headers

## Tech stack

| Layer | Choice |
|-------|--------|
| Runtime | Cloudflare Workers (Hono) |
| Database | D1 (SQLite) |
| Frontend | HTML, CSS, vanilla JS |
| Tests | Vitest + `@cloudflare/vitest-pool-workers` |

## Prerequisites

- [Node.js](https://nodejs.org/) 18+ (includes `npm`)

## Local development

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:8787** in your browser.

Local data is persisted in `.wrangler/state` so accounts and posts survive dev-server restarts.

### Windows (if Node is not on PATH)

If Node was installed to the project’s `.tools/node` folder:

```powershell
$env:PATH = "c:\Users\Oit-student\blog\.tools\node;" + $env:PATH
cd c:\Users\Oit-student\blog
npm run dev
```

### First-time usage

1. Go to **Sign up** and create an account.
2. Log in with your **username** or **email** and password.
3. Click **New Post** to publish, or **Color** to customize your accent color.

## Tests

```bash
npm test
```

21 automated tests cover auth, posts, comments, reactions, search, CSRF, security headers, and color settings.

## Deploy to Cloudflare

One-time login:

```bash
npx wrangler login
```

Then either run the deploy script (Windows):

```powershell
.\deploy.ps1
```

Or follow these steps manually:

```bash
npm install
npx wrangler d1 create blog-db          # paste database_id into wrangler.jsonc
npx wrangler d1 execute blog-db --remote --file=schema.sql -y
npx wrangler deploy
openssl rand -hex 32 | npx wrangler secret put SECRET_KEY
```

Your live URL will be `https://blog-oit-student.<your-subdomain>.workers.dev`.

See [`SKILL.md`](SKILL.md) for troubleshooting, verification, and day-to-day redeploys.

## Project layout

```
blog/
  src/
    index.ts        # routes and middleware
    auth.ts         # sessions, password hashing
    models.ts       # database queries
    templates.ts    # HTML pages
    ...
  public/
    style.css       # light/dark styling
    theme.js        # theme toggle + color picker preview
    post.js         # comments and reactions
  tests/
    blog.test.ts    # contract tests
  schema.sql        # D1 table definitions
  wrangler.jsonc    # Workers + D1 config
  task-11.md        # full design spec
  SKILL.md          # Cloudflare deploy guide
```

## Environment

| Variable | Purpose |
|----------|---------|
| `SECRET_KEY` | Signs session cookies (required in production; defaults to `"dev"` locally) |

Set in production with:

```bash
npx wrangler secret put SECRET_KEY
```

## Future work

- Rate limiting
- Email verification
- Password reset
