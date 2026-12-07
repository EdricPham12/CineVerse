import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { migrate, normalize, save, load, createStore } from "./store.js";

test("PostgreSQL schema/import preserves source and enforces foreign keys and unique seats", async () => {
  const pg = new PGlite();
  const client = {
    query: async (sql, args) => {
      if (sql.includes("pg_advisory_xact_lock")) return { rows: [] };
      if (
        !args?.length &&
        (sql.includes("CREATE TABLE users") ||
          sql.includes("CREATE TABLE refunds"))
      )
        return pg.exec(sql);
      const result = await pg.query(sql, args);
      return { ...result, rowCount: result.rows.length };
    },
    release() {},
  };
  const pool = { connect: async () => client, query: client.query };
  try {
    await migrate(pool);
    await migrate(pool);
    const raw = fs.readFileSync(
      new URL("../../../data.json", import.meta.url),
      "utf8",
    );
    const db = normalize(JSON.parse(raw));
    await client.query("BEGIN");
    await save(client, db);
    await client.query("COMMIT");
    const imported = await load(client);
    for (const key of ["users", "movies", "bookings", "showtimes"])
      assert.deepEqual(
        imported[key].map((r) => r.id).sort(),
        db[key].map((r) => r.id).sort(),
      );
    assert.equal(
      fs.readFileSync(new URL("../../../data.json", import.meta.url), "utf8"),
      raw,
    );
    const show = imported.showtimes[0],
      seat = `${show.roomId}:A1`;
    db.users.push({
      id: "test-user",
      email: "test@example.com",
      role: "CUSTOMER",
      name: "Test",
    });
    db.bookings.push({
      id: "one",
      userId: "test-user",
      movieId: show.movieId,
      showtimeId: show.id,
      seatIds: ["A1"],
      items: [{ seat: "A1", unitPrice: 85000 }],
      total: 85000,
      status: "CONFIRMED",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    await client.query("BEGIN");
    await save(client, db, imported);
    await client.query("COMMIT");
    assert.equal((await client.query("SELECT * FROM tickets")).rows.length, 1);
    await assert.rejects(
      () =>
        client.query(
          "INSERT INTO seat_allocations(showtime_id,seat_id,order_id) VALUES($1,$2,$3)",
          [show.id, seat, "one"],
        ),
      /duplicate key/,
    );
    await assert.rejects(
      () =>
        client.query(
          "INSERT INTO seats(id,body,room_id,label,type) VALUES($1,$2,$3,$4,$5)",
          ["bad", "{}", "missing", "Z1", "STANDARD"],
        ),
      /foreign key/,
    );
    await assert.rejects(
      () =>
        client.query(
          "INSERT INTO users(id,body,email,role) VALUES($1,$2,$3,$4)",
          ["bad", "{}", "bad@example.com", "ROOT"],
        ),
      /check constraint/,
    );
    const store = await createStore(pool);
    let delivered = false;
    const response = {
      writeHead() {},
      end() {
        delivered = true;
      },
    };
    await assert.rejects(
      () =>
        store.request(async () => {
          store.state.bookings.push({
            ...store.state.bookings.find((b) => b.id === "one"),
            id: "duplicate",
          });
          store.markDirty();
          response.writeHead(201);
          response.end("must not be delivered");
        }, response),
      /duplicate key/,
    );
    assert.equal(
      delivered,
      false,
      "Do not return success before transaction commit",
    );
    assert.equal(
      (
        await client.query(
          "SELECT count(*) AS count FROM orders WHERE id='duplicate'",
        )
      ).rows[0].count,
      0,
    );
    assert.ok(
      !store.state.bookings.some((b) => b.id === "duplicate"),
      "In-memory changes must also roll back",
    );
    await assert.rejects(
      () =>
        client.query(
          "INSERT INTO payments(id,body,order_id,amount,status) VALUES($1,$2,$3,$4,$5)",
          ["bad", "{}", "one", -1, "PENDING"],
        ),
      /check constraint/,
    );
  } finally {
    await pg.close();
  }
});
