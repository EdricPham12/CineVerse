import fs from "node:fs";
import { Pool } from "pg";
import { testMode } from "../config.js";
import { initialize } from "./seed.js";
import { concessions, vouchers } from "../features/booking/extras.js";

// Existing record bodies retain fields used by old tickets; relational columns enforce integrity.
const specs = [
  [
    "users",
    "users",
    "id",
    { email: (r) => r.email.toLowerCase(), role: (r) => r.role },
  ],
  ["movies", "movies", "id", {}],
  ["cinemas", "cinemas", "id", {}],
  ["rooms", "rooms", "id", { cinema_id: (r) => r.cinemaId }],
  [
    "roomSeats",
    "seats",
    "id",
    { room_id: (r) => r.roomId, label: (r) => r.label, type: (r) => r.type },
  ],
  [
    "showtimes",
    "showtimes",
    "id",
    {
      movie_id: (r) => r.movieId,
      room_id: (r) => r.roomId,
      start_at: (r) => r.startAt,
      base_price: (r) => r.basePrice,
    },
  ],
  ["concessions", "concessions", "id", { price: (r) => r.price }],
  ["vouchers", "vouchers", "code", {}],
  [
    "bookings",
    "orders",
    "id",
    {
      user_id: (r) => r.userId,
      movie_id: (r) => r.movieId,
      showtime_id: (r) => r.showtimeId,
      status: (r) => r.status,
      total: (r) => r.total,
      expires_at: (r) => r.expiresAt,
    },
  ],
  [
    "paymentAttempts",
    "payments",
    "ref",
    {
      order_id: (r) => r.bookingId,
      amount: (r) => r.amount,
      status: (r) => r.status,
    },
  ],
  [
    "otps",
    "otps",
    "id",
    {
      user_id: (r) => r.userId,
      purpose: (r) => r.purpose || "verify",
      expires_at: (r) => new Date(r.expiresAt),
    },
  ],
  [
    "sessions",
    "sessions",
    "id",
    { user_id: (r) => r.userId, expires_at: (r) => new Date(r.expiresAt) },
  ],
  [
    "notifications",
    "notifications",
    "id",
    { user_id: (r) => r.userId, movie_id: (r) => r.movieId || null },
  ],
  [
    "auditLogs",
    "audit_logs",
    "id",
    { user_id: (r) => r.userId || null, created_at: (r) => r.createdAt },
  ],
  [
    "idempotency",
    "idempotency",
    "id",
    { user_id: (r) => r.userId, order_id: (r) => r.bookingId },
  ],
  [
    "refunds",
    "refunds",
    "id",
    {
      order_id: (r) => r.bookingId,
      user_id: (r) => r.userId,
      amount: (r) => r.amount,
      status: (r) => r.status,
    },
  ],
  [
    "mailOutbox",
    "mail_outbox",
    "id",
    { order_id: (r) => r.bookingId, status: (r) => r.status },
  ],
];
export function normalize(db) {
  for (const [key] of specs) db[key] ||= [];
  db.ticketChecks ||= [];
  if (!db.cinemas.length)
    db.cinemas.push({ id: "cineverse-demo", name: "CineVerse · Rạp minh họa" });
  for (const show of db.showtimes) {
    show.roomId ||= show.room;
    if (!db.rooms.some((r) => r.id === show.roomId))
      db.rooms.push({
        id: show.roomId,
        name: show.room,
        cinemaId: db.cinemas[0].id,
      });
  }
  for (const room of db.rooms)
    if (!db.roomSeats.some((s) => s.roomId === room.id)) {
      for (let i = 0; i < 40; i++) {
        const label = `${"ABCDE"[Math.floor(i / 8)]}${(i % 8) + 1}`;
        db.roomSeats.push({
          id: `${room.id}:${label}`,
          roomId: room.id,
          label,
          row: Math.floor(i / 8),
          column: i % 8,
          type: i >= 32 ? "VIP" : "STANDARD",
          maintenance: false,
        });
      }
    }
  for (const o of db.otps) o.id ||= `${o.userId}:${o.purpose || "verify"}`;
  for (const o of db.idempotency)
    o.id ||= `${o.userId}:${o.bookingId}:${o.key}`;
  if (!db.concessions.length) db.concessions = structuredClone(concessions);
  if (!db.vouchers.length) db.vouchers = structuredClone(vouchers);
  for (const v of db.vouchers)
    if (!v.rules)
      v.rules = structuredClone(
        vouchers.find((x) => x.code === v.code)?.rules || {},
      );
  return db;
}
export async function migrate(pool) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(4031101)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    for (const version of ["001", "002"])
      if (
        !(
          await c.query(
            "SELECT version FROM schema_migrations WHERE version=$1",
            [version],
          )
        ).rowCount
      ) {
        await c.query(
          fs.readFileSync(
            new URL(
              version === "001" ? "./001-initial.sql" : "./002-operations.sql",
              import.meta.url,
            ),
            "utf8",
          ),
        );
        await c.query("INSERT INTO schema_migrations(version) VALUES($1)", [
          version,
        ]);
      }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function load(c) {
  const db = {};
  for (const [key, table] of specs)
    db[key] = (await c.query(`SELECT body FROM ${table} ORDER BY id`)).rows.map(
      (r) => r.body,
    );
  db.ticketChecks = (
    await c.query("SELECT body FROM ticket_checks ORDER BY id")
  ).rows.map((r) => r.body);
  return db;
}
export async function save(c, db, before = {}) {
  normalize(db);
  for (const [key, table, id, fields] of specs) {
    const old = new Map(
      (before[key] || []).map((r) => [r[id], JSON.stringify(r)]),
    );
    for (const row of db[key]) {
      if (old.get(row[id]) === JSON.stringify(row)) continue;
      const names = ["id", "body", ...Object.keys(fields)];
      const values = [
        row[id],
        JSON.stringify(row),
        ...Object.values(fields).map((fn) => fn(row)),
      ];
      await c.query(
        `INSERT INTO ${table}(${names.join(",")}) VALUES(${values.map((_, i) => "$" + (i + 1)).join(",")}) ON CONFLICT(id) DO UPDATE SET ${names
          .slice(1)
          .map((n) => `${n}=EXCLUDED.${n}`)
          .join(",")}`,
        values,
      );
    }
  }
  for (const key of ["otps", "sessions", "notifications"]) {
    const table = specs.find((s) => s[0] === key)[1];
    await c.query(`DELETE FROM ${table} WHERE NOT(id=ANY($1::text[]))`, [
      db[key].map((r) => r.id),
    ]);
  }
  // Release all changed/expired claims before allocating any replacements.
  await c.query("DELETE FROM seat_allocations WHERE expires_at <= now()");
  for (const b of db.bookings) {
    if (
      JSON.stringify((before.bookings || []).find((x) => x.id === b.id)) !==
      JSON.stringify(b)
    )
      await c.query("DELETE FROM seat_allocations WHERE order_id=$1", [b.id]);
  }
  // Rebuild only changed order projections, within the same transaction as the order.
  for (const b of db.bookings) {
    if (
      JSON.stringify((before.bookings || []).find((x) => x.id === b.id)) ===
      JSON.stringify(b)
    )
      continue;
    const show = db.showtimes.find((s) => s.id === b.showtimeId);
    await c.query("DELETE FROM seat_allocations WHERE order_id=$1", [b.id]);
    await c.query("DELETE FROM order_seats WHERE order_id=$1", [b.id]);
    await c.query("DELETE FROM order_snacks WHERE order_id=$1", [b.id]);
    for (const seat of b.seatIds) {
      const seatId = `${show.roomId}:${seat}`;
      await c.query(
        "INSERT INTO order_seats(order_id,seat_id,unit_price) VALUES($1,$2,$3)",
        [b.id, seatId, b.items?.find((i) => i.seat === seat)?.unitPrice || 0],
      );
      if (
        b.status === "CONFIRMED" ||
        (["PENDING", "AWAITING_PAYMENT"].includes(b.status) &&
          new Date(b.expiresAt) > Date.now())
      )
        await c.query(
          "INSERT INTO seat_allocations(showtime_id,seat_id,order_id,expires_at) VALUES($1,$2,$3,$4)",
          [
            show.id,
            seatId,
            b.id,
            b.status === "CONFIRMED" ? null : b.expiresAt,
          ],
        );
      if (b.status === "CONFIRMED")
        await c.query(
          "INSERT INTO tickets(code,order_id,seat_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [
            `${b.ticketCodePrefix || `TK-${b.id.slice(0, 8).toUpperCase()}`}-${seat}`,
            b.id,
            seatId,
          ],
        );
    }
    for (const snack of b.snackItems || [])
      await c.query(
        "INSERT INTO order_snacks(order_id,concession_id,quantity,unit_price) VALUES($1,$2,$3,$4)",
        [b.id, snack.id, snack.quantity, snack.unitPrice],
      );
  }
  for (const check of db.ticketChecks)
    await c.query(
      "INSERT INTO ticket_checks(id,body) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [check.code, JSON.stringify(check)],
    );
}
export async function createStore(injectedPool) {
  const file = process.env.DATA_FILE;
  if (!injectedPool && !process.env.DATABASE_URL && !(testMode && file))
    throw new Error(
      "Thiếu DATABASE_URL. Cài PostgreSQL, tạo database cineverse, cấu hình backend/.env rồi chạy npm run db:migrate và npm run db:import. Xem README.",
    );
  const pool =
    injectedPool ||
    (process.env.DATABASE_URL
      ? new Pool({
          connectionString: process.env.DATABASE_URL,
          connectionTimeoutMillis: 5000,
        })
      : null);
  if (pool) await migrate(pool);
  const state = normalize(
    pool
      ? await load(pool)
      : initialize(
          fs.existsSync(file)
            ? JSON.parse(fs.readFileSync(file, "utf8"))
            : null,
        ),
  );
  let queue = Promise.resolve();
  const store = {
    state,
    pool,
    dirty: false,
    effects: [],
    afterCommit(fn) {
      this.effects.push(fn);
    },
    markDirty() {
      this.dirty = true;
    },
    request(fn, res) {
      const run = queue.then(async () => {
        const c = pool ? await pool.connect() : null;
        const end = res.end.bind(res),
          head = res.writeHead.bind(res);
        let response, headers;
        let before,
          committed = false;
        res.writeHead = (...args) => {
          headers = args;
          return res;
        };
        res.end = (...args) => {
          response = args;
          return res;
        };
        try {
          if (c) {
            await c.query("BEGIN");
            await c.query("SELECT pg_advisory_xact_lock(4031102)");
            Object.assign(state, await load(c));
          }
          before = structuredClone(state);
          store.dirty = false;
          store.effects = [];
          let failure;
          try {
            await fn();
          } catch (e) {
            if (!e.status) throw e;
            failure = e;
          }
          if (store.dirty) {
            if (c) await save(c, state, before);
            else {
              normalize(state);
              const tmp = file + ".tmp";
              fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
              fs.renameSync(tmp, file);
            }
          }
          if (c) await c.query("COMMIT");
          committed = true;
          if (failure) throw failure;
          const effects = store.effects;
          store.effects = [];
          for (const effect of effects)
            setTimeout(
              () =>
                Promise.resolve(effect()).catch(() =>
                  console.error(
                    "Tác vụ sau giao dịch chưa hoàn tất; kiểm tra nhật ký.",
                  ),
                ),
              0,
            );
          if (headers) head(...headers);
          if (response) end(...response);
        } catch (e) {
          if (!committed) {
            if (c) await c.query("ROLLBACK");
            if (before) Object.assign(state, before);
          }
          throw e;
        } finally {
          res.end = end;
          res.writeHead = head;
          c?.release();
        }
      });
      queue = run.catch(() => {});
      return run;
    },
  };
  return store;
}
