import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { isolatedDatabase } from "../src/database/isolated.js";
import { initialize } from "../src/database/seed.js";
import { normalize, save } from "../src/database/store.js";
import { passwordHash } from "../src/security.js";
const test = await isolatedDatabase();
let child;
try {
  const recipient = process.argv[2] || process.env.GMAIL_USER;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient))
    throw Error("Email kiểm thử không hợp lệ");
  const db = normalize(initialize(null)),
    show = db.showtimes.find((s) => s.movieId === "now1");
  db.movies.find((m) => m.id === show.movieId).title =
    "KIỂM THỬ PDF – KHÔNG CÓ GIÁ TRỊ SỬ DỤNG";
  const user = {
    id: crypto.randomUUID(),
    name: "Kiểm thử email PDF",
    email: recipient,
    role: "CUSTOMER",
    verified: true,
    ...(await passwordHash(crypto.randomBytes(32).toString("hex"))),
  };
  db.users.push(user);
  const booking = {
    id: crypto.randomUUID(),
    userId: user.id,
    movieId: show.movieId,
    showtimeId: show.id,
    room: show.room,
    startAt: show.startAt,
    seatIds: ["A1"],
    items: [{ seat: "A1", unitPrice: 85000 }],
    snackItems: [],
    seatTotal: 85000,
    snackTotal: 0,
    total: 85000,
    discount: 0,
    voucher: "",
    status: "CONFIRMED",
    createdAt: new Date().toISOString(),
    confirmedAt: new Date().toISOString(),
    expiresAt: show.startAt,
    customer: { name: user.name, email: recipient },
    ticketCodePrefix:
      "TK-" + crypto.randomBytes(10).toString("hex").toUpperCase(),
  };
  db.bookings.push(booking);
  const mail = {
    id: crypto.randomUUID(),
    bookingId: booking.id,
    kind: "TICKET",
    requestKey: "live-test",
    status: "PENDING",
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  db.mailOutbox.push(mail);
  const c = await test.pool.connect();
  try {
    await c.query("BEGIN");
    await save(c, db);
    await c.query("COMMIT");
  } finally {
    c.release();
  }
  child = spawn(process.execPath, ["backend/src/server.js"], {
    env: {
      ...process.env,
      DATABASE_URL: test.url,
      PORT: "3002",
      EMAIL_TEST_MODE: "",
      NODE_ENV: "development",
      APP_SECRET: crypto.randomBytes(32).toString("hex"),
    },
    stdio: "pipe",
  });
  child.stdout.resume();
  child.stderr.resume();
  let state;
  for (let i = 0; i < 120; i++) {
    state = (
      await test.pool.query("SELECT status FROM mail_outbox WHERE id=$1", [
        mail.id,
      ])
    ).rows[0]?.status;
    if (state === "SENT" || state === "FAILED") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (state !== "SENT") throw Error("Gmail chưa xác nhận gửi vé: " + state);
  console.log(
    "LIVE EMAIL PASS: Gmail chấp nhận email có vé PDF; xử lý bằng outbox/lease sau commit. Chỉ dùng database kiểm thử, không gọi thanh toán và không sửa dữ liệu khách hàng thật.",
  );
} finally {
  if (child) {
    child.kill();
    if (child.exitCode === null)
      await new Promise((r) => child.once("exit", r));
  }
  await test.close();
}
