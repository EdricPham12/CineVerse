import { test } from "node:test";
import assert from "node:assert/strict";
import { seatingService } from "./seats.js";
test("expired holds release seats and subsequent holds do not extend their deadline", () => {
  const db = {
    movies: [{ id: "movie", published: true }],
    roomSeats: [{ roomId: "room", label: "A1", type: "STANDARD" }],
    bookings: [
      {
        id: "expired",
        showtimeId: "show",
        userId: "old",
        seatIds: ["A1"],
        status: "PENDING",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      },
    ],
  };
  const service = seatingService(db, () => {});
  service.expire();
  assert.equal(db.bookings[0].status, "EXPIRED");
  assert.equal(service.statusFor("show", "A1"), "AVAILABLE");
  const show = {
    id: "show",
    movieId: "movie",
    roomId: "room",
    startAt: new Date(Date.now() + 600000).toISOString(),
    basePrice: 100000,
  };
  const held = service.hold({ id: "user" }, show, ["A1"]),
    deadline = held.expiresAt;
  assert.equal(service.hold({ id: "user" }, show, ["A1"]).expiresAt, deadline);
  assert.throws(() => service.hold({ id: "other" }, show, ["A1"]), /Ghế/);
});
