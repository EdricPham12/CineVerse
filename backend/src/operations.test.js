import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { Pool } from "pg";
import { unzipSync, strFromU8 } from "fflate";
import readExcel from "read-excel-file/node";
import { PNG } from "pngjs";
import {
  RGBLuminanceSource,
  BinaryBitmap,
  HybridBinarizer,
  MultiFormatReader,
  DecodeHintType,
  BarcodeFormat,
} from "@zxing/library";
import "./config.js";
import { migrate, normalize, save } from "./database/store.js";
import { initialize } from "./database/seed.js";
import { passwordHash } from "./security.js";
import { vnpHash } from "./features/payment/vnpay.js";
import { staffRoutes } from "./features/operations/staff.js";

test("staff may hand over paid snacks before check-in opens", async () => {
  const booking = {
    id: "early-order",
    status: "CONFIRMED",
    startAt: new Date(Date.now() + 3 * 3600000).toISOString(),
    movieId: "movie",
    snackItems: [{ id: "snack", quantity: 1 }],
  };
  const db = {
    bookings: [booking],
    movies: [{ id: "movie", duration: 120 }],
    refunds: [],
    ticketChecks: [],
    auditLogs: [],
  };
  const route = staffRoutes(
    db,
    () => {},
    { staff: () => ({ id: "staff", role: "STAFF", cinemaIds: [] }) },
    (order) => ({ ...order, tickets: [{ code: "TICKET", seat: "A1" }] }),
  );
  const send = (path, method, body = {}) => {
    let status;
    return route(
      { url: path },
      {},
      path,
      method,
      async () => body,
      (_, code) => (status = code),
    ).then(() => status);
  };
  await assert.rejects(
    send("/api/staff/check-in", "POST", { code: "TICKET" }),
    (e) => e.status === 409 && e.message.includes("60 phút"),
  );
  assert.equal(
    await send("/api/staff/orders/early-order/deliver-snacks", "POST"),
    200,
  );
  assert.ok(booking.snacksDeliveredAt);
  await assert.rejects(
    send("/api/staff/orders/early-order/deliver-snacks", "POST"),
    (e) => e.status === 409,
  );
  const refunding = {
    ...booking,
    id: "refunding-order",
    snacksDeliveredAt: null,
  };
  db.bookings.push(refunding);
  db.refunds.push({ bookingId: refunding.id, status: "CREATED" });
  await assert.rejects(
    send("/api/staff/orders/refunding-order/deliver-snacks", "POST"),
    (e) => e.status === 409,
  );
  assert.equal(refunding.snacksDeliveredAt, null);
});

