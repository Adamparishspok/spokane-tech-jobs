/**
 * The subscriber list, reached only from server code. See the `subscribers`
 * table in db/schema.sql for why the browser cannot read it.
 */
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { need } from "./mail.js";

export const db = () => neon(need("DATABASE_URL"));

/** 32 random bytes, base64url: the only secret in a confirm or unsubscribe link. */
export const newToken = () => randomBytes(32).toString("base64url");

/**
 * Deliberately loose. The confirmation email is the real check; this only
 * turns away what cannot be an address at all, and anything absurdly long.
 */
export const looksLikeEmail = (s: string) =>
  s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
