import crypto from "node:crypto";
import { secret } from "../../config.js";
import {
  error,
  passwordPolicy,
  passwordHash,
  passwordMatches,
} from "../../security.js";
import { sendOtp, otpStatus } from "./otp.js";

const digest = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");
const emailAddress = (value) => {
  const email = String(value || "")
    .trim()
    .toLowerCase();
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw error(400, "Email không hợp lệ");
  return email;
};
const nameValue = (value) => {
  if (
    typeof value !== "string" ||
    value.trim().length < 2 ||
    value.trim().length > 80
  )
    throw error(400, "Họ tên cần 2–80 ký tự");
  return value.trim();
};
function phoneNumber(value) {
  const digits = String(value || "").replace(/[\s.-]/g, "");
  const phone = digits.startsWith("+84") ? `0${digits.slice(3)}` : digits;
  if (!/^0[35789]\d{8}$/.test(phone))
    throw error(400, "Số điện thoại Việt Nam phải có 10 chữ số hợp lệ");
  return phone;
}
export function accountService(db, persist) {
  const cleanUser = (u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || "",
    role: u.role,
    verified: u.verified === true,
    avatar: u.avatar || "",
    birthday: u.birthday || "",
    address: u.address || "",
  });
  const audit = (userId, action) => {
    db.auditLogs.push({
      id: crypto.randomUUID(),
      userId,
      action,
      createdAt: new Date().toISOString(),
    });
    persist();
  };
  const cookie = (res, value) =>
    res.setHeader(
      "Set-Cookie",
      `cineverse=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${value ? 86400 : 0}${process.env.PUBLIC_BASE_URL?.startsWith("https:") ? "; Secure" : ""}`,
    );
  const token = (u, res) => {
    const sid = crypto.randomBytes(32).toString("base64url"),
      expiresAt = Date.now() + 86400000;
    const body = Buffer.from(
      JSON.stringify({ id: u.id, sid, exp: expiresAt }),
    ).toString("base64url");
    const value = `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
    db.sessions = db.sessions.filter((s) => s.expiresAt > Date.now());
    db.sessions.push({ id: digest(sid), userId: u.id, expiresAt });
    persist();
    cookie(res, value);
    return value;
  };
  const auth = (req) => {
    const value =
      (req.headers.authorization || "").replace(/^Bearer /, "") ||
      req.headers.cookie
        ?.split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith("cineverse="))
        ?.slice(10) ||
      "";
    const [body, sig, ...extra] = value.split(".");
    const expected = crypto
      .createHmac("sha256", secret)
      .update(body || "")
      .digest("base64url");
    if (
      !body ||
      !sig ||
      extra.length ||
      sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    )
      throw error(401, "Vui lòng đăng nhập lại");
    let payload;
    try {
      payload = JSON.parse(Buffer.from(body, "base64url").toString());
    } catch {
      throw error(401, "Phiên không hợp lệ");
    }
    if (
      !Number.isFinite(payload.exp) ||
      payload.exp <= Date.now() ||
      typeof payload.sid !== "string"
    )
      throw error(401, "Phiên đã hết hạn");
    const active = db.sessions.find(
      (s) =>
        s.id === digest(payload.sid) &&
        s.userId === payload.id &&
        s.expiresAt > Date.now(),
    );
    const user = db.users.find((u) => u.id === payload.id);
    if (!active || !user || user.disabled)
      throw error(401, "Phiên đã bị thu hồi");
    return user;
  };
  const admin = (req) => {
    const u = auth(req);
    if (u.role !== "ADMIN")
      throw error(403, "Chỉ quản trị viên được thực hiện");
    return u;
  };
  const staff = (req) => {
    const u = auth(req);
    if (!["STAFF", "ADMIN"].includes(u.role))
      throw error(403, "Chỉ nhân viên được kiểm vé");
    return u;
  };
  function consume(user, code, purpose) {
    const otp = db.otps.find(
      (o) => o.userId === user.id && (o.purpose || "verify") === purpose,
    );
    if (!otp || otp.expiresAt <= Date.now() || otp.attempts >= 5)
      throw error(400, "Mã đã hết hạn hoặc vượt quá 5 lần thử");
    otp.attempts++;
    persist();
    if (
      !/^\d{6}$/.test(String(code)) ||
      (otp.algorithm === "hmac-sha256"
        ? crypto
            .createHmac("sha256", secret)
            .update(otp.salt + String(code))
            .digest("hex")
        : digest(otp.salt + String(code))) !== otp.hash
    )
      throw error(400, `Mã không đúng. Còn ${5 - otp.attempts} lần thử`);
    db.otps = db.otps.filter((o) => o !== otp);
    persist();
  }
  async function route(req, res, p, method, read, json) {
    if (method === "POST" && p === "/api/auth/register") {
      const v = await read(req),
        email = emailAddress(v.email),
        name = nameValue(v.name),
        phone = phoneNumber(v.phone);
      passwordPolicy(v.password);
      if (v.password !== v.confirmPassword)
        throw error(400, "Hai lần nhập mật khẩu không khớp");
      if (db.users.some((u) => u.email.toLowerCase() === email))
        throw error(409, "Email đã được sử dụng");
      const u = {
        id: crypto.randomUUID(),
        email,
        name,
        phone,
        role: "CUSTOMER",
        verified: false,
        ...(await passwordHash(v.password)),
      };
      // SMTP failure leaves a usable account with a resend action.
      db.users.push(u);
      persist();
      let sent;
      try {
        sent = await sendOtp(db, persist, u, process.env);
      } catch (e) {
        sent = {
          emailSent: false,
          emailDeliveryPending: true,
          message: `Tài khoản đã được tạo nhưng chưa gửi được OTP. ${e.message}`,
        };
      }
      audit(u.id, "REGISTER");
      json(res, 201, { user: cleanUser(u), token: token(u, res), ...sent });
      return true;
    }
    if (method === "POST" && p === "/api/auth/login") {
      const v = await read(req),
        email = emailAddress(v.email),
        u = db.users.find((x) => x.email.toLowerCase() === email);
      if (
        u &&
        db.auditLogs.filter(
          (a) =>
            a.userId === u.id &&
            a.action === "LOGIN_FAILED" &&
            new Date(a.createdAt) > Date.now() - 900000,
        ).length >= 10
      )
        throw error(429, "Tài khoản tạm khóa đăng nhập 15 phút");
      if (!(await passwordMatches(v.password, u)) || u?.disabled) {
        if (u) audit(u.id, "LOGIN_FAILED");
        throw error(401, "Email hoặc mật khẩu không đúng");
      }
      audit(u.id, "LOGIN");
      json(res, 200, { user: cleanUser(u), token: token(u, res) });
      return true;
    }
    if (method === "POST" && p === "/api/auth/logout") {
      const u = auth(req);
      db.sessions = db.sessions.filter((s) => s.userId !== u.id);
      persist();
      cookie(res, "");
      json(res, 200, { message: "Đã đăng xuất" });
      return true;
    }
    if (method === "POST" && p === "/api/auth/forgot-password") {
      const v = await read(req),
        email = emailAddress(v.email),
        u = db.users.find((x) => x.email.toLowerCase() === email);
      let sent = {};
      if (u) sent = await sendOtp(db, persist, u, process.env, "reset");
      json(res, 200, {
        message:
          "Nếu email tồn tại, Gmail đã tiếp nhận yêu cầu gửi mã khôi phục. Kiểm tra Hộp thư đến và Thư rác.",
        ...sent,
      });
      return true;
    }
    if (method === "POST" && p === "/api/auth/reset-password") {
      const v = await read(req),
        email = emailAddress(v.email),
        u = db.users.find((x) => x.email.toLowerCase() === email);
      passwordPolicy(v.password);
      if (v.password !== v.confirmPassword)
        throw error(400, "Hai lần nhập mật khẩu không khớp");
      if (!u) throw error(400, "Mã khôi phục không hợp lệ");
      consume(u, v.code, "reset");
      Object.assign(u, await passwordHash(v.password));
      db.sessions = db.sessions.filter((s) => s.userId !== u.id);
      audit(u.id, "PASSWORD_RESET");
      json(res, 200, {
        message: "Đã khôi phục mật khẩu. Vui lòng đăng nhập lại.",
      });
      return true;
    }
    if (method === "POST" && p === "/api/auth/send-otp") {
      const u = auth(req);
      json(
        res,
        200,
        u.verified
          ? { message: "Email đã xác minh" }
          : await sendOtp(db, persist, u, process.env),
      );
      return true;
    }
    if (method === "GET" && p === "/api/auth/otp-status") {
      const u = auth(req);
      json(res, 200, { ...otpStatus(db, u), verified: u.verified === true });
      return true;
    }
    if (method === "POST" && p === "/api/auth/verify-otp") {
      const u = auth(req),
        v = await read(req);
      consume(u, v.code, "verify");
      u.verified = true;
      audit(u.id, "EMAIL_VERIFIED");
      json(res, 200, { user: cleanUser(u) });
      return true;
    }
    if (method === "GET" && p === "/api/me") {
      json(res, 200, cleanUser(auth(req)));
      return true;
    }
    if (method === "PATCH" && p === "/api/me") {
      const u = auth(req),
        v = await read(req),
        changes = {};
      if (v.name !== undefined) changes.name = nameValue(v.name);
      if (v.phone !== undefined) changes.phone = phoneNumber(v.phone);
      if (v.address !== undefined) {
        if (typeof v.address !== "string" || v.address.length > 250)
          throw error(400, "Địa chỉ tối đa 250 ký tự");
        changes.address = v.address.trim();
      }
      if (v.birthday !== undefined) {
        if (
          v.birthday &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(v.birthday) ||
            !Number.isFinite(Date.parse(v.birthday)) ||
            new Date(v.birthday).toISOString().slice(0, 10) !== v.birthday ||
            new Date(v.birthday) > new Date())
        )
          throw error(400, "Ngày sinh không hợp lệ");
        changes.birthday = v.birthday;
      }
      if (v.avatar !== undefined) {
        if (
          typeof v.avatar !== "string" ||
          v.avatar.length > 30000 ||
          (v.avatar &&
            !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(
              v.avatar,
            ))
        )
          throw error(400, "Ảnh đại diện PNG/JPEG/WebP tối đa 22 KB");
        changes.avatar = v.avatar;
      }
      if (v.password !== undefined) {
        if (!(await passwordMatches(v.oldPassword, u)))
          throw error(400, "Mật khẩu cũ không đúng");
        passwordPolicy(v.password);
        if (v.password !== v.confirmPassword)
          throw error(400, "Hai lần nhập mật khẩu không khớp");
        Object.assign(changes, await passwordHash(v.password));
        db.sessions = db.sessions.filter((s) => s.userId !== u.id);
        token(u, res);
      }
      Object.assign(u, changes);
      audit(u.id, "PROFILE_UPDATED");
      json(res, 200, cleanUser(u));
      return true;
    }
    return false;
  }
  return { auth, admin, staff, cleanUser, route };
}