export function decodePng(buffer, formats) {
  const png = PNG.sync.read(buffer),
    gray = new Uint8ClampedArray(png.width * png.height);
  for (let i = 0; i < gray.length; i++)
    gray[i] =
      (png.data[i * 4] * 306 +
        png.data[i * 4 + 1] * 601 +
        png.data[i * 4 + 2] * 117 +
        512) >>
      10;
  const reader = new MultiFormatReader();
  reader.setHints(
    new Map([
      [DecodeHintType.POSSIBLE_FORMATS, formats],
      [DecodeHintType.TRY_HARDER, true],
    ]),
  );
  return reader
    .decodeWithState(
      new BinaryBitmap(
        new HybridBinarizer(
          new RGBLuminanceSource(gray, png.width, png.height),
        ),
      ),
    )
    .getText();
}
test(
  "phase 2 on isolated PostgreSQL: inventory, vouchers, IPN, tickets, staff, CRUD, reports, roles and multiple processes",
  { timeout: 180000, skip: !process.env.DATABASE_URL },
  async (t) => {
    const name = "cineverse_test_" + crypto.randomBytes(8).toString("hex");
    assert.match(name, /^cineverse_test_[a-f0-9]{16}$/);
    const adminPool = new Pool({ connectionString: process.env.DATABASE_URL }),
      testUrl = new URL(process.env.DATABASE_URL);
    testUrl.pathname = "/" + name;
    let pool,
      created = false;
    const children = [];
    let runtime;
    const baseline = (
      await adminPool.query(
        "SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM orders) orders,(SELECT count(*) FROM tickets) tickets,(SELECT count(*) FROM payments) payments",
      )
    ).rows[0];
    try {
      await adminPool.query(`CREATE DATABASE "${name}"`);
      created = true;
      pool = new Pool({ connectionString: testUrl.toString() });
      await migrate(pool);
      await migrate(pool);
      const db = normalize(initialize(null)),
        credentials = {};
      for (const [id, role] of [
        ["admin", "ADMIN"],
        ["staff", "STAFF"],
        ["one", "CUSTOMER"],
        ["two", "CUSTOMER"],
      ]) {
        const password = crypto.randomBytes(20).toString("hex") + "Aa1!";
        credentials[id] = { email: `${id}@example.com`, password };
        db.users.push({
          id,
          name: id,
          email: credentials[id].email,
          role,
          verified: true,
          ...(await passwordHash(password)),
        });
      }
      const show = db.showtimes.find((s) => s.movieId === "now1");
      show.startAt = new Date(Date.now() + 20 * 60000).toISOString();
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await save(c, db);
        await c.query("COMMIT");
      } finally {
        c.release();
      }
      const secret = crypto.randomBytes(32).toString("hex"),
        port = 47000 + crypto.randomInt(500);
      const start = async (p) => {
        const child = spawn(process.execPath, ["backend/src/server.js"], {
          env: {
            ...process.env,
            DATABASE_URL: testUrl.toString(),
            PORT: String(p),
            EMAIL_TEST_MODE: "1",
            NODE_ENV: "test",
            APP_SECRET: secret,
            VNP_TMN_CODE: "TEST",
            VNP_HASH_SECRET: secret,
            PUBLIC_BASE_URL: `http://127.0.0.1:${p}`,
            VNP_PAYMENT_URL:
              "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
          },
          stdio: "pipe",
        });
        children.push(child);
        let output = "";
        child.stderr.on("data", (chunk) => (output += chunk));
        for (let i = 0; i < 200; i++) {
          try {
            if ((await fetch(`http://127.0.0.1:${p}/api/movies`)).ok) return;
          } catch {}
          await new Promise((r) => setTimeout(r, 50));
        }
        assert.fail("Test server failed: " + output);
      };
      await start(port);
      await start(port + 1);
      const base = `http://127.0.0.1:${port}`;
      const req = async (path, method = "GET", body, token, options = {}) => {
        const res = await fetch((options.base || base) + "/api" + path, {
          method,
          redirect: "manual",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: "Bearer " + token } : {}),
            ...options.headers,
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        return {
          status: res.status,
          data: res.headers.get("content-type")?.includes("json")
            ? await res.json()
            : Buffer.from(await res.arrayBuffer()),
          headers: res.headers,
        };
      };
      const logins = {};
      for (const id of Object.keys(credentials)) {
        const r = await req("/auth/login", "POST", credentials[id]);
        assert.equal(r.status, 200);
        logins[id] = r;
      }
      const admin = logins.admin.data.token,
        staff = logins.staff.data.token,
        one = logins.one.data.token,
        two = logins.two.data.token;
      const callback = async (order, fields = {}) => {
        const values = Object.fromEntries(
          new URL(order.paymentUrl).searchParams,
        );
        delete values.vnp_SecureHash;
        Object.assign(
          values,
          {
            vnp_ResponseCode: "00",
            vnp_TransactionStatus: "00",
            vnp_TransactionNo: String(crypto.randomInt(10000000, 99999999)),
            vnp_BankCode: "NCB",
          },
          fields,
        );
        values.vnp_SecureHash = vnpHash(values, secret);
        return req("/payment/vnpay-ipn?" + new URLSearchParams(values));
      };
      await t.test(
        "dynamic catalog, stock reservation and voucher limit",
        async () => {
          assert.equal((await req("/extras")).data.concessions.length, 9);
          assert.equal((await req("/extras")).data.vouchers.length, 4);
          assert.equal(
            (
              await req(
                "/admin/concessions/popcorn",
                "PATCH",
                { stock: 1 },
                one,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await req(
                "/admin/concessions/combo",
                "PATCH",
                { stock: 1 },
                admin,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await req(
                "/admin/vouchers",
                "POST",
                {
                  code: "LIMIT",
                  label: "Giới hạn",
                  rules: { type: "FIXED", value: 1000 },
                  maxUses: 1,
                  perUser: 1,
                },
                admin,
              )
            ).status,
            201,
          );
          const orders = await Promise.all([
            req(
              "/bookings/checkout",
              "POST",
              {
                showtimeId: show.id,
                seatIds: ["A1"],
                snacks: [{ id: "combo", quantity: 1 }],
                voucher: "LIMIT",
              },
              one,
            ),
            req(
              "/bookings/checkout",
              "POST",
              {
                showtimeId: show.id,
                seatIds: ["A2"],
                snacks: [{ id: "combo", quantity: 1 }],
                voucher: "LIMIT",
              },
              two,
              { base: `http://127.0.0.1:${port + 1}` },
            ),
          ]);
          assert.equal(orders.filter((r) => r.status === 201).length, 1);
          assert.equal(orders.filter((r) => r.status === 400).length, 1);
          const winner = orders.find((r) => r.status === 201).data;
          const owner = winner.booking.userId === "one" ? one : two;
          assert.equal(winner.booking.total, 159000);
          assert.equal((await callback(winner)).data.RspCode, "00");
          assert.equal(
            (await pool.query("SELECT stock FROM concessions WHERE id='combo'"))
              .rows[0].stock,
            0,
          );
          assert.equal(
            (
              await req(
                "/bookings/quote",
                "POST",
                { showtimeId: show.id, seatIds: ["A3"], voucher: "LIMIT" },
                two,
              )
            ).status,
            400,
          );
          assert.equal(
            (
              await req(
                "/admin/concessions/combo",
                "PATCH",
                { price: 99000 },
                admin,
              )
            ).status,
            200,
          );
          const snapshot = (
            await pool.query("SELECT body FROM orders WHERE id=$1", [
              winner.booking.id,
            ])
          ).rows[0].body;
          assert.equal(snapshot.total, 159000);
          assert.equal(snapshot.snackItems[0].unitPrice, 75000);
          assert.equal(
            (
              await req(
                "/admin/vouchers",
                "POST",
                {
                  code: "EXPIRED",
                  label: "Hết hạn",
                  rules: { type: "FIXED", value: 1000 },
                  endsAt: new Date(Date.now() - 60000).toISOString(),
                },
                admin,
              )
            ).status,
            201,
          );
          const expired = await req(
            "/bookings/quote",
            "POST",
            { showtimeId: show.id, seatIds: ["A5"], voucher: "EXPIRED" },
            one,
          );
          assert.equal(expired.status, 400);
          assert.match(expired.data.error, /hết hạn/);
          assert.ok(
            !(await req("/extras")).data.vouchers.some(
              (v) => v.code === "EXPIRED",
            ),
          );
          runtime = { ...winner, owner };
          const repeated = await callback(winner);
          assert.equal(repeated.data.RspCode, "02");
          assert.equal(
            (await pool.query("SELECT stock FROM concessions WHERE id='combo'"))
              .rows[0].stock,
            0,
          );
        },
      );
      await t.test(
        "twenty competing checkouts across two PostgreSQL processes issue one hold",
        async () => {
          const rows = await Promise.all(
            Array.from({ length: 20 }, (_, i) =>
              req(
                "/bookings/checkout",
                "POST",
                { showtimeId: show.id, seatIds: ["B1"] },
                one,
                { base: `http://127.0.0.1:${port + (i % 2)}` },
              ),
            ),
          );
          assert.equal(rows.filter((r) => r.status === 201).length, 1);
          assert.equal(rows.filter((r) => r.status === 409).length, 19);
          const pending = rows.find((r) => r.status === 201).data;
          const params = new URL(pending.paymentUrl).searchParams;
          params.set("vnp_ResponseCode", "00");
          params.set("vnp_TransactionStatus", "00");
          params.delete("vnp_SecureHash");
          params.set(
            "vnp_SecureHash",
            vnpHash(Object.fromEntries(params), secret),
          );
          assert.equal(
            (await req("/payment/vnpay-return?" + params)).status,
            302,
          );
          assert.equal(
            (await req("/bookings/" + pending.booking.id, "GET", null, one))
              .data.status,
            "AWAITING_PAYMENT",
          );
          assert.equal(
            (await callback(pending, { vnp_Amount: "1" })).data.RspCode,
            "04",
          );
          assert.equal(
            (
              await req(
                "/payment/vnpay-ipn?" +
                  params
                    .toString()
                    .replace(/vnp_SecureHash=[^&]+/, "vnp_SecureHash=bad"),
              )
            ).data.RspCode,
            "97",
          );
          assert.equal(
            (
              await req(
                `/bookings/${pending.booking.id}/cancel`,
                "POST",
                {},
                one,
              )
            ).status,
            200,
          );
          await callback(pending);
          assert.equal(
            (await req("/bookings/" + pending.booking.id, "GET", null, one))
              .data.status,
            "PAYMENT_REVIEW",
          );

          const hold = await req(
            "/bookings/holds",
            "POST",
            { showtimeId: show.id, seatIds: ["B2"] },
            one,
          );
          assert.equal(hold.status, 201);
          const past = new Date(Date.now() - 1000).toISOString();
          await pool.query(
            "UPDATE orders SET body=jsonb_set(body,'{expiresAt}',to_jsonb($1::text)),expires_at=$1::timestamptz WHERE id=$2",
            [past, hold.data.id],
          );
          const released = await req(`/showtimes/${show.id}/seats`);
          assert.equal(
            released.data.seats.find((s) => s.id === "B2").status,
            "AVAILABLE",
          );
          assert.equal(
            (
              await pool.query("SELECT status FROM orders WHERE id=$1", [
                hold.data.id,
              ])
            ).rows[0].status,
            "EXPIRED",
          );
          const failed = await req(
            "/bookings/checkout",
            "POST",
            { showtimeId: show.id, seatIds: ["B3"] },
            two,
          );
          assert.equal(failed.status, 201);
          await callback(failed.data, {
            vnp_ResponseCode: "24",
            vnp_TransactionStatus: "02",
          });
          assert.equal(
            (await req(`/bookings/${failed.data.booking.id}`, "GET", null, two))
              .data.status,
            "CANCELLED",
          );
        },
      );
      await t.test(
        "refund authorization and durable intent; no network refund against customer data",
        async () => {
          const created = await req(
            "/admin/refunds",
            "POST",
            {
              bookingId: runtime.booking.id,
              amount: 10000,
              reason: "Kiểm thử quyền",
            },
            admin,
          );
          assert.equal(created.status, 201);
          assert.equal(
            (
              await pool.query("SELECT status FROM refunds WHERE id=$1", [
                created.data.id,
              ])
            ).rows[0].status,
            "CREATED",
          );
          assert.equal(
            (
              await req(
                `/admin/refunds/${created.data.id}/execute`,
                "POST",
                { confirmRefund: created.data.id, password: "wrong" },
                admin,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await req(
                `/admin/refunds/${created.data.id}/execute`,
                "POST",
                {},
                staff,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await req(
                "/staff/check-in",
                "POST",
                {
                  code: (
                    await req(
                      "/bookings/" + runtime.booking.id,
                      "GET",
                      null,
                      runtime.owner,
                    )
                  ).data.tickets[0].code,
                },
                staff,
              )
            ).status,
            409,
          );
          assert.equal(
            (
              await req(
                `/admin/refunds/${created.data.id}/cancel`,
                "POST",
                {},
                admin,
              )
            ).status,
            200,
          );
        },
      );
      await t.test(
        "barcode decodes, QR/PDF ownership, outbox, one-time check-in and snack fulfillment",
        async () => {
          const b = (
              await req(
                "/bookings/" + runtime.booking.id,
                "GET",
                null,
                runtime.owner,
              )
            ).data,
            code = b.tickets[0].code;
          assert.equal((await req(`/tickets/${code}/barcode`)).status, 401);
          const barcode = await req(
            `/tickets/${code}/barcode`,
            "GET",
            null,
            runtime.owner,
          );
          assert.equal(barcode.status, 200);
          assert.equal(barcode.headers.get("content-type"), "image/png");
          assert.equal(decodePng(barcode.data, [BarcodeFormat.CODE_128]), code);
          const qr = await req(
            `/tickets/${code}/qr`,
            "GET",
            null,
            runtime.owner,
          );
          assert.equal(qr.status, 200);
          assert.match(qr.data.toString(), /<svg/);
          const pdf = await req(
            `/bookings/${b.id}/pdf`,
            "GET",
            null,
            runtime.owner,
          );
          assert.equal(pdf.status, 200);
          assert.equal(pdf.data.subarray(0, 4).toString(), "%PDF");
          assert.ok(pdf.data.length > 10000);
          assert.equal(
            (await req(`/bookings/${b.id}/pdf`, "GET", null, admin)).status,
            404,
          );
          const email = await req(
            `/bookings/${b.id}/email`,
            "POST",
            {},
            runtime.owner,
            { headers: { "Idempotency-Key": "test-ticket-mail" } },
          );
          assert.equal(email.status, 202);
          assert.equal(email.data.status, "PENDING");
          assert.equal(
            (
              await req(`/bookings/${b.id}/email`, "POST", {}, runtime.owner, {
                headers: { "Idempotency-Key": "test-ticket-mail" },
              })
            ).data.id,
            email.data.id,
          );
          assert.equal(
            (await req("/staff/check-in", "POST", { code }, one)).status,
            403,
          );
          assert.equal(
            (await req("/staff/check-in", "POST", { code }, staff)).status,
            200,
          );
          assert.equal(
            (await req("/staff/check-in", "POST", { code }, staff)).status,
            409,
          );
          assert.equal(
            (await req("/staff/history", "GET", null, staff)).data.length,
            1,
          );
          assert.equal(
            (
              await req(
                `/staff/orders/${b.id}/deliver-snacks`,
                "POST",
                {},
                staff,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await req(
                `/staff/orders/${b.id}/deliver-snacks`,
                "POST",
                {},
                staff,
              )
            ).status,
            409,
          );
        },
      );
      await t.test(
        "admin CRUD, report arithmetic, Excel, pagination and privilege escalation protection",
        async () => {
          assert.equal(
            (await req("/admin/dashboard", "GET", null, staff)).status,
            403,
          );
          const result = await req("/admin/dashboard", "GET", null, admin);
          assert.equal(result.data.gross, 159000);
          assert.equal(result.data.snackRevenue, 75000);
          assert.equal(result.data.tickets, 1);
          const excel = await req("/admin/report.xlsx", "GET", null, admin);
          assert.equal(excel.status, 200);
          const parsed = await readExcel(excel.data);
          assert.equal(parsed[0].data[1][0], 159000);
          assert.equal(parsed.length, 4);
          const sheets = unzipSync(excel.data);
          assert.match(
            strFromU8(sheets["xl/worksheets/sheet1.xml"]),
            /<c r="A2" t="n"><v>159000<\/v>/,
          );
          const movie = await req(
            "/admin/movies",
            "POST",
            {
              title: "Kiểm thử CRUD",
              genre: "Tâm lý",
              duration: 110,
              rating: "P",
              published: true,
            },
            admin,
          );
          assert.equal(movie.status, 201);
          assert.equal(
            (
              await req(
                "/admin/movies/" + movie.data.id,
                "PATCH",
                { published: false },
                admin,
              )
            ).status,
            200,
          );
          const cinema = await req(
            "/admin/cinemas",
            "POST",
            { name: "Rạp kiểm thử" },
            admin,
          );
          assert.equal(cinema.status, 201);
          const room = await req(
            "/admin/rooms",
            "POST",
            { name: "Phòng kiểm thử", cinemaId: cinema.data.id },
            admin,
          );
          assert.equal(room.status, 201);
          const time = new Date(Date.now() + 3600000).toISOString(),
            payload = {
              movieId: "now1",
              roomId: room.data.id,
              startAt: time,
              basePrice: 99000,
            };
          assert.equal(
            (await req("/admin/showtimes", "POST", payload, admin)).status,
            201,
          );
          assert.equal(
            (await req("/admin/showtimes", "POST", payload, admin)).status,
            409,
          );
          const staffAccount = await req(
            "/admin/users",
            "POST",
            {
              name: "Nhân viên mới",
              email: "new@example.com",
              password: crypto.randomBytes(18).toString("hex") + "Aa1!",
              role: "STAFF",
            },
            admin,
          );
          assert.equal(staffAccount.status, 201);
          assert.ok(!("hash" in staffAccount.data));
          assert.equal(
            (await req("/me", "PATCH", { role: "ADMIN" }, one)).data.role,
            "CUSTOMER",
          );
          assert.equal(
            (
              await req(
                "/admin/users/admin",
                "PATCH",
                {
                  disabled: true,
                  confirmUser: "admin",
                  adminPassword: credentials.admin.password,
                },
                admin,
              )
            ).status,
            409,
          );
          assert.equal(
            (
              await req(
                "/admin/users/staff",
                "PATCH",
                {
                  disabled: true,
                  confirmUser: "staff",
                  adminPassword: credentials.admin.password,
                },
                admin,
              )
            ).status,
            200,
          );
          assert.equal(
            (await req("/staff/history", "GET", null, staff)).status,
            401,
          );
          const page = await req(
            "/admin/data/movies?size=5&page=2&q=now",
            "GET",
            null,
            admin,
          );
          assert.equal(page.status, 200);
          assert.ok(page.data.rows.length <= 5);
          assert.equal(page.data.page, 2);
        },
      );
      for (const role of ["ADMIN", "STAFF"]) {
        const password = crypto.randomBytes(20).toString("hex") + "Aa1!",
          email = `cli-${role.toLowerCase()}@example.com`;
        const setup = spawn(
          process.execPath,
          [`backend/scripts/create-${role.toLowerCase()}.js`, email],
          {
            env: {
              ...process.env,
              DATABASE_URL: testUrl.toString(),
              EMAIL_TEST_MODE: "1",
              APP_SECRET: secret,
              [role + "_PASSWORD"]: password,
            },
            stdio: "pipe",
          },
        );
        let logs = "";
        setup.stdout.on("data", (c) => (logs += c));
        setup.stderr.on("data", (c) => (logs += c));
        const exit = await new Promise((r) => setup.once("exit", r));
        assert.equal(exit, 0, logs);
        assert.equal(
          (await pool.query("SELECT role FROM users WHERE email=$1", [email]))
            .rows[0].role,
          role,
        );
      }
      if (process.env.CINEVERSE_UI_TEST === "1") {
        const { verifyOperationsUi } = await import("./operations-ui.js");
        await verifyOperationsUi({
          base,
          credentials,
          runtime,
          pool,
          decodePng,
        });
      }
    } finally {
      for (const child of children) {
        child.kill();
        if (child.exitCode === null)
          await new Promise((r) => child.once("exit", r));
      }
      await pool?.end();
      if (created) {
        await adminPool.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()`,
          [name],
        );
        await adminPool.query(`DROP DATABASE "${name}"`);
      }
      const after = (
        await adminPool.query(
          "SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM orders) orders,(SELECT count(*) FROM tickets) tickets,(SELECT count(*) FROM payments) payments",
        )
      ).rows[0];
      assert.deepEqual(
        after,
        baseline,
        "Production records must not be changed by tests",
      );
      await adminPool.end();
    }
  },
);
