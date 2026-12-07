import assert from "node:assert/strict";
import crypto from "node:crypto";
import { chromium } from "playwright";
import { BarcodeFormat } from "@zxing/library";
import { load, save } from "./database/store.js";
export async function verifyOperationsUi({
  base,
  credentials,
  runtime,
  pool,
  decodePng,
}) {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.BROWSER_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  const contexts = [],
    errors = [],
    localFailures = [];
  const logged = async (id) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    contexts.push(context);
    const response = await context.request.post(base + "/api/auth/login", {
      data: credentials[id],
    });
    assert.equal(response.status(), 200);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.url().startsWith(base) && r.status() >= 400)
        localFailures.push(r.status() + " " + new URL(r.url()).pathname);
    });

    page.on("dialog", (dialog) => dialog.accept());
    await page.route("https://**/*", (r) => r.abort());
    await page.goto(base);
    await page
      .locator(
        id === "admin"
          ? ".metric"
          : id === "staff"
            ? "#checkin-form"
            : "#movie-search",
      )
      .first()
      .waitFor();
    return { page, context };
  };
  const responsive = async (page, label) => {
    for (const width of [1440, 1366, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(80);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${label} overflow at ${width}`,
      );
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  };
  try {
    const owner = runtime.booking.userId,
      customer = await logged(owner),
      page = customer.page;
    const requests = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/tickets/")) requests.push(request);
    });
    await page.evaluate(async (id) => {
      booking = { id };
      await navigate("ticket");
    }, runtime.booking.id);
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("[data-ticket-art]")].length === 2 &&
        [...document.querySelectorAll("[data-ticket-art]")].every(
          (i) => i.complete && i.naturalWidth > 0,
        ),
    );
    assert.ok(requests.length >= 2);
    for (const r of requests)
      assert.equal(
        r.headers().authorization,
        undefined,
        "HttpOnly cookie must work without Bearer undefined",
      );
    const qr = await page
      .locator("[data-ticket-art=qr]")
      .evaluate(async (img) => {
        const svg = new DOMParser().parseFromString(
          await (
            await fetch(
              "/api/tickets/" + encodeURIComponent(img.dataset.code) + "/qr",
            )
          ).text(),
          "image/svg+xml",
        ).documentElement;
        const modules = Number(svg.getAttribute("viewBox").split(" ")[2]);
        const c = document.createElement("canvas");
        c.width = c.height = modules * 12;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL("image/png").split(",")[1];
      });
    const code = await page
      .locator("[data-ticket-art=qr]")
      .getAttribute("data-code");
    assert.equal(
      decodePng(Buffer.from(qr, "base64"), [BarcodeFormat.QR_CODE]),
      code,
    );
    await responsive(page, "New e-ticket");
    const printed = await page.pdf({ format: "A4", printBackground: true });
    assert.equal(printed.subarray(0, 4).toString(), "%PDF");
    assert.equal(
      (printed.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length,
      1,
      "Single-seat print must fit one A4 page",
    );
    const downloadPromise = page.waitForEvent("download", { timeout: 10000 });
    await page.locator("#ticket-pdf").click();

    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /\.pdf$/);
    const c = await pool.connect();
    let legacyId, multiId;
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(4031102)");
      const state = await load(c),
        before = structuredClone(state),
        source = state.bookings.find((b) => b.id === runtime.booking.id),
        legacy = {
          ...source,
          id: crypto.randomUUID(),
          seatIds: ["B8"],
          items: [{ seat: "B8", unitPrice: 85000 }],
          total: 85000,
          snackItems: [],
          snackTotal: 0,
          discount: 0,
          voucher: "",
          extrasReserved: false,
        };
      delete legacy.ticketCodePrefix;
      delete legacy.snacksDeliveredAt;
      state.bookings.push(legacy);
      const multi = {
        ...legacy,
        id: crypto.randomUUID(),
        seatIds: ["C1", "C2", "C3", "C4", "C5", "C6", "C7"],
        seatTotal: 595000,
        total: 595000,
        items: Array.from({ length: 7 }, (_, i) => ({
          seat: "C" + (i + 1),
          unitPrice: 85000,
        })),
      };
      multiId = multi.id;
      state.bookings.push(multi);
      legacyId = legacy.id;
      await save(c, state, before);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    await page.evaluate(async (id) => {
      booking = { id };
      await navigate("ticket");
    }, legacyId);
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("[data-ticket-art]")].length === 2 &&
        [...document.querySelectorAll("[data-ticket-art]")].every(
          (i) => i.complete && i.naturalWidth > 0,
        ),
    );
    assert.ok(
      (
        await page
          .locator("[data-ticket-art=barcode]")
          .getAttribute("data-code")
      ).startsWith("TK-" + legacyId.slice(0, 8).toUpperCase()),
    );
    assert.equal(
      await page
        .locator(".ticket-price")
        .filter({ hasText: "Voucher" })
        .count(),
      0,
    );
    assert.ok(
      !(await page.locator(".ticket-sheet").innerText()).includes("−0"),
    );
    const states = await page.evaluate(() => {
      const actual = booking;
      return [
        ticketPresentation({ ...actual, tickets: [{ usedAt: Date.now() }] })
          .label,
        ticketPresentation({
          ...actual,
          tickets: [],
          startAt: "2000-01-01",
          movie: { duration: 90 },
        }).label,
      ];
    });
    assert.deepEqual(states, ["Đã sử dụng", "Suất chiếu đã qua"]);
    await responsive(page, "Legacy e-ticket");
    await page.evaluate(async (id) => {
      booking = { id };
      await navigate("ticket");
    }, multiId);
    await page.waitForFunction(
      () =>
        document.querySelectorAll("[data-ticket-art]").length === 14 &&
        [...document.querySelectorAll("[data-ticket-art]")].every(
          (i) => i.complete && i.naturalWidth,
        ),
    );
    await page.emulateMedia({ media: "print" });
    assert.ok(
      await page
        .locator(".ticket-code")
        .evaluateAll((nodes) =>
          nodes.every((el) => getComputedStyle(el).breakInside === "avoid"),
        ),
    );
    assert.equal(await page.locator(".top").isVisible(), false);
    const multiPrint = await page.pdf({ format: "A4", printBackground: true });
    const multiPages = (
      multiPrint.toString("latin1").match(/\/Type\s*\/Page\b/g) || []
    ).length;
    assert.ok(
      multiPages > 1 && multiPages <= 5,
      "Seven seats should paginate without oversized blank pages",
    );
    await page.emulateMedia({ media: "screen" });
    for (const target of ["cinema", "settings", "payment"]) {
      await page.evaluate((p) => navigate(p), target);
      await responsive(page, "Customer " + target);
    }
    await page.evaluate(() => navigate("bookings"));
    await page.locator("#order-search").fill(legacyId);
    assert.equal(await page.locator(".order-card").count(), 1);
    await responsive(page, "Booking history");
    const administrator = await logged("admin"),
      admin = administrator.page;
    await admin.evaluate(() => navigate("admin"));
    await admin.locator(".metric").first().waitFor();
    await responsive(admin, "Dashboard");
    await admin.locator("[data-admin-section=movies]").click();
    await admin.locator("#admin-add").click();
    await admin.locator("[name=title]").fill("Phim kiểm thử trình duyệt");
    await admin.locator("[name=genre]").fill("Tâm lý");
    await admin.locator("[name=duration]").fill("110");
    await admin.locator("#entity-form button[type=submit]").click();
    await admin.waitForFunction(() => !document.querySelector("#admin-dialog"));
    await admin.locator("#admin-search").fill("Phim kiểm thử trình duyệt");
    await admin.locator("#admin-filter").click();
    await admin.waitForFunction(
      () => document.querySelectorAll("[data-edit]").length === 1,
    );
    await admin.locator("[data-edit]").click();
    await admin.locator("[name=published]").uncheck();
    await admin.locator("#entity-form button[type=submit]").click();
    await admin.waitForFunction(() => !document.querySelector("#admin-dialog"));
    await responsive(admin, "Admin CRUD table");
    await admin.locator("[data-admin-section=concessions]").click();
    await admin.locator("#admin-add").click();
    await admin.locator("[name=name]").fill("Combo kiểm thử");
    await admin.locator("[name=category]").fill("Combo");
    await admin.locator("[name=price]").fill("99000");
    await admin.locator("[name=stock]").fill("5");
    await admin.locator("#entity-form button[type=submit]").click();
    await admin.waitForFunction(() => !document.querySelector("#admin-dialog"));
    await admin.locator("[data-admin-section=seats]").click();
    await admin.locator(".layout-editor").waitFor();
    await responsive(admin, "Room layout editor");
    await admin.locator("[data-admin-section=refunds]").click();
    await admin.locator("#admin-table .data-table").waitFor();
    await responsive(admin, "Refund table");
    for (const section of [
      "dashboard",
      "reports",
      "movies",
      "cinemas",
      "rooms",
      "seats",
      "showtimes",
      "orders",
      "payments",
      "refunds",
      "concessions",
      "vouchers",
      "customers",
      "staff",
      "checks",
      "outbox",
      "audit",
    ]) {
      await admin.locator(`[data-admin-section="${section}"]`).click();
      await admin.waitForFunction(() => !document.querySelector(".ui-loading"));
      assert.equal(
        await admin.locator(".work-nav-link.active").count(),
        1,
        "Exactly one active admin view",
      );
      assert.equal(
        await admin.locator(".top,.footer,[data-page=bookings]").count(),
        0,
        "Operations shell must be independent",
      );
      await responsive(admin, "Admin " + section);
      if (await admin.locator("[data-detail]").count()) {
        await admin.locator("[data-detail]").first().click();
        assert.equal(await admin.locator("#admin-dialog pre").count(), 0);
        await admin.locator("#close-dialog").click();
      }
    }
    await admin.locator("#work-menu").click();
    assert.ok(
      await admin
        .locator("#work-sidebar")
        .evaluate((el) => el.classList.contains("is-compact")),
    );
    await admin.locator("#work-menu").click();
    await admin.setViewportSize({ width: 390, height: 844 });
    await admin.locator("#work-menu").click();
    assert.equal(await admin.locator("#work-backdrop").isVisible(), true);
    await admin.locator("[data-admin-section=reports]").click();
    assert.equal(await admin.locator("#work-backdrop").isVisible(), false);
    await admin.waitForFunction(() => !!document.querySelector(".metric"));
    const excelDownload = admin.waitForEvent("download");
    await admin.locator("#report-export").click();
    assert.match((await excelDownload).suggestedFilename(), /\.xlsx$/);
    await admin.setViewportSize({ width: 1440, height: 1000 });
    const unblocked = await administrator.context.request.patch(
      base + "/api/admin/users/staff",
      { data: { disabled: false } },
    );
    assert.equal(unblocked.status(), 200);
    const employee = await logged("staff"),
      staff = employee.page;
    await staff.evaluate(() => navigate("checkin"));
    await staff.locator("#checkin-form").waitFor();
    await responsive(staff, "Staff check-in");
    await staff.locator("#checkin-form [name=code]").fill("TK-INVALID");
    await staff.locator("#checkin-form button.primary").click();
    await staff
      .locator(".check-error h3")
      .filter({ hasText: "Mã vé không hợp lệ" })
      .waitFor();
    await staff.locator("#checkin-form [name=code]").fill(code);
    await staff.locator("#checkin-form button.primary").click();
    await staff
      .locator(".check-error h3")
      .filter({ hasText: "Vé đã sử dụng" })
      .waitFor();
    await staff.locator("[data-desk=orders]").click();
    await staff.locator("#staff-search").fill(runtime.booking.id);
    await staff.locator("#staff-find").click();
    await staff.waitForFunction(
      () => document.querySelectorAll(".staff-order").length === 1,
    );
    await staff.locator(".staff-order").waitFor();
    assert.ok(
      (await staff.locator(".staff-order").textContent()).includes(
        "Đã giao món",
      ),
    );
    await responsive(staff, "Staff fulfillment");
    await staff.locator("[data-desk=history]").click();
    await staff.locator("#staff-content .data-table").waitFor();
    assert.equal(
      (
        await employee.context.request.get(base + "/vendor/zxing-browser.js")
      ).status(),
      200,
    );
    await responsive(staff, "Staff history");
    await staff.locator("[data-desk=shows]").click();
    await staff.locator("#staff-list-filter").waitFor();
    await responsive(staff, "Staff showtimes");
    await staff.locator("#staff-list-date").fill("2000-01-01");
    await staff.locator("#staff-list-filter button").first().click();
    assert.equal(await staff.locator("#staff-list .empty-state").count(), 1);
    await staff.evaluate(() => navigate("settings"));
    await staff.locator("#profile").waitFor();
    assert.equal(await staff.locator(".top").count(), 0);
    await responsive(staff, "Staff profile");
    assert.deepEqual(localFailures.sort(), [
      "404 /api/staff/check-in",
      "409 /api/staff/check-in",
    ]);
    assert.deepEqual(errors, []);
    console.log(
      "UI PASS: cookie-only QR/barcode for legacy/new tickets, QR decoded, PDF download/print, history, 17 admin views, CRUD/dashboard/Excel/layout/refunds, all staff views and filters; no JS errors or overflow at 1440/1366/768/390. No screenshots created.",
    );
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    await browser.close();
  }
}
