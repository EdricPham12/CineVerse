import crypto from "node:crypto";
import { excelWorkbook } from "./excel.js";
import {
  error,
  passwordHash,
  passwordPolicy,
  passwordMatches,
} from "../../security.js";
import { audit, text, number, imageUrl } from "./catalog.js";

export function operationsRoutes(db, persist, accounts, view) {
  const publicUser = (u) => ({
    ...accounts.cleanUser(u),
    disabled: u.disabled === true,
    cinemaIds: u.cinemaIds || [],
  });
  const overlap = (show, id) =>
    db.showtimes.some(
      (s) =>
        s.id !== id &&
        s.active !== false &&
        s.roomId === show.roomId &&
        Date.parse(show.startAt) <
          Date.parse(s.startAt) +
            (db.movies.find((m) => m.id === s.movieId).duration + 15) * 60000 &&
        Date.parse(s.startAt) <
          Date.parse(show.startAt) +
            (db.movies.find((m) => m.id === show.movieId).duration + 15) *
              60000,
    );
  const hasSold = (id) =>
    db.bookings.some(
      (b) =>
        b.showtimeId === id &&
        ["CONFIRMED", "AWAITING_PAYMENT"].includes(b.status),
    );
  const report = (url) => {
    const from = url.searchParams.get("from"),
      to = url.searchParams.get("to");
    for (const date of [from, to])
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))
        throw error(400, "Khoảng ngày không hợp lệ");
    if (from && to && from > to)
      throw error(400, "Ngày bắt đầu phải trước ngày kết thúc");
    const inRange = (value) => {
      const d = new Date(value).toLocaleDateString("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
      });
      return (!from || d >= from) && (!to || d <= to);
    };
    const paid = db.bookings.filter(
      (b) =>
        ["CONFIRMED", "REFUNDED"].includes(b.status) &&
        inRange(b.confirmedAt || b.createdAt),
    );
    const gross = paid.reduce((s, b) => s + b.total, 0),
      refunds = paid.reduce((s, b) => s + (b.refundedAmount || 0), 0),
      snacks = paid.reduce((s, b) => s + (b.snackTotal || 0), 0);
    const byDay = new Map(),
      byMovie = new Map();
    for (const b of paid) {
      const day = new Date(b.confirmedAt || b.createdAt).toLocaleDateString(
        "en-CA",
        { timeZone: "Asia/Ho_Chi_Minh" },
      );
      byDay.set(day, (byDay.get(day) || 0) + b.total - (b.refundedAmount || 0));
      const m = byMovie.get(b.movieId) || {
        id: b.movieId,
        title: db.movies.find((m) => m.id === b.movieId)?.title,
        tickets: 0,
        revenue: 0,
      };
      m.tickets += b.status === "REFUNDED" ? 0 : b.seatIds.length;
      m.revenue += b.total - (b.refundedAmount || 0);
      byMovie.set(b.movieId, m);
    }
    const shows = db.showtimes.filter((s) => inRange(s.startAt));
    const occupancy = shows.map((s) => {
      const capacity = db.roomSeats.filter(
          (r) => r.roomId === s.roomId && r.type !== "AISLE",
        ).length,
        sold = db.bookings
          .filter((b) => b.showtimeId === s.id && b.status === "CONFIRMED")
          .reduce((n, b) => n + b.seatIds.length, 0);
      return {
        id: s.id,
        room: s.room,
        startAt: s.startAt,
        capacity,
        sold,
        rate: capacity ? Math.round((sold / capacity) * 100) : 0,
      };
    });
    return {
      gross,
      refunds,
      revenue: gross - refunds,
      snackRevenue: snacks,
      ticketSubtotal: paid.reduce(
        (n, b) => n + (b.items || []).reduce((sum, i) => sum + i.unitPrice, 0),
        0,
      ),
      discountTotal: paid.reduce((n, b) => n + (b.discount || 0), 0),
      tickets: paid
        .filter((b) => b.status === "CONFIRMED")
        .reduce((s, b) => s + b.seatIds.length, 0),
      orders: paid.length,
      customers: db.users.filter((u) => u.role === "CUSTOMER").length,
      review: db.bookings.filter((b) => b.status === "PAYMENT_REVIEW").length,
      days: [...byDay].sort().map(([date, revenue]) => ({ date, revenue })),
      movies: [...byMovie.values()].sort((a, b) => b.tickets - a.tickets),
      occupancy,
    };
  };
  const data = (key) =>
    ({
      movies: db.movies,
      cinemas: db.cinemas,
      rooms: db.rooms,
      seats: db.roomSeats,
      showtimes: db.showtimes,
      orders: db.bookings.map(view),
      payments: db.paymentAttempts,
      refunds: db.refunds,
      concessions: db.concessions,
      vouchers: db.vouchers,
      customers: db.users.filter((u) => u.role === "CUSTOMER").map(publicUser),
      staff: db.users.filter((u) => u.role !== "CUSTOMER").map(publicUser),
      checks: db.ticketChecks,
      audit: db.auditLogs,
      outbox: db.mailOutbox,
    })[key];
  return async (req, res, p, method, read, json) => {
    if (!p.startsWith("/api/admin/")) return false;
    const u = accounts.admin(req),
      url = new URL(req.url, "http://localhost");
    if (method === "GET" && p === "/api/admin/dashboard") {
      json(res, 200, report(url));
      return true;
    }
    if (method === "GET" && p === "/api/admin/report.xlsx") {
      const result = report(url),
        bytes = excelWorkbook([
          [
            "Tổng quan",
            [
              {
                gross: result.gross,
                refunds: result.refunds,
                revenue: result.revenue,
                snackRevenue: result.snackRevenue,
                tickets: result.tickets,
                orders: result.orders,
              },
            ],
          ],
          ["Theo ngày", result.days],
          ["Theo phim", result.movies],
          ["Lấp đầy", result.occupancy],
        ]);
      res.writeHead(200, {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="CineVerse-report.xlsx"',
        "Cache-Control": "no-store",
      });
      res.end(Buffer.from(bytes));
      return true;
    }
    const list = p.match(/^\/api\/admin\/data\/([a-z]+)$/);
    if (method === "GET" && list) {
      let rows = data(list[1]);
      if (!Array.isArray(rows)) throw error(404, "Danh mục không tồn tại");
      const q = (url.searchParams.get("q") || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase(),
        status = url.searchParams.get("status"),
        sort = url.searchParams.get("sort") || "createdAt",
        direction = url.searchParams.get("direction") === "asc" ? 1 : -1;
      if (q)
        rows = rows.filter((r) =>
          JSON.stringify(r)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .includes(q),
        );
      if (status)
        rows = rows.filter((r) =>
          status === "LOCKED"
            ? r.disabled === true
            : status === "ACTIVE"
              ? r.disabled !== true && r.active !== false
              : String(
                  r.status ||
                    (["customers", "staff"].includes(list[1])
                      ? r.role
                      : list[1] === "movies"
                        ? r.published !== false
                        : r.active !== false),
                ) === status,
        );
      const from = url.searchParams.get("from"),
        to = url.searchParams.get("to");
      if (from || to)
        rows = rows.filter((r) => {
          const value = r.createdAt || r.startAt || r.usedAt;
          if (!value) return false;
          const d = new Date(value).toLocaleDateString("en-CA", {
            timeZone: "Asia/Ho_Chi_Minh",
          });
          return (!from || d >= from) && (!to || d <= to);
        });
      rows = [...rows].sort(
        (a, b) =>
          direction *
          (typeof a[sort] === "number" && typeof b[sort] === "number"
            ? a[sort] - b[sort]
            : String(a[sort] ?? "").localeCompare(String(b[sort] ?? ""), "vi")),
      );
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1),
        size = Math.max(
          1,
          Math.min(100, Number(url.searchParams.get("size")) || 15),
        );
      json(res, 200, {
        rows: rows.slice((page - 1) * size, page * size),
        total: rows.length,
        page,
        size,
      });
      return true;
    }
    const entity = p.match(
      /^\/api\/admin\/(movies|cinemas|rooms|showtimes|users)(?:\/([^/]+))?$/,
    );
    if (entity && ["POST", "PATCH"].includes(method)) {
      const kind = entity[1],
        id = entity[2] ? decodeURIComponent(entity[2]) : null,
        key = kind === "users" ? "users" : kind,
        rows = db[key],
        old = id ? rows.find((r) => r.id === id) : null;
      if (id && !old) throw error(404, "Không tìm thấy bản ghi");
      const raw = await read(req),
        v = { ...old, ...raw };
      let value;
      if (kind === "movies") {
        if (!["P", "K", "T13", "T16", "T18"].includes(v.rating || "P"))
          throw error(400, "Phân loại tuổi không hợp lệ");
        value = {
          id: old?.id || crypto.randomUUID(),
          title: text(v.title, "Tên phim"),
          genre: text(v.genre || "Phim", "Thể loại"),
          duration: number(v.duration, "Thời lượng", 30, 600),
          rating: v.rating || "P",
          description: String(v.description || "").slice(0, 6000),
          director: String(v.director || "").slice(0, 300),
          cast: Array.isArray(v.cast)
            ? v.cast.map((x) => text(x, "Tên diễn viên", 200)).slice(0, 50)
            : [],
          country: String(v.country || "").slice(0, 100),
          releaseDate: v.releaseDate || null,
          poster: imageUrl(v.poster),
          backdrop: imageUrl(v.backdrop),
          trailer: imageUrl(v.trailer),
          published: v.published !== false,
          comingSoon: v.comingSoon === true,
          salesOpen: v.salesOpen !== false,
          color: old?.color || "#39313c",
        };
        if (value.releaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(value.releaseDate))
          throw error(400, "Ngày khởi chiếu không hợp lệ");
        if (
          value.trailer &&
          !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(value.trailer)
        )
          throw error(400, "Trailer cần liên kết YouTube chính thức");
      } else if (kind === "cinemas")
        value = {
          id: old?.id || crypto.randomUUID(),
          name: text(v.name, "Tên rạp"),
          address: String(v.address || "").slice(0, 500),
          active: v.active !== false,
        };
      else if (kind === "rooms") {
        if (!db.cinemas.some((c) => c.id === v.cinemaId))
          throw error(400, "Rạp không tồn tại");
        value = {
          id: old?.id || crypto.randomUUID(),
          name: text(v.name, "Tên phòng", 80),
          cinemaId: v.cinemaId,
          active: v.active !== false,
        };
        if (
          old &&
          old.cinemaId !== value.cinemaId &&
          db.showtimes.some((s) => s.roomId === old.id)
        )
          throw error(
            409,
            "Không chuyển rạp cho phòng đã có lịch sử suất chiếu",
          );
      } else if (kind === "showtimes") {
        const movie = db.movies.find((m) => m.id === v.movieId),
          room = db.rooms.find((r) => r.id === (v.roomId || v.room));
        if (
          !movie ||
          !room ||
          room.active === false ||
          db.cinemas.find((c) => c.id === room.cinemaId)?.active === false
        )
          throw error(400, "Phim, phòng hoặc rạp không hợp lệ");
        if (!Number.isFinite(Date.parse(v.startAt)))
          throw error(400, "Thời gian suất chiếu không hợp lệ");
        value = {
          id: old?.id || crypto.randomUUID(),
          movieId: movie.id,
          room: room.name,
          roomId: room.id,
          startAt: new Date(v.startAt).toISOString(),
          basePrice: number(v.basePrice, "Giá vé", 1, 10000000),
          active: v.active !== false,
        };
        if (
          (!old || value.startAt !== old.startAt) &&
          Date.parse(value.startAt) <= Date.now()
        )
          throw error(400, "Suất mới phải nằm trong tương lai");
        if (
          old &&
          hasSold(id) &&
          ["movieId", "roomId", "startAt", "basePrice"].some(
            (k) => old[k] !== value[k],
          )
        )
          throw error(
            409,
            "Không thay lịch, phòng, phim hoặc giá suất đã có đơn thanh toán/giữ tiền",
          );
        if (value.active && overlap(value, id))
          throw error(409, "Phòng trùng lịch, bao gồm 15 phút dọn phòng");
      } else {
        if (old) {
          if (!["CUSTOMER", "STAFF", "ADMIN"].includes(v.role))
            throw error(400, "Vai trò không hợp lệ");
          const privileged =
            (raw.role !== undefined && raw.role !== old.role) ||
            raw.disabled === true ||
            raw.password !== undefined;
          if (
            privileged &&
            (raw.confirmUser !== old.id ||
              !(await passwordMatches(raw.adminPassword, u)))
          )
            throw error(
              403,
              "Thao tác nhạy cảm cần xác nhận tài khoản và mật khẩu quản trị viên",
            );
          if (
            old.role === "ADMIN" &&
            (v.role !== "ADMIN" || v.disabled) &&
            db.users.filter((x) => x.role === "ADMIN" && !x.disabled).length <=
              1
          )
            throw error(
              409,
              "Không được khóa hoặc hạ quyền quản trị viên hoạt động cuối cùng",
            );
          value = {
            ...old,
            name: text(v.name, "Tên tài khoản", 80),
            role: v.role,
            disabled: v.disabled === true,
          };
          if (raw.password !== undefined) {
            passwordPolicy(raw.password);
            Object.assign(value, await passwordHash(raw.password));
          }
          if (privileged)
            db.sessions = db.sessions.filter((s) => s.userId !== old.id);
        } else {
          if (!["STAFF", "CUSTOMER"].includes(v.role))
            throw error(400, "Chỉ tạo nhân viên hoặc khách hàng tại đây");
          const email = String(v.email || "")
            .trim()
            .toLowerCase();
          if (
            !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
            db.users.some((u) => u.email === email)
          )
            throw error(400, "Email không hợp lệ hoặc đã tồn tại");
          passwordPolicy(v.password);
          if (v.password.length < 12)
            throw error(
              400,
              "Mật khẩu tài khoản do quản trị tạo cần ít nhất 12 ký tự",
            );
          value = {
            id: crypto.randomUUID(),
            name: text(v.name, "Tên", 80),
            email,
            role: v.role,
            verified: v.role === "STAFF",
            disabled: false,
            ...(await passwordHash(v.password)),
          };
        }
        if (v.cinemaIds !== undefined) {
          if (
            !Array.isArray(v.cinemaIds) ||
            v.cinemaIds.some((id) => !db.cinemas.some((c) => c.id === id))
          )
            throw error(400, "Danh sách rạp phụ trách không hợp lệ");
          value.cinemaIds = v.cinemaIds;
        }
      }
      if (old) Object.assign(old, value);
      else rows.push(value);
      if (
        kind === "movies" &&
        value.published &&
        !value.comingSoon &&
        value.salesOpen
      )
        for (const n of db.notifications)
          if (
            n.movieId === value.id &&
            n.status === "SUBSCRIBED" &&
            db.showtimes.some(
              (s) =>
                s.movieId === value.id && Date.parse(s.startAt) > Date.now(),
            )
          ) {
            n.status = "READY";
            n.readyAt = new Date().toISOString();
          }
      audit(
        db,
        u,
        `${kind.toUpperCase()}_${old ? "UPDATE" : "CREATE"}`,
        value.id,
      );
      persist();
      json(res, old ? 200 : 201, kind === "users" ? publicUser(value) : value);
      return true;
    }
    const layout = p.match(/^\/api\/admin\/rooms\/([^/]+)\/seats$/);
    if (method === "PUT" && layout) {
      const room = db.rooms.find((r) => r.id === decodeURIComponent(layout[1]));
      if (!room) throw error(404, "Không tìm thấy phòng");
      const body = await read(req);
      if (!Array.isArray(body.seats) || body.seats.length > 500)
        throw error(400, "Sơ đồ tối đa 500 ô");
      const labels = new Set(),
        positions = new Set(),
        rows = body.seats.map((raw) => {
          const label = text(raw.label, "Nhãn ghế", 8).toUpperCase();
          if (!/^[A-Z0-9]+$/.test(label) || labels.has(label))
            throw error(400, "Nhãn ghế trùng hoặc không hợp lệ");
          labels.add(label);
          const row = number(raw.row, "Hàng", 0, 29),
            column = number(raw.column, "Cột", 0, 29),
            pos = `${row}:${column}`;
          if (positions.has(pos)) throw error(400, "Vị trí ghế bị trùng");
          positions.add(pos);
          if (!["STANDARD", "VIP", "COUPLE", "AISLE"].includes(raw.type))
            throw error(400, "Loại ghế không hợp lệ");
          const old = db.roomSeats.find(
            (s) => s.roomId === room.id && s.label === label,
          );
          if (
            old &&
            db.bookings.some(
              (b) =>
                ["CONFIRMED", "AWAITING_PAYMENT", "PENDING"].includes(
                  b.status,
                ) &&
                Date.parse(b.startAt) > Date.now() &&
                db.showtimes.find((s) => s.id === b.showtimeId)?.roomId ===
                  room.id &&
                b.seatIds.includes(label),
            ) &&
            (old.type !== raw.type ||
              old.row !== row ||
              old.column !== column ||
              !!old.maintenance !== !!raw.maintenance)
          )
            throw error(
              409,
              "Không thay đổi ghế đang gắn với đơn còn hiệu lực",
            );
          return {
            id: old?.id || `${room.id}:${label}`,
            roomId: room.id,
            label,
            row,
            column,
            type: raw.type,
            maintenance: raw.maintenance === true,
          };
        });
      const missing = db.roomSeats.filter(
        (s) => s.roomId === room.id && !labels.has(s.label),
      );
      if (missing.length)
        throw error(
          409,
          "Không xóa ghế cũ; giữ nhãn và đánh dấu bảo trì hoặc lối đi",
        );
      for (const row of rows) {
        const old = db.roomSeats.find((s) => s.id === row.id);
        if (old) Object.assign(old, row);
        else db.roomSeats.push(row);
      }
      audit(db, u, "ROOM_LAYOUT_UPDATE", room.id);
      persist();
      json(res, 200, rows);
      return true;
    }
    const cancel = p.match(/^\/api\/admin\/orders\/([^/]+)\/cancel$/);
    if (method === "POST" && cancel) {
      const b = db.bookings.find((b) => b.id === cancel[1]);
      if (!b || !["PENDING", "AWAITING_PAYMENT"].includes(b.status))
        throw error(409, "Chỉ hủy đơn chưa thanh toán");
      b.status = "CANCELLED";
      audit(db, u, "ORDER_CANCEL", b.id);
      persist();
      json(res, 200, view(b));
      return true;
    }
    const retry = p.match(/^\/api\/admin\/outbox\/([^/]+)\/retry$/);
    if (method === "POST" && retry) {
      if (
        !process.env.GMAIL_USER ||
        process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "").length !== 16
      )
        throw error(
          503,
          "Gmail App Password cần đúng 16 ký tự do Google cấp trước khi thử lại email vé",
        );
      const mail = db.mailOutbox.find((m) => m.id === retry[1]);
      if (!mail || mail.status !== "FAILED")
        throw error(409, "Chỉ thử lại email đã gửi thất bại");
      mail.status = "PENDING";
      mail.attempts = 0;
      mail.nextAttemptAt = Date.now();
      audit(db, u, "MAIL_RETRY", mail.id);
      persist();
      json(res, 202, { status: mail.status });
      return true;
    }
    return false;
  };
}
