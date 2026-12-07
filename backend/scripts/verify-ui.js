import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cineverse-ui-")),
  port = 44503,
  base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["backend/src/server.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    DATA_FILE: path.join(dir, "data.json"),
    DATABASE_URL: "",
    EMAIL_TEST_MODE: "1",
    APP_SECRET: "ui-test",
    PUBLIC_BASE_URL: base,
  },
  stdio: "pipe",
});
let logs = "";
child.stderr.on("data", (chunk) => (logs += chunk));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(base + "/api/movies")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(ready, logs);
  const req = async (route, body, token) => {
    const res = await fetch(base + "/api" + route, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    assert.ok(res.ok, await res.clone().text());
    return res.json();
  };
  const account = await req("/auth/register", {
    name: "UI Tester",
    email: "ui@example.com",
    phone: "0901234567",
    password: "StrongPass123!",
    confirmPassword: "StrongPass123!",
  });
  await req("/auth/verify-otp", { code: account.testCode }, account.token);
  const chrome =
    process.env.BROWSER_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe";
  browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(chrome) ? { executablePath: chrome } : {}),
  });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    }),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://**/*", (route) => route.abort());
  await page.goto(base);
  await page.locator("#movie-search").waitFor();
  await page.locator("#movie-search").fill("ngay con con me");
  assert.equal(await page.locator(".movie-card:visible").count(), 1);
  await page.locator("#movie-sort").selectOption("title");
  await page.locator('[data-movie="now1"]').click();
  await page.locator(".detail-poster").waitFor();
  assert.ok(await page.getByText("Chưa cập nhật", { exact: true }).count());
  await page.locator("[data-show]").first().click();
  await page.locator('[data-seat="A1"]').click();
  await page.locator("#checkout").click();
  await page.locator("#authform").waitFor();
  await page.locator("[name=email]").fill("ui@example.com");
  await page.locator("[name=password]").fill("StrongPass123!");
  await page.locator("[data-toggle=password]").click();
  assert.equal(
    await page.locator("[name=password]").getAttribute("type"),
    "text",
  );
  await page.locator("#authform button[type=submit]").click();
  await page.locator('[data-seat="A1"].selected').waitFor();
  await page.locator("#checkout").click();
  await page.locator('[data-snack-adjust="combo"][data-delta="1"]').click();
  await page.locator("#continue-snacks").click();
  await page.locator(".voucher-picker summary").click();
  await page.locator('[data-voucher="COMBO20"]').click();
  await page.waitForFunction(() =>
    document.querySelector("#quote-total")?.textContent.includes("140.000"),
  );
  assert.ok(await page.locator("#hold-countdown").textContent());
  await page.locator(".voucher-picker summary").click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    scrollTo(0, 0);
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  const balance = await page.evaluate(() => {
    const left = document
        .querySelector(".confirm-ticket")
        .getBoundingClientRect(),
      right = document.querySelector(".confirm-side").getBoundingClientRect(),
      pay = document.querySelector("#pay").getBoundingClientRect();
    return {
      ratio: left.width / right.width,
      top: Math.abs(left.top - right.top),
      payBottom: pay.bottom,
      food: document.querySelector(".food-breakdown").innerText,
    };
  });
  assert.ok(balance.ratio > 1.3 && balance.ratio < 1.6);
  assert.ok(
    balance.top < 1 && balance.payBottom < 900,
    "Review aligns and payment fits common desktop: " + JSON.stringify(balance),
  );
  assert.match(balance.food, /SL/);
  assert.match(balance.food, /Đơn giá/);
  await page.reload();
  await page.locator('[data-seat="A1"].selected').waitFor();
  await page.locator("#checkout").click();
  await page.locator("#continue-snacks").click();
  await page.waitForFunction(() =>
    document.querySelector("#quote-total")?.textContent.includes("140.000"),
  );
  for (const width of [1440, 1366, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForTimeout(100);
    const dimensions = await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    assert.ok(
      dimensions.scroll <= dimensions.width,
      `Overflow at ${width}: ${dimensions.scroll}`,
    );
  }
  await page.locator("#release-hold").click();
  await page.locator('[data-seat="A1"]').waitFor();
  await page.locator("[data-page=home]").first().click();
  await page.locator("#movie-search").waitFor();
  for (const width of [1440, 1366, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Home overflow at ${width}`,
    );
  }
  for (const target of [
    "cinema",
    "settings",
    "bookings",
    "login",
    "register",
    "forgot",
  ]) {
    await page.evaluate((p) => navigate(p), target);
    for (const width of [1440, 1366, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        target + " overflow " + width,
      );
    }
  }
  await page.locator("#forgot-form button[type=submit]").click();
  assert.match(
    await page
      .locator("#forgot-form [name=email]")
      .evaluate((el) => el.validationMessage),
    /Vui lòng/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "UI PASS: search, details, login, draft restore, holds, snacks, voucher, reload, cancel; desktop/tablet/mobile have no overflow or JS errors.",
  );
} finally {
  await browser?.close();
  child.kill();
  await new Promise((r) => child.once("exit", r));
}
