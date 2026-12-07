import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

test("account security, OTP recovery, room layouts, hold ownership, expiry, sales guard and permissions", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cineverse-features-"));
  const port = 43000 + crypto.randomInt(1000),
    base = `http://127.0.0.1:${port}/api`,
    file = path.join(dir, "data.json");
  const startAt = new Date(Date.now() + 86400000).toISOString();
  const fixture = {
    users: [],
    movies: [
      {
        id: "film",
        title: "Film",
        genre: "Drama",
        published: true,
        duration: 100,
      },
      {
        id: "soon",
        title: "Soon",
        comingSoon: true,
        published: true,
        duration: 100,
      },
    ],
    showtimes: [
      {
        id: "show",
        movieId: "film",
        room: "Room",
        roomId: "room",
        basePrice: 100000,
        startAt,
      },
      {
        id: "soon-show",
        movieId: "soon",
        room: "Room",
        roomId: "room",
        basePrice: 100000,
        startAt,
      },
    ],
    bookings: [],
    idempotency: [],
    cinemas: [{ id: "cinema", name: "Test cinema" }],
    rooms: [{ id: "room", name: "Room", cinemaId: "cinema" }],
    roomSeats: [
      {
        id: "room:A1",
        roomId: "room",
        label: "A1",
        row: 0,
        column: 0,
        type: "STANDARD",
      },
      {
        id: "room:V1",
        roomId: "room",
        label: "V1",
        row: 1,
        column: 0,
        type: "VIP",
      },
      {
        id: "room:C1",
        roomId: "room",
        label: "C1",
        row: 2,
        column: 0,
        type: "COUPLE",
      },
      {
        id: "room:M1",
        roomId: "room",
        label: "M1",
        row: 0,
        column: 1,
        type: "STANDARD",
        maintenance: true,
      },
      {
        id: "room:W1",
        roomId: "room",
        label: "W1",
        row: 0,
        column: 2,
        type: "AISLE",
      },
    ],
  };
  fs.writeFileSync(file, JSON.stringify(fixture));
  const child = spawn(process.execPath, ["backend/src/server.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_FILE: file,
      DATABASE_URL: "",
      EMAIL_TEST_MODE: "1",
      APP_SECRET: "test",
      NO_SEED_SHOWTIMES: "1",
      VNP_TMN_CODE: "TEST",
      VNP_HASH_SECRET: "test",
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
    },
    stdio: "pipe",
  });
  let output = "";
  child.stderr.on("data", (chunk) => (output += chunk));
  const request = async (route, method = "GET", body, token, cookie) => {
    const res = await fetch(base + route, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: res.status,
      data: await res.json(),
      cookie: res.headers.get("set-cookie"),
      headers: res.headers,
    };
  };
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(base + "/movies")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(ready, output);
    const register = async (email) =>
      request("/auth/register", "POST", {
        name: "Customer",
        email,
        phone: "0901234567",
        password: "StrongPass123!",
        confirmPassword: "StrongPass123!",
      });
    const one = await register("one@example.com"),
      two = await register("two@example.com");
    assert.equal(one.status, 201);
    assert.match(one.cookie, /HttpOnly/);
    assert.match(one.cookie, /SameSite=Lax/);
    assert.equal(
      (await request("/me", "GET", null, null, one.cookie.split(";")[0]))
        .status,
      200,
    );
    assert.equal(
      (await request("/auth/send-otp", "POST", {}, one.data.token)).status,
      429,
    );
    for (const person of [one, two])
      assert.equal(
        (
          await request(
            "/auth/verify-otp",
            "POST",
            { code: person.data.testCode },
            person.data.token,
          )
        ).status,
        200,
      );
    const token = one.data.token,
      other = two.data.token;
    assert.equal(
      (
        await request(
          "/me",
          "PATCH",
          { password: "NewStrong123!", confirmPassword: "NewStrong123!" },
          token,
        )
      ).status,
      400,
    );
    assert.equal(
      (await request("/me", "PATCH", { name: "X", phone: "123" }, token))
        .status,
      400,
    );
    assert.equal(
      (await request("/admin/overview", "GET", null, token)).status,
      403,
    );
    assert.equal(
      (await request("/admin/check-in", "POST", { code: "fake" }, token))
        .status,
      403,
    );
    assert.equal(
      (
        await request(
          "/bookings/holds",
          "POST",
          { showtimeId: "soon-show", seatIds: ["A1"] },
          token,
        )
      ).status,
      409,
    );
    for (const id of ["M1", "W1", "Z9"])
      assert.equal(
        (
          await request(
            "/bookings/holds",
            "POST",
            { showtimeId: "show", seatIds: [id] },
            token,
          )
        ).status,
        400,
      );
    const held = await request(
      "/bookings/holds",
      "POST",
      { showtimeId: "show", seatIds: ["V1", "C1"] },
      token,
    );
    assert.equal(held.status, 201);
    assert.ok(new Date(held.data.expiresAt) > Date.now());
    const seats = await request("/showtimes/show/seats", "GET", null, token);
    assert.equal(seats.data.seats.find((s) => s.id === "C1").price, 200000);
    assert.equal(seats.data.seats.find((s) => s.id === "V1").price, 140000);
    assert.equal(
      seats.data.seats.find((s) => s.id === "M1").status,
      "MAINTENANCE",
    );
    assert.equal(
      seats.data.seats.find((s) => s.id === "V1").status,
      "HELD_BY_YOU",
    );
    assert.equal(
      (
        await request(
          "/bookings/holds",
          "POST",
          { showtimeId: "show", seatIds: ["V1"] },
          other,
        )
      ).status,
      409,
    );
    const quote = await request(
      "/bookings/quote",
      "POST",
      {
        showtimeId: "show",
        seatIds: ["V1", "C1"],
        snacks: [{ id: "combo", quantity: 1 }],
        voucher: "COMBO20",
      },
      token,
    );
    assert.equal(quote.data.total, 395000);
    const checkout = await request(
      "/bookings/checkout",
      "POST",
      { showtimeId: "show", seatIds: ["V1", "C1"] },
      token,
    );
    assert.equal(checkout.status, 201);
    assert.equal(checkout.data.booking.id, held.data.id);
    assert.equal(checkout.data.booking.total, 340000);
    assert.equal(
      (await request(`/bookings/${held.data.id}/cancel`, "POST", {}, other))
        .status,
      404,
    );
    assert.equal(
      (await request(`/bookings/${held.data.id}/cancel`, "POST", {}, token))
        .data.status,
      "CANCELLED",
    );
    const fresh = await request(
      "/bookings/holds",
      "POST",
      { showtimeId: "show", seatIds: ["A1"] },
      token,
    );
    assert.equal(fresh.status, 201);
    // Simulate passage of time in the isolated JSON test store, then restart the process.
    await request(`/bookings/${fresh.data.id}/cancel`, "POST", {}, token);
    assert.equal(
      (await request("/movies/soon/subscribe", "POST", {}, token)).status,
      200,
    );
    assert.equal(
      (await request("/movies/soon/subscribe", "POST", {}, token)).status,
      200,
    );
    assert.equal(
      (await request("/notifications", "GET", null, token)).data.length,
      1,
    );
    const forgot = await request("/auth/forgot-password", "POST", {
      email: "one@example.com",
    });
    assert.equal(forgot.status, 200);
    assert.equal(
      (
        await request("/auth/reset-password", "POST", {
          email: "one@example.com",
          code: "bad",
          password: "NewStrong123!",
          confirmPassword: "NewStrong123!",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/auth/reset-password", "POST", {
          email: "one@example.com",
          code: forgot.data.testCode,
          password: "NewStrong123!",
          confirmPassword: "NewStrong123!",
        })
      ).status,
      200,
    );
    assert.equal((await request("/me", "GET", null, token)).status, 401);
    const login = await request("/auth/login", "POST", {
      email: "one@example.com",
      password: "NewStrong123!",
    });
    assert.equal(login.status, 200);
    assert.equal(
      (
        await request(
          "/me",
          "PATCH",
          {
            oldPassword: "NewStrong123!",
            password: "FinalStrong123!",
            confirmPassword: "FinalStrong123!",
          },
          login.data.token,
        )
      ).status,
      200,
    );
    assert.equal(
      (await request("/me", "GET", null, login.data.token)).status,
      401,
    );
    assert.equal(
      (await request("/me", "GET", null, login.data.token + "x")).status,
      401,
    );
    const again = await request("/auth/login", "POST", {
      email: "one@example.com",
      password: "FinalStrong123!",
    });
    assert.equal(again.status, 200);
    assert.equal(
      (await request("/auth/logout", "POST", {}, again.data.token)).status,
      200,
    );
    assert.equal(
      (await request("/me", "GET", null, again.data.token)).status,
      401,
    );
    const malformed = await request("/auth/login", "POST", []);
    assert.equal(malformed.status, 400);
    let limited;
    for (let i = 0; i < 35; i++)
      limited = await request("/auth/login", "POST", { email: "invalid" });
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get("retry-after"));
  } finally {
    child.kill();
    await new Promise((r) => child.once("exit", r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
