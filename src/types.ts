export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SECRET_KEY?: string;
}

export interface SessionData {
  userId?: number;
  username?: string;
  csrfToken: string;
  accentColor?: string | null;
}

export interface User {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  created_at: string;
  accent_color?: string | null;
}

export interface Post {
  id: number;
  author_id: number;
  title: string;
  body: string;
  created_at: string;
  updated_at: string | null;
  author?: string;
}

export interface Comment {
  id: number;
  post_id: number;
  user_id: number;
  body: string;
  created_at: string;
  author?: string;
}

export interface ReactionCounts {
  like: number;
  dislike: number;
}
