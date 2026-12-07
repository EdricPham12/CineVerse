import "../src/config.js";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { isolatedDatabase } from "../src/database/isolated.js";
import { initialize } from "../src/database/seed.js";
import { normalize, save } from "../src/database/store.js";
import crypto from "node:crypto";
import assert from "node:assert/strict";

// Kiểm thử SMTP/PostgreSQL thật; không bật EMAIL_TEST_MODE, không ghi/in OTP hay token.
assert.notEqual(
  process.env.EMAIL_TEST_MODE,
  "1",
  "Tắt EMAIL_TEST_MODE trước khi kiểm thử thật",
);
const isolated = await isolatedDatabase(),
  pool = isolated.pool;
const seedClient = await pool.connect();
try {
  await seedClient.query("BEGIN");
  await save(seedClient, normalize(initialize(null)));
  await seedClient.query("COMMIT");
} finally {
  seedClient.release();
}
const address = (
  process.env.OTP_TEST_RECIPIENT || process.env.GMAIL_USER
).trim();
const [local, domain] = address.split("@"),
  suffix = Date.now(),
  email = `${local}+cineverse-otp-${suffix}@${domain}`;
const password = crypto.randomBytes(24).toString("base64url") + "1a!";
const base = "http://127.0.0.1:3001/api";
const child = spawn(process.execPath, ["backend/src/server.js"], {
  env: {
    ...process.env,
    PORT: "3001",
    DATABASE_URL: isolated.url,
    EMAIL_TEST_MODE: "",
    PUBLIC_BASE_URL: "http://127.0.0.1:3001",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.resume();
child.stderr.on("data", (chunk) => {
  if (chunk.toString().startsWith("Gmail OTP thất bại"))
    process.stdout.write(chunk);
});
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const input = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false,
});
let userId, token;
const request = async (path, method = "GET", body) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};
const receive = async (purpose) => {
  console.log(`WAIT_${purpose.toUpperCase()}_OTP recipient=${email}`);
  const code = (await input.question("")).trim();
  assert.match(code, /^\d{6}$/, "Cần mã thật trong email Gmail vừa nhận");
  return code;
};
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + "/movies")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "Không khởi động được server kiểm thử cổng 3001");
  const registered = await request("/auth/register", "POST", {
    name: "Kiểm thử OTP thực tế",
    email,
    phone: "0901234567",
    password,
    confirmPassword: password,
  });
  if (registered.data.user?.id) {
    userId = registered.data.user.id;
    token = registered.data.token;
  }
  assert.equal(registered.status, 201);
  assert.equal(registered.data.emailSent, true, registered.data.message);
  console.log("Đăng ký: Gmail SMTP đã chấp nhận thư; tài khoản chưa xác minh.");
  const otp = (
    await pool.query(
      "SELECT body,expires_at FROM otps WHERE user_id=$1 AND purpose=$2",
      [userId, "verify"],
    )
  ).rows[0];
  assert.ok(otp);
  assert.equal(otp.body.attempts, 0);
  assert.equal(otp.body.expiresAt - otp.body.lastSentAt, 300000);
  assert.ok(!("code" in otp.body));
  assert.equal((await request("/auth/send-otp", "POST", {})).status, 429);
  const status = await request("/auth/otp-status");
  assert.equal(status.data.active, true);
  assert.ok(status.data.expiresAt > Date.now());
  const wrong = await request("/auth/verify-otp", "POST", { code: "sai" });
  assert.equal(wrong.status, 400);
  assert.equal(
    (
      await pool.query(
        "SELECT body FROM otps WHERE user_id=$1 AND purpose=$2",
        [userId, "verify"],
      )
    ).rows[0].body.attempts,
    1,
  );
  console.log(
    "PostgreSQL: chỉ lưu HMAC, TTL 5 phút, số lần nhập sai tăng bền vững, giới hạn gửi lại đúng.",
  );
  const firstCode = await receive("verify");
  const remaining = Math.max(0, 60000 - (Date.now() - otp.body.lastSentAt));
  if (remaining) {
    console.log("Đợi hết giới hạn 60 giây để kiểm thử gửi lại thực tế.");
    await new Promise((r) => setTimeout(r, remaining + 100));
  }
  const resent = await request("/auth/send-otp", "POST", {});
  assert.equal(resent.status, 200);
  assert.equal(resent.data.emailSent, true);
  const secondCode = await receive("resend");
  if (firstCode !== secondCode)
    assert.equal(
      (await request("/auth/verify-otp", "POST", { code: firstCode })).status,
      400,
    );
  assert.equal(
    (await request("/auth/verify-otp", "POST", { code: secondCode })).status,
    200,
  );
  assert.equal(
    (await pool.query("SELECT body FROM users WHERE id=$1", [userId])).rows[0]
      .body.verified,
    true,
  );
  assert.equal(
    (
      await pool.query("SELECT id FROM otps WHERE user_id=$1 AND purpose=$2", [
        userId,
        "verify",
      ])
    ).rowCount,
    0,
  );
  console.log("Xác minh email bằng mã thật: thành công.");
  const shows = (
    await pool.query(
      "SELECT id FROM showtimes WHERE start_at>now() ORDER BY start_at LIMIT 20",
    )
  ).rows;
  for (const show of shows) {
    const map = await request(
      `/showtimes/${encodeURIComponent(show.id)}/seats`,
    );
    const seat = map.data.seats?.find((s) => s.status === "AVAILABLE");
    if (!seat) continue;
    const hold = await request("/bookings/holds", "POST", {
      showtimeId: show.id,
      seatIds: [seat.id],
    });
    if (hold.status === 201) {
      await request(`/bookings/${hold.data.id}/cancel`, "POST", {});
      console.log("Sau xác minh: giữ ghế và hủy giữ thành công.");
      break;
    }
  }
  // Reset dùng mục đích riêng, không đổi dữ liệu của bất kỳ người dùng sẵn có nào.
  const reset = await request("/auth/forgot-password", "POST", { email });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.emailSent, true);
  const resetCode = await receive("reset");
  assert.equal(
    (
      await request("/auth/reset-password", "POST", {
        email,
        code: resetCode,
        password: password + "New",
        confirmPassword: password + "New",
      })
    ).status,
    200,
  );
  assert.equal((await request("/me")).status, 401);
  console.log(
    "Quên mật khẩu: Gmail thật, OTP PostgreSQL, đổi mật khẩu và thu hồi phiên thành công.",
  );
  console.log("LIVE OTP PASS");
} catch (e) {
  console.error("LIVE OTP FAIL:", e.message);
  process.exitCode = 1;
} finally {
  input.close();
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  child.kill();
  await new Promise((r) => child.once("exit", r));
  await isolated.close();
  console.log(
    "Đã xóa database kiểm thử riêng; không ghi hoặc xóa dữ liệu ở database đang vận hành.",
  );
}
