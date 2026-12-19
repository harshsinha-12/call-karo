import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export function matchesSecret(value: string | null, secret: string) {
  if (!value) return false;
  const digest = (input: string) => createHash("sha256").update(input).digest();
  return timingSafeEqual(digest(value), digest(secret));
}
