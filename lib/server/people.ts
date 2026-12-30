import "server-only";
import { randomInt } from "node:crypto";
/** A one-time password: 16 characters, none that look alike. Shown once to whoever sets the person up. */
export function newPassword(): string {
  const a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 16 }, () => a[randomInt(a.length)]).join("");
}
export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
