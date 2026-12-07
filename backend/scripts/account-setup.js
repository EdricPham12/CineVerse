import crypto from "node:crypto";
import "../src/config.js";
import { createStore } from "../src/database/store.js";
import { passwordHash, passwordPolicy } from "../src/security.js";
export async function setupAccount(role) {
  const email = process.argv[2]?.trim().toLowerCase(),
    password = process.env[`${role}_PASSWORD`];
  if (
    !["ADMIN", "STAFF"].includes(role) ||
    !email ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
    !password ||
    password.length < 12
  )
    throw new Error(
      `Đặt ${role}_PASSWORD (ít nhất 12 ký tự) và chạy script kèm email; không hardcode mật khẩu.`,
    );
  passwordPolicy(password);
  const store = await createStore();
  try {
    await store.request(
      async () => {
        if (store.state.users.some((u) => u.email.toLowerCase() === email))
          throw new Error("Email đã tồn tại; không ghi đè tài khoản");
        const cinemaIds = (process.env.STAFF_CINEMA_IDS || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (
          cinemaIds.some((id) => !store.state.cinemas.some((c) => c.id === id))
        )
          throw new Error("Rạp phụ trách không tồn tại");
        const user = {
          id: crypto.randomUUID(),
          name: role === "ADMIN" ? "Quản trị viên" : "Nhân viên",
          email,
          role,
          verified: true,
          disabled: false,
          ...(role === "STAFF" ? { cinemaIds } : {}),
          ...(await passwordHash(password)),
        };
        store.state.users.push(user);
        store.state.auditLogs.push({
          id: crypto.randomUUID(),
          userId: user.id,
          action: `SETUP_${role}`,
          createdAt: new Date().toISOString(),
        });
        store.markDirty();
      },
      { writeHead() {}, end() {} },
    );
    console.log(`Đã tạo ${role}:`, email);
  } finally {
    await store.pool?.end();
  }
}
