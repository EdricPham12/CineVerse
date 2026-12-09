import { paymentManagement } from "./features/payment/management.js";
import { operationsRoutes } from "./features/operations/admin.js";
import { ticketService, ticketCode } from "./features/tickets/service.js";
import { staffRoutes } from "./features/operations/staff.js";
import { vnpDate } from "./features/payment/vnpay.js";
import { sandboxOnly } from "./features/payment/gateway.js";
import crypto from "node:crypto";
import QRCode from "qrcode";
import bwipjs from "bwip-js";
import { catalogRoutes } from "./features/operations/catalog.js";
import { accountService } from "./features/auth/routes.js";
import { publicExtras, priceOrder } from "./features/booking/extras.js";

import { error } from "./security.js";
import { paymentService } from "./features/payment/service.js";
import { seatingService, BOOKING_WINDOW_MS } from "./features/booking/seats.js";
import { createStore } from "./database/store.js";
const store = await createStore();
const db = store.state;
const persist = () => store.markDirty();

let lock = Promise.resolve();
const serial = (fn) => {
  const next = lock.then(fn, fn);
  lock = next.catch(() => {});
  return next;
};
const accounts = accountService(db, persist);
const { auth, admin } = accounts;
const catalogRoute = catalogRoutes(db, persist, accounts);
const publicMovie = (m) => ({
  id: m.id,
  title: m.title,
  genre: m.genre,
  duration: m.duration,
  durationVerified: m.durationVerified !== false,
  rating: m.rating,
  ratingVerified: m.ratingVerified !== false,
  description: m.description,
  color: m.color,
  poster: m.poster || "",
  comingSoon: m.comingSoon === true,
  director: m.director || null,
  cast: m.cast || [],
  country: m.country || null,
  releaseDate: m.releaseDate || null,
  backdrop: m.backdrop || null,
  trailer: /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(m.trailer || "")
    ? m.trailer
    : null,
  salesOpen: m.published && !m.comingSoon && m.salesOpen !== false,
  bookingCount: db.bookings
    .filter((b) => b.movieId === m.id && b.status === "CONFIRMED")
    .reduce((n, b) => n + b.seatIds.length, 0),
});
const bookingView = (b) => ({
  ...b,
  serverTime: Date.now(),
  movie: publicMovie(db.movies.find((m) => m.id === b.movieId)),
  cinema:
    db.cinemas.find(
      (c) =>
        c.id ===
        db.rooms.find(
          (r) =>
            r.id === db.showtimes.find((s) => s.id === b.showtimeId)?.roomId,
        )?.cinemaId,
    )?.name || null,
  emailStatus: db.mailOutbox
    .filter((m) => m.bookingId === b.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((m) => ({ id: m.id, status: m.status, error: m.error, kind: m.kind })),
  tickets:
    b.status === "CONFIRMED"
      ? b.seatIds.map((seat) => {
          const code = ticketCode(b, seat);
          return {
            code,
            seat,
            usedAt:
              db.ticketChecks.find((x) => x.code === code)?.usedAt || null,
          };
        })
      : [],
});
const seating = seatingService(db, persist);
const { expire, expired, statusFor } = seating;
const { configured, paymentUrlFor, paymentResult } = paymentService(
  db,
  persist,
  serial,
  expired,
);
const paymentOps = paymentManagement(
  db,
  persist,
  accounts,
  store,
  { paymentResult },
  bookingView,
);
const tickets = ticketService(db, persist, accounts, store);
const staffRoute = staffRoutes(db, persist, accounts, bookingView);
const operationsRoute = operationsRoutes(db, persist, accounts, bookingView);
export const json = (res, status, data) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
};
const read = async (req) => {
  let raw = "";
  for await (const part of req) {
    raw += part;
    if (Buffer.byteLength(raw) > 50000) throw error(413, "Dữ liệu quá lớn");
  }
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw error(400, "Dữ liệu JSON phải là một đối tượng");
    return value;
  } catch {
    throw error(400, "JSON không hợp lệ");
  }
};
export const route = async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  const method = req.method;
  expire();
  if (await accounts.route(req, res, p, method, read, json)) return;
  if (await catalogRoute(req, res, p, method, read, json)) return;
  if (await paymentOps.route(req, res, p, method, read, json)) return;
  if (await tickets.route(req, res, p, method, read, json)) return;
  if (await staffRoute(req, res, p, method, read, json)) return;
  if (await operationsRoute(req, res, p, method, read, json)) return;
  if (method === "GET" && p === "/api/config")
    return json(res, 200, {
      vnpay: configured(),
      email: !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD),
    });
  if (method === "GET" && p === "/api/extras") {
    let userId;
    try {
      userId = auth(req).id;
    } catch {}
    return json(res, 200, publicExtras(db, userId));
  }
  const qrMatch = p.match(/^\/api\/tickets\/([^/]+)\/qr$/);
  if (method === "GET" && qrMatch) {
    const u = auth(req),
      code = qrMatch[1],
      b = db.bookings.find(
        (x) =>
          x.userId === u.id &&
          bookingView(x).tickets.some((t) => t.code === code),
      );
    if (!b) throw error(404, "Không tìm thấy vé");
    const svg = await QRCode.toString(code, {
      type: "svg",
      margin: 2,
      width: 220,
      color: { dark: "#171c29", light: "#ffffffff" },
    });
    res.writeHead(200, {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "no-store",
    });
    return res.end(svg);
  }
  const barcodeMatch = p.match(/^\/api\/tickets\/([^/]+)\/barcode$/);
  if (method === "GET" && barcodeMatch) {
    const u = auth(req),
      code = barcodeMatch[1],
      b = db.bookings.find(
        (x) =>
          x.userId === u.id &&
          bookingView(x).tickets.some((t) => t.code === code),
      );
    if (!b) throw error(404, "Không tìm thấy vé");
    const png = await bwipjs.toBuffer({
      bcid: "code128",
      text: code,
      scale: 3,
      height: 14,
      includetext: false,
      paddingwidth: 12,
      paddingheight: 10,
      backgroundcolor: "FFFFFF",
    });
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
    });
    return res.end(png);
  }
  if (method === "GET" && p === "/api/payment/vnpay-ipn") {
    const result = await paymentResult(Object.fromEntries(url.searchParams));
    return json(res, 200, { RspCode: result.code, Message: result.message });
  }
  if (method === "GET" && p === "/api/payment/vnpay-return") {
    // Return chỉ được cập nhật khi chính bộ xử lý callback đã kiểm chữ ký/merchant/số tiền.
    // Dùng chung transaction và idempotency với IPN, không tin trạng thái từ frontend.
    const result = await paymentResult(
      Object.fromEntries(url.searchParams),
      false,
      "RETURN",
    );
    res.writeHead(302, {
      Location: `/?payment=${encodeURIComponent(result.code)}&booking=${encodeURIComponent(result.bookingId || "")}`,
    });
    return res.end();
  }
  if (method === "POST" && p === "/api/bookings/quote") {
    auth(req);
    const v = await read(req);
    const show = db.showtimes.find((x) => x.id === v.showtimeId);
    expire();
    const pricedShow = seating.validate(show, v.seatIds, auth(req).id);
    return json(
      res,
      200,
      priceOrder(pricedShow, v.seatIds, v.snacks, v.voucher, {
        ...db,
        userId: auth(req).id,
      }),
    );
  }
  if (method === "POST" && p === "/api/bookings/checkout")
    return serial(async () => {
      const u = auth(req);
      if (!u.verified)
        throw error(403, "Vui lòng xác minh email trước khi đặt vé");
      if (!configured())
        throw error(503, "VNPay chưa được cấu hình trong .env");
      sandboxOnly();
      const v = await read(req);
      expire();
      const s = db.showtimes.find((x) => x.id === v.showtimeId),
        ids = v.seatIds;
      const pricedShow = seating.validate(s, ids, u.id);
      const pricing = priceOrder(pricedShow, ids, v.snacks, v.voucher, {
        ...db,
        userId: u.id,
      });
      if (pricing.total < 5000 || pricing.total > 1000000000)
        throw error(
          400,
          "Tổng thanh toán VNPay cần từ 5.000 ₫ đến 1.000.000.000 ₫. Vui lòng điều chỉnh đơn hoặc voucher.",
        );
      const held = db.bookings.find(
        (b) =>
          b.userId === u.id &&
          b.showtimeId === s.id &&
          b.status === "PENDING" &&
          !expired(b),
      );
      const now = new Date(),
        expiry = new Date(
          Math.min(
            now.getTime() + BOOKING_WINDOW_MS,
            new Date(s.startAt).getTime(),
          ),
        );
      const ref = crypto.randomBytes(12).toString("hex");
      const b = {
        id: held?.id || crypto.randomUUID(),
        userId: u.id,
        movieId: s.movieId,
        showtimeId: s.id,
        customer: { name: u.name, email: u.email, phone: u.phone || "" },
        room: s.room,
        startAt: s.startAt,
        seatIds: [...ids].sort(),
        ...pricing,
        extrasReserved: true,
        ticketCodePrefix: `TK-${crypto.randomBytes(10).toString("hex").toUpperCase()}`,
        status: "AWAITING_PAYMENT",
        createdAt: now.toISOString(),
        expiresAt: expiry.toISOString(),
      };
      if (held) Object.assign(held, b);
      else db.bookings.push(b);
      db.paymentAttempts.push({
        ref,
        bookingId: b.id,
        amount: b.total,
        status: "PENDING",
        createDate: vnpDate(now),
      });
      persist();
      return json(res, 201, {
        booking: bookingView(b),
        paymentUrl: paymentUrlFor(b, ref, req),
      });
    });
  if (method === "POST" && p === "/api/bookings/holds") {
    const u = auth(req);
    if (!u.verified)
      throw error(403, "Vui lòng xác minh email trước khi giữ ghế");
    const v = await read(req),
      show = db.showtimes.find((s) => s.id === v.showtimeId);
    return json(res, 201, bookingView(seating.hold(u, show, v.seatIds)));
  }
  if (method === "POST" && /^\/api\/movies\/[^/]+\/subscribe$/.test(p)) {
    const u = auth(req),
      movieId = p.split("/")[3],
      m = db.movies.find((m) => m.id === movieId && m.published);
    if (!m?.comingSoon)
      throw error(400, "Chỉ đăng ký thông báo cho phim sắp chiếu");
    if (
      !db.notifications.some((n) => n.userId === u.id && n.movieId === movieId)
    ) {
      db.notifications.push({
        id: crypto.randomUUID(),
        userId: u.id,
        movieId,
        kind: "MOVIE_RELEASE",
        status: "SUBSCRIBED",
        createdAt: new Date().toISOString(),
      });
      persist();
    }
    return json(res, 200, {
      message: "Đã đăng ký nhận thông báo trong tài khoản",
    });
  }
  if (method === "GET" && p === "/api/notifications") {
    const u = auth(req);
    return json(
      res,
      200,
      db.notifications.filter((n) => n.userId === u.id),
    );
  }
  if (method === "GET" && p === "/api/movies")
    return json(
      res,
      200,
      db.movies.filter((m) => m.published).map(publicMovie),
    );
  if (method === "GET" && p === "/api/showtimes")
    return json(
      res,
      200,
      db.showtimes
        .filter(
          (s) =>
            s.movieId === url.searchParams.get("movieId") &&
            s.active !== false &&
            db.movies.some(
              (m) =>
                m.id === s.movieId &&
                m.published &&
                !m.comingSoon &&
                m.salesOpen !== false,
            ) &&
            new Date(s.startAt) > new Date(),
        )
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
        .map((s) => ({
          ...s,
          cinema:
            db.cinemas.find(
              (c) => c.id === db.rooms.find((r) => r.id === s.roomId)?.cinemaId,
            )?.name || null,
          available: seating
            .layout(s)
            .filter(
              (seat) =>
                !seat.maintenance &&
                seat.type !== "AISLE" &&
                statusFor(s.id, seat.label) === "AVAILABLE",
            ).length,
        })),
    );
  const seatPath = p.match(/^\/api\/showtimes\/([^/]+)\/seats$/);
  if (method === "GET" && seatPath) {
    const show = db.showtimes.find((s) => s.id === seatPath[1]);
    if (!show) throw error(404, "Không tìm thấy suất chiếu");
    expire();
    return json(res, 200, {
      serverTime: Date.now(),
      holdMinutes: BOOKING_WINDOW_MS / 60000,
      showtime: show,
      hold: (() => {
        let u;
        try {
          u = auth(req);
        } catch {}
        return (
          db.bookings.find(
            (b) =>
              b.userId === u?.id &&
              b.showtimeId === show.id &&
              b.status === "PENDING" &&
              !expired(b),
          ) || null
        );
      })(),
      seats: seating.layout(show).map((seat) => {
        let userId;
        try {
          userId = auth(req).id;
        } catch {}
        return {
          id: seat.label,
          row: seat.row,
          column: seat.column,
          type: seat.type,
          status: seat.maintenance
            ? "MAINTENANCE"
            : seat.type === "AISLE"
              ? "AISLE"
              : statusFor(show.id, seat.label, userId),
          price: seating.price(show, seat),
        };
      }),
    });
  }
  if (method === "GET" && p === "/api/bookings") {
    const u = auth(req);
    expire();
    return json(
      res,
      200,
      db.bookings
        .filter((b) => b.userId === u.id)
        .sort(
          (a, b) =>
            (Date.parse(b.createdAt) || Date.parse(b.confirmedAt) || 0) -
              (Date.parse(a.createdAt) || Date.parse(a.confirmedAt) || 0) ||
            b.id.localeCompare(a.id),
        )
        .map(bookingView),
    );
  }
  const paymentLink = p.match(/^\/api\/bookings\/([^/]+)\/payment-url$/);
  if (method === "GET" && paymentLink) {
    const u = auth(req);
    const b = db.bookings.find(
      (x) => x.id === paymentLink[1] && x.userId === u.id,
    );
    if (!b) throw error(404, "Không tìm thấy đơn đặt vé");
    expire();
    if (b.status !== "AWAITING_PAYMENT" || !configured())
      throw error(409, "Đơn không còn chờ thanh toán");
    const attempt = db.paymentAttempts.find(
      (a) => a.bookingId === b.id && a.status === "PENDING",
    );
    if (!attempt) throw error(409, "Giao dịch không còn hiệu lực");
    return json(res, 200, { paymentUrl: paymentUrlFor(b, attempt.ref, req) });
  }
  const match = p.match(/^\/api\/bookings\/([^/]+)(?:\/(confirm|cancel))?$/);
  if (match) {
    const u = auth(req),
      b = db.bookings.find((x) => x.id === match[1]);
    if (!b || b.userId !== u.id) throw error(404, "Không tìm thấy đơn đặt vé");
    if (method === "GET" && !match[2]) {
      expire();
      return json(res, 200, bookingView(b));
    }
    if (method === "POST" && match[2])
      return serial(async () => {
        const body = await read(req);
        if (Object.keys(body).length)
          throw error(
            400,
            "Yêu cầu không nhận dữ liệu thanh toán từ trình duyệt",
          );
        expire();
        if (match[2] === "cancel") {
          if (!["PENDING", "AWAITING_PAYMENT"].includes(b.status))
            throw error(409, "Chỉ có thể hủy đơn chưa thanh toán");
          b.status = "CANCELLED";
          persist();
          return json(res, 200, bookingView(b));
        }
        throw error(410, "VNPay confirmation required");
      });
  }
  if (method === "GET" && p === "/api/admin/overview") {
    admin(req);
    return json(res, 200, {
      movies: db.movies,
      showtimes: db.showtimes,
      bookings: db.bookings.length,
    });
  }
  throw error(404, "Không tìm thấy đường dẫn");
};

export async function maintenance() {
  expire();
  await tickets.deliver();
  const sessions = db.sessions.filter((s) => s.expiresAt > Date.now()),
    otps = db.otps.filter((o) => o.expiresAt > Date.now());
  if (
    sessions.length !== db.sessions.length ||
    otps.length !== db.otps.length
  ) {
    db.sessions = sessions;
    db.otps = otps;
    persist();
  }
}
export { store };
