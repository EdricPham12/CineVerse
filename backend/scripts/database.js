import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { root } from "../src/config.js";
import { migrate, load, save, normalize } from "../src/database/store.js";
import { initialize } from "../src/database/seed.js";

if (!process.env.DATABASE_URL)
  throw new Error("Cần DATABASE_URL trong backend/.env");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
});
try {
  await migrate(pool);
  const action = process.argv[2];
  if (action === "import" || action === "seed") {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(4031102)");
      const existing = await load(client);
      if (Object.values(existing).some((rows) => rows.length))
        throw new Error(
          "Database đã có dữ liệu; không ghi đè. Dùng database trống để import/seed.",
        );
      let db;
      if (action === "import") {
        const file = process.env.DATA_FILE || path.join(root, "data.json");
        const raw = fs.readFileSync(file, "utf8");
        const folder = path.join(root, "backend/backups");
        fs.mkdirSync(folder, { recursive: true });
        const backup = path.join(
          folder,
          `data-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        );
        fs.writeFileSync(backup, raw, { flag: "wx" });
        console.log("Đã sao lưu:", backup);
        db = normalize(JSON.parse(raw));
      } else db = normalize(initialize(null));
      await save(client, db);
      for (const [key, table] of [
        ["users", "users"],
        ["movies", "movies"],
        ["showtimes", "showtimes"],
        ["bookings", "orders"],
      ]) {
        const count = Number(
          (await client.query(`SELECT count(*) FROM ${table}`)).rows[0].count,
        );
        if (count !== db[key].length) throw new Error(`Sai số lượng: ${key}`);
      }
      await client.query("COMMIT");
      console.log("Đã hoàn tất", action);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } else console.log("Migration hoàn tất");
} finally {
  await pool.end();
}
