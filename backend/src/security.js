import crypto from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(crypto.scrypt);
export const error = (status, message) =>
  Object.assign(new Error(message), { status });
export function passwordPolicy(value) {
  if (
    typeof value !== "string" ||
    value.length < 10 ||
    value.length > 128 ||
    !/[a-zA-Z]/.test(value) ||
    !/[^a-zA-Z]/.test(value)
  )
    throw error(400, "Mật khẩu cần 10–128 ký tự, gồm chữ và số hoặc ký hiệu");
}
export async function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return { salt, hash: (await scrypt(password, salt, 64)).toString("hex") };
}
export async function passwordMatches(password, user) {
  if (typeof password !== "string" || password.length > 128) return false;
  const salt = user?.salt || "dummy-timing-salt";
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(user?.hash || "00".repeat(64), "hex");
  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(actual, expected) &&
    !!user
  );
}
const buckets = new Map();
export function secureRequest(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=()",
  );
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' https: data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  );
  if (!req.url.startsWith("/api/")) return;
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== `http://${req.headers.host}` &&
    req.headers.origin !== process.env.PUBLIC_BASE_URL?.replace(/\/$/, "")
  )
    throw error(403, "Nguồn yêu cầu không hợp lệ");
  const auth = req.url.startsWith("/api/auth/");
  const key = `${req.socket.remoteAddress}:${auth ? "auth" : "api"}`;
  const now = Date.now();
  for (const [key, value] of buckets)
    if (value.until <= now) buckets.delete(key);
  const bucket = buckets.get(key) || { count: 0, until: now + 60000 };
  buckets.set(key, bucket);
  if (++bucket.count > (auth ? 30 : 300)) {
    res.setHeader(
      "Retry-After",
      String(Math.ceil((bucket.until - now) / 1000)),
    );
    throw error(429, "Quá nhiều yêu cầu. Vui lòng thử lại sau một phút");
  }
}
