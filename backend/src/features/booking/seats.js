import crypto from "node:crypto";
import { error } from "../../security.js";
export const BOOKING_WINDOW_MS = 15 * 60 * 1000;

export function seatingService(db, persist) {
  const expired = (b) =>
    ["PENDING", "AWAITING_PAYMENT"].includes(b.status) &&
    new Date(b.expiresAt).getTime() <= Date.now();
  function expire() {
    let changed = false;
    for (const b of db.bookings)
      if (expired(b)) {
        b.status = "EXPIRED";
        changed = true;
      }
    if (changed) persist();
  }
  const layout = (show) =>
    db.roomSeats
      .filter((s) => s.roomId === show.roomId)
      .sort((a, b) => a.row - b.row || a.column - b.column);
  const price = (show, seat) =>
    Math.round(
      show.basePrice *
        (seat.type === "VIP" ? 1.4 : seat.type === "COUPLE" ? 2 : 1),
    );
  const owner = (showId, label) =>
    db.bookings.find(
      (b) =>
        b.showtimeId === showId &&
        b.seatIds.includes(label) &&
        (b.status === "CONFIRMED" ||
          (["PENDING", "AWAITING_PAYMENT"].includes(b.status) && !expired(b))),
    );
  function statusFor(showId, label, userId) {
    const b = owner(showId, label);
    return b?.status === "CONFIRMED"
      ? "SOLD"
      : b
        ? userId === b.userId && b.status === "PENDING"
          ? "HELD_BY_YOU"
          : "HELD"
        : "AVAILABLE";
  }
  function validate(show, ids, userId) {
    const movie = db.movies.find((m) => m.id === show?.movieId);
    const room = db.rooms?.find((r) => r.id === show?.roomId),
      cinema = db.cinemas?.find((c) => c.id === room?.cinemaId);
    if (
      !show ||
      show.active === false ||
      room?.active === false ||
      cinema?.active === false ||
      new Date(show.startAt) <= new Date() ||
      !movie?.published ||
      movie.comingSoon ||
      movie.salesOpen === false
    )
      throw error(409, "Phim hoặc suất chiếu chưa mở bán / đã hết hiệu lực");
    const seats = layout(show);
    if (
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 6 ||
      new Set(ids).size !== ids.length ||
      ids.some(
        (id) =>
          !seats.some(
            (s) => s.label === id && s.type !== "AISLE" && !s.maintenance,
          ),
      )
    )
      throw error(
        400,
        "Chọn 1–6 ghế hợp lệ, không gồm ghế bảo trì hoặc lối đi",
      );
    if (
      ids.some(
        (id) =>
          !["AVAILABLE", "HELD_BY_YOU"].includes(
            statusFor(show.id, id, userId),
          ),
      )
    )
      throw error(409, "Ghế đã được người khác chọn");
    return {
      ...show,
      seatPrices: Object.fromEntries(
        seats.map((s) => [s.label, price(show, s)]),
      ),
    };
  }
  function hold(user, show, ids) {
    expire();
    validate(show, ids, user.id);
    let b = db.bookings.find(
      (b) =>
        b.userId === user.id &&
        b.showtimeId === show.id &&
        b.status === "PENDING" &&
        !expired(b),
    );
    if (b) {
      b.seatIds = [...ids].sort();
      persist();
      return b;
    }
    b = {
      id: crypto.randomUUID(),
      userId: user.id,
      movieId: show.movieId,
      showtimeId: show.id,
      room: show.room,
      startAt: show.startAt,
      seatIds: [...ids].sort(),
      items: [],
      total: 0,
      status: "PENDING",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(
        Math.min(
          Date.now() + BOOKING_WINDOW_MS,
          new Date(show.startAt).getTime(),
        ),
      ).toISOString(),
    };
    db.bookings.push(b);
    persist();
    return b;
  }
  return { expire, expired, layout, price, statusFor, validate, hold };
}
