import { error } from "../../security.js";
import { audit } from "./catalog.js";
export function staffRoutes(db, persist, accounts, view) {
  const scope = (u, b) =>
    u.role === "ADMIN" ||
    !u.cinemaIds?.length ||
    u.cinemaIds.includes(
      db.rooms.find(
        (r) => r.id === db.showtimes.find((s) => s.id === b.showtimeId)?.roomId,
      )?.cinemaId,
    );
  const usable = (b) => {
    const end =
      Date.parse(b.startAt) +
      ((db.movies.find((m) => m.id === b.movieId)?.duration || 0) + 30) * 60000;
    if (Date.now() < Date.parse(b.startAt) - 60 * 60000 || Date.now() > end)
      throw error(
        409,
        Date.now() > end
          ? "Vé đã hết hạn sử dụng sau khung giờ của suất chiếu"
          : "Vé chưa đến khung giờ kiểm vé: nhận từ 60 phút trước suất chiếu",
      );
    notRefunding(b);
  };
  const notRefunding = (b) => {
    if (
      db.refunds.some(
        (r) =>
          r.bookingId === b.id &&
          ["CREATED", "SUBMITTING", "UNKNOWN"].includes(r.status),
      )
    )
      throw error(409, "Đơn đang chờ hoàn tiền hoặc đối soát");
  };
  return async (req, res, p, method, read, json) => {
    if (!p.startsWith("/api/staff/") && p !== "/api/admin/check-in")
      return false;
    const u = accounts.staff(req);
    if (method === "GET" && p === "/api/staff/history") {
      json(
        res,
        200,
        db.ticketChecks
          .filter((t) => u.role === "ADMIN" || t.staffId === u.id)
          .slice()
          .reverse()
          .map((check) => {
            const b = db.bookings.find((b) => b.id === check.bookingId);
            const ticket =
              b && view(b).tickets.find((t) => t.code === check.code);
            return {
              ...check,
              movie: db.movies.find((m) => m.id === b?.movieId)?.title,
              seat: ticket?.seat,
              room: b?.room,
              showtime: b?.startAt,
            };
          }),
      );
      return true;
    }
    if (method === "GET" && p === "/api/staff/showtimes") {
      json(
        res,
        200,
        db.showtimes
          .filter((s) => scope(u, { showtimeId: s.id }))
          .map((s) => ({
            ...s,
            movie: db.movies.find((m) => m.id === s.movieId)?.title,
          })),
      );
      return true;
    }
    if (method === "GET" && p === "/api/staff/orders") {
      const url = new URL(req.url, "http://localhost"),
        query = (url.searchParams.get("q") || "").toLowerCase(),
        rows = db.bookings.filter(
          (b) =>
            scope(u, b) &&
            (!query
              ? new Date(b.startAt).toLocaleDateString("en-CA") ===
                new Date().toLocaleDateString("en-CA")
              : [
                  b.id,
                  b.customer?.email,
                  b.customer?.phone,
                  ...view(b).tickets.map((t) => t.code),
                ].some((v) => String(v).toLowerCase().includes(query))),
        );
      json(res, 200, rows.slice(0, 100).map(view));
      return true;
    }
    if (
      method === "POST" &&
      (p === "/api/admin/check-in" || p === "/api/staff/check-in")
    ) {
      const v = await read(req),
        code = String(v.code || "")
          .trim()
          .toUpperCase(),
        b = db.bookings.find(
          (b) =>
            b.status === "CONFIRMED" &&
            view(b).tickets.some((t) => t.code === code),
        );
      if (!b || !scope(u, b))
        throw error(404, "Không tìm thấy vé hợp lệ trong phạm vi được giao");
      usable(b);
      if (db.ticketChecks.some((t) => t.code === code))
        throw error(409, "Vé đã được sử dụng");
      const check = {
        code,
        usedAt: new Date().toISOString(),
        staffId: u.id,
        bookingId: b.id,
      };
      db.ticketChecks.push(check);
      audit(db, u, "TICKET_CHECK_IN", code);
      persist();
      json(res, 200, {
        ...check,
        movie: db.movies.find((m) => m.id === b.movieId)?.title,
        seat: view(b).tickets.find((t) => t.code === code).seat,
        showtime: b.startAt,
        room: b.room,
      });
      return true;
    }
    const deliver = p.match(/^\/api\/staff\/orders\/([^/]+)\/deliver-snacks$/);
    if (method === "POST" && deliver) {
      const b = db.bookings.find(
        (b) => b.id === deliver[1] && b.status === "CONFIRMED",
      );
      if (!b || !scope(u, b))
        throw error(404, "Không tìm thấy đơn hợp lệ trong phạm vi được giao");
      notRefunding(b);
      if (!b.snackItems?.length) throw error(400, "Đơn không có bắp nước");
      if (b.snacksDeliveredAt) throw error(409, "Bắp nước đã được giao");
      b.snacksDeliveredAt = new Date().toISOString();
      b.snacksDeliveredBy = u.id;
      audit(db, u, "SNACKS_DELIVERED", b.id);
      persist();
      json(res, 200, view(b));
      return true;
    }
    throw error(404, "Không tìm thấy chức năng nhân viên");
  };
}
