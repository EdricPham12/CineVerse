import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { root } from "./config.js";
import { secureRequest, error } from "./security.js";
import { route, json, store, maintenance } from "./app.js";
const port = Number(process.env.PORT || 3000);
const server = http
  .createServer(async (req, res) => {
    try {
      secureRequest(req, res);
      if (req.url.startsWith("/api/"))
        return await store.request(() => route(req, res), res);
      if (req.url === "/vendor/zxing-browser.js") {
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "public,max-age=86400",
        });
        return fs
          .createReadStream(
            path.join(
              root,
              "node_modules/@zxing/browser/umd/zxing-browser.min.js",
            ),
          )
          .pipe(res);
      }
      let name = new URL(req.url, "http://localhost").pathname;
      if (name === "/") name = "/index.html";
      if (
        !/^(\/index\.html|\/style\.css|\/(core|ui|navigation|bootstrap)\.js|\/pages\/(catalog|booking|booking-flow|tickets|cinema|operations)\.css|\/pages\/(catalog|booking|seating|auth|tickets|admin|staff|cinema)\.js|\/assets\/(snack-grid\.png|poster-fallback\.svg))$/.test(
          name,
        )
      )
        throw error(404, "Không tìm thấy");
      const type = name.endsWith(".svg")
        ? "image/svg+xml"
        : name.endsWith(".png")
          ? "image/png"
          : name.endsWith(".js")
            ? "text/javascript"
            : name.endsWith(".css")
              ? "text/css"
              : "text/html";
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
      fs.createReadStream(path.join(root, "frontend/public", name)).pipe(res);
    } catch (e) {
      if (req.url.startsWith("/api/payment/vnpay-ipn") && !e.status)
        return json(res, 200, {
          RspCode: "99",
          Message: "Unable to update order",
        });
      json(res, e.status || 500, {
        error: e.status ? e.message : "Lỗi máy chủ",
      });
    }
  })
  .listen(port, () => console.log(`Cinema booking: http://localhost:${port}`));
const cleanup = setInterval(
  () =>
    store
      .request(maintenance, { writeHead() {}, end() {} })
      .catch((e) => console.error("Maintenance failed:", e.code || e.message)),
  15000,
);
cleanup.unref();
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(cleanup);
    server.close(async () => {
      await store.pool?.end();
      process.exit(0);
    });
  });
