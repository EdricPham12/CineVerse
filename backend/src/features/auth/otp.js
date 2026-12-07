import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { secret } from "../../config.js";

export function otpStatus(db, user, purpose = "verify") {
  const now = Date.now(),
    otp = db.otps.find(
      (o) => o.userId === user.id && (o.purpose || "verify") === purpose,
    );
  return {
    serverTime: now,
    expiresAt: otp?.expiresAt || null,
    resendAt: otp ? otp.lastSentAt + 60000 : null,
    attemptsRemaining: Math.max(0, 5 - (otp?.attempts || 0)),
    active: !!otp && otp.expiresAt > now && otp.attempts < 5,
    emailSent: !!otp,
  };
}
export function smtpFailure(e) {
  const message =
    e.code === "EAUTH" || e.responseCode === 535
      ? "Gmail từ chối đăng nhập SMTP. Quản trị viên cần kiểm tra GMAIL_USER và Gmail App Password (không dùng mật khẩu đăng nhập Google)."
      : ["EDNS", "ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(e.code)
        ? "Không kết nối được máy chủ Gmail SMTP. Vui lòng thử lại sau; quản trị viên cần kiểm tra mạng, DNS và cổng 587."
        : e.code === "EENVELOPE" || e.code === "EREJECTED"
          ? "Gmail không chấp nhận địa chỉ nhận OTP. Vui lòng kiểm tra email hoặc thử lại sau."
          : "Gửi Gmail OTP thất bại. Vui lòng thử lại sau hoặc liên hệ quản trị viên.";
  console.error(
    "Gmail OTP thất bại",
    JSON.stringify({
      code: e.code || "SMTP_ERROR",
      responseCode: Number(e.responseCode) || null,
    }),
  );
  return Object.assign(new Error(message), { status: 503 });
}

// Xác minh email: tạo mã 6 số; chỉ lưu bản băm, hết hạn sau 5 phút.
export async function sendOtp(db, persist, user, env, purpose = "verify") {
  if (
    (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) &&
    env.EMAIL_TEST_MODE !== "1"
  )
    throw Object.assign(new Error("Chưa cấu hình Gmail SMTP"), { status: 503 });
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const salt = crypto.randomBytes(12).toString("hex");
  const old = db.otps.find(
    (item) => item.userId === user.id && (item.purpose || "verify") === purpose,
  );
  if (old && Date.now() - old.lastSentAt < 60000)
    throw Object.assign(new Error("Vui lòng đợi 60 giây trước khi gửi lại"), {
      status: 429,
    });
  const record = {
    id: `${user.id}:${purpose}`,
    purpose,
    algorithm: "hmac-sha256",
    userId: user.id,
    salt,
    hash: crypto
      .createHmac("sha256", secret)
      .update(salt + code)
      .digest("hex"),
    expiresAt: null,
    attempts: 0,
    lastSentAt: null,
  };
  if (env.EMAIL_TEST_MODE !== "1") {
    const transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      requireTLS: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.GMAIL_USER.trim(),
        pass: env.GMAIL_APP_PASSWORD.replace(/\s/g, ""),
      },
    });
    try {
      const result = await transport.sendMail({
        from: `CineVerse <${env.GMAIL_USER}>`,
        to: user.email,
        subject:
          purpose === "reset"
            ? "Khôi phục mật khẩu CineVerse"
            : "Mã xác minh CineVerse",
        text: `Mã xác minh của bạn: ${code}. Mã có hiệu lực trong 5 phút. Không chia sẻ mã này.`,
      });
      if (
        !result.accepted?.some(
          (address) =>
            String(address).toLowerCase() === user.email.toLowerCase(),
        ) ||
        result.rejected?.length
      )
        throw Object.assign(new Error("Recipient rejected"), {
          code: "EREJECTED",
        });
    } catch (e) {
      throw smtpFailure(e);
    } finally {
      transport.close();
    }
  }
  record.lastSentAt = Date.now();
  record.expiresAt = record.lastSentAt + 300000;
  db.otps = db.otps.filter((item) => item !== old);
  db.otps.push(record);
  persist();
  return {
    emailSent: true,
    serverTime: Date.now(),
    expiresAt: record.expiresAt,
    resendAt: record.lastSentAt + 60000,
    ...(env.EMAIL_TEST_MODE === "1" ? { testCode: code } : {}),
  };
}
