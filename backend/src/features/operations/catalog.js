import crypto from "node:crypto";
import { error } from "../../security.js";
export const text = (v, label, max = 200) => {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    throw error(400, `${label} không hợp lệ (tối đa ${max} ký tự)`);
  return v.trim();
};
export const number = (v, label, min = 0, max = 100000000) => {
  if (!Number.isInteger(v) || v < min || v > max)
    throw error(400, `${label} phải là số nguyên từ ${min} đến ${max}`);
  return v;
};
export const imageUrl = (v) => {
  if (!v) return "";
  if (typeof v !== "string" || v.length > 2000 || !/^https:\/\//.test(v))
    throw error(400, "Ảnh/video cần URL HTTPS hợp lệ");
  try {
    new URL(v);
  } catch {
    throw error(400, "URL không hợp lệ");
  }
  return v;
};
export const audit = (db, user, action, entityId, detail = {}) =>
  db.auditLogs.push({
    id: crypto.randomUUID(),
    userId: user.id,
    action,
    entityId,
    detail,
    createdAt: new Date().toISOString(),
  });
export function catalogRoutes(db, persist, accounts) {
  return async (req, res, p, method, read, json) => {
    const match = p.match(
      /^\/api\/admin\/(concessions|vouchers)(?:\/([^/]+))?$/,
    );
    if (!match) return false;
    const user = accounts.admin(req),
      key = match[1],
      rows = db[key],
      id = match[2] ? decodeURIComponent(match[2]) : null;
    if (method === "GET") {
      json(res, 200, rows);
      return true;
    }
    if (!["POST", "PATCH"].includes(method))
      throw error(405, "Chỉ hỗ trợ thêm, sửa hoặc ngừng hoạt động");
    const previous = id ? rows.find((r) => (r.id || r.code) === id) : null;
    if (id && !previous) throw error(404, "Không tìm thấy dữ liệu");
    const raw = await read(req),
      v = { ...previous, ...raw };
    let entry;
    if (key === "concessions") {
      const stock = v.stock == null ? null : number(v.stock, "Tồn kho");
      const reserved = db.bookings
        .filter(
          (b) =>
            b.extrasReserved &&
            b.status === "AWAITING_PAYMENT" &&
            new Date(b.expiresAt) > Date.now(),
        )
        .reduce(
          (sum, b) =>
            sum +
            (b.snackItems || [])
              .filter((s) => s.id === id)
              .reduce((n, s) => n + s.quantity, 0),
          0,
        );
      if (stock !== null && stock < reserved)
        throw error(
          409,
          "Tồn kho không được thấp hơn số lượng đang chờ thanh toán",
        );
      entry = {
        id: previous?.id || crypto.randomUUID(),
        name: text(v.name, "Tên món"),
        description: String(v.description || "").slice(0, 1000),
        category: text(v.category || "Đồ ăn", "Danh mục", 80),
        price: number(v.price, "Giá bán", 1),
        stock,
        active: v.active !== false,
        image: imageUrl(v.image),
      };
    } else {
      const code =
        previous?.code || text(v.code, "Mã voucher", 32).toUpperCase();
      if (
        !/^[A-Z0-9_-]+$/.test(code) ||
        (!previous && rows.some((r) => r.code === code))
      )
        throw error(409, "Mã voucher không hợp lệ hoặc đã tồn tại");
      const rule = v.rules || {};
      if (!["FIXED", "PERCENT"].includes(rule.type))
        throw error(400, "Kiểu giảm giá phải là FIXED hoặc PERCENT");
      for (const field of ["startsAt", "endsAt"])
        if (v[field] && !Number.isFinite(Date.parse(v[field])))
          throw error(400, "Thời gian voucher không hợp lệ");
      if (
        v.startsAt &&
        v.endsAt &&
        Date.parse(v.startsAt) >= Date.parse(v.endsAt)
      )
        throw error(400, "Ngày kết thúc phải sau ngày bắt đầu");
      const rules = {
        type: rule.type,
        value: number(
          rule.value,
          "Mức giảm",
          1,
          rule.type === "PERCENT" ? 100 : 100000000,
        ),
        minOrder: number(rule.minOrder ?? 0, "Đơn tối thiểu"),
        minSnack: number(rule.minSnack ?? 0, "Bắp nước tối thiểu"),
        cap: rule.cap == null ? null : number(rule.cap, "Giảm tối đa"),
      };
      if (rule.movieIds !== undefined) {
        if (
          !Array.isArray(rule.movieIds) ||
          rule.movieIds.some((id) => !db.movies.some((m) => m.id === id))
        )
          throw error(400, "Danh sách phim áp dụng không hợp lệ");
        rules.movieIds = rule.movieIds;
      }
      entry = {
        code,
        label: text(v.label, "Mô tả voucher"),
        rules,
        active: v.active !== false,
        startsAt: v.startsAt || null,
        endsAt: v.endsAt || null,
        maxUses: v.maxUses == null ? null : number(v.maxUses, "Lượt sử dụng"),
        perUser: v.perUser == null ? null : number(v.perUser, "Lượt mỗi khách"),
      };
    }
    if (previous) Object.assign(previous, entry);
    else rows.push(entry);
    audit(
      db,
      user,
      `${key.toUpperCase()}_${previous ? "UPDATE" : "CREATE"}`,
      entry.id || entry.code,
    );
    persist();
    json(res, previous ? 200 : 201, entry);
    return true;
  };
}
