import type { Comment, Env, Post, ReactionCounts, User } from "./types";

export async function listPosts(db: D1Database): Promise<Post[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*, u.username AS author
       FROM posts p JOIN users u ON p.author_id = u.id
       ORDER BY p.created_at DESC, p.id DESC`
    )
    .all<Post>();
  return results ?? [];
}

export async function getPost(db: D1Database, id: number): Promise<Post | null> {
  return db
    .prepare(
      `SELECT p.*, u.username AS author
       FROM posts p JOIN users u ON p.author_id = u.id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<Post>();
}

export async function createPost(
  db: D1Database,
  authorId: number,
  title: string,
  body: string
): Promise<number> {
  const result = await db
    .prepare("INSERT INTO posts (author_id, title, body) VALUES (?, ?, ?)")
    .bind(authorId, title, body)
    .run();
  return Number(result.meta.last_row_id);
}

export async function updatePost(
  db: D1Database,
  id: number,
  title: string,
  body: string
): Promise<void> {
  await db
    .prepare(
      "UPDATE posts SET title = ?, body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    )
    .bind(title, body, id)
    .run();
}

export async function deletePost(db: D1Database, id: number): Promise<void> {
  await db.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
}

export async function searchPosts(db: D1Database, query: string): Promise<Post[]> {
  const lower = query.toLowerCase();
  const { results } = await db
    .prepare(
      `SELECT p.*, u.username AS author
       FROM posts p JOIN users u ON p.author_id = u.id
       WHERE INSTR(LOWER(p.title), ?) > 0 OR INSTR(LOWER(p.body), ?) > 0
       ORDER BY p.created_at DESC, p.id DESC`
    )
    .bind(lower, lower)
    .all<Post>();
  return results ?? [];
}

export async function getUserByUsername(
  db: D1Database,
  username: string
): Promise<User | null> {
  return db
    .prepare("SELECT * FROM users WHERE username = ?")
    .bind(username.trim())
    .first<User>();
}

export async function getUserByLogin(
  db: D1Database,
  login: string
): Promise<User | null> {
  const trimmed = login.trim();
  if (!trimmed) return null;

  const byUsername = await getUserByUsername(db, trimmed);
  if (byUsername) return byUsername;

  if (trimmed.includes("@")) {
    return getUserByEmail(db, trimmed);
  }

  return null;
}

export async function getUserByEmail(db: D1Database, email: string): Promise<User | null> {
  return db
    .prepare("SELECT * FROM users WHERE email = ?")
    .bind(email.toLowerCase())
    .first<User>();
}

export async function createUser(
  db: D1Database,
  username: string,
  email: string,
  passwordHash: string
): Promise<number> {
  const result = await db
    .prepare("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)")
    .bind(username, email.toLowerCase(), passwordHash)
    .run();
  return Number(result.meta.last_row_id);
}

export async function updateUserAccentColor(
  db: D1Database,
  userId: number,
  color: string | null
): Promise<void> {
  await db
    .prepare("UPDATE users SET accent_color = ? WHERE id = ?")
    .bind(color, userId)
    .run();
}

export async function getUserAccentColor(
  db: D1Database,
  userId: number
): Promise<string | null> {
  const row = await db
    .prepare("SELECT accent_color FROM users WHERE id = ?")
    .bind(userId)
    .first<{ accent_color: string | null }>();
  return row?.accent_color ?? null;
}

export async function listComments(db: D1Database, postId: number): Promise<Comment[]> {
  const { results } = await db
    .prepare(
      `SELECT c.*, u.username AS author
       FROM comments c JOIN users u ON c.user_id = u.id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC, c.id ASC`
    )
    .bind(postId)
    .all<Comment>();
  return results ?? [];
}

export async function createComment(
  db: D1Database,
  postId: number,
  userId: number,
  body: string
): Promise<Comment> {
  const result = await db
    .prepare("INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)")
    .bind(postId, userId, body)
    .run();
  const id = Number(result.meta.last_row_id);
  const comment = await db
    .prepare(
      `SELECT c.*, u.username AS author
       FROM comments c JOIN users u ON c.user_id = u.id
       WHERE c.id = ?`
    )
    .bind(id)
    .first<Comment>();
  return comment!;
}

export async function getReactionCounts(
  db: D1Database,
  postId: number
): Promise<ReactionCounts> {
  const likes = await db
    .prepare("SELECT COUNT(*) AS c FROM reactions WHERE post_id = ? AND kind = 'like'")
    .bind(postId)
    .first<{ c: number }>();
  const dislikes = await db
    .prepare("SELECT COUNT(*) AS c FROM reactions WHERE post_id = ? AND kind = 'dislike'")
    .bind(postId)
    .first<{ c: number }>();
  return { like: likes?.c ?? 0, dislike: dislikes?.c ?? 0 };
}

export async function getUserReaction(
  db: D1Database,
  postId: number,
  userId: number
): Promise<string | null> {
  const row = await db
    .prepare("SELECT kind FROM reactions WHERE post_id = ? AND user_id = ?")
    .bind(postId, userId)
    .first<{ kind: string }>();
  return row?.kind ?? null;
}

export async function toggleReaction(
  db: D1Database,
  postId: number,
  userId: number,
  kind: "like" | "dislike"
): Promise<string | null> {
  const existing = await getUserReaction(db, postId, userId);
  if (existing === kind) {
    await db
      .prepare("DELETE FROM reactions WHERE post_id = ? AND user_id = ?")
      .bind(postId, userId)
      .run();
    return null;
  }
  if (existing) {
    await db
      .prepare("UPDATE reactions SET kind = ? WHERE post_id = ? AND user_id = ?")
      .bind(kind, postId, userId)
      .run();
    return kind;
  }
  await db
    .prepare("INSERT INTO reactions (post_id, user_id, kind) VALUES (?, ?, ?)")
    .bind(postId, userId, kind)
    .run();
  return kind;
}

export async function ensureGuestSession(
  env: Env
): Promise<{ csrfToken: string }> {
  return { csrfToken: "guest" };
}
