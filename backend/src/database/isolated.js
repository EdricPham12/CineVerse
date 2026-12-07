import crypto from "node:crypto";
import { Pool } from "pg";
import "../config.js";
import { migrate } from "./store.js";
export async function isolatedDatabase() {
  const name = "cineverse_test_" + crypto.randomBytes(8).toString("hex");
  if (!/^cineverse_test_[a-f0-9]{16}$/.test(name))
    throw Error("Tên database kiểm thử không an toàn");
  const control = new Pool({
      connectionString:
        process.env.TEST_ADMIN_DATABASE_URL || process.env.DATABASE_URL,
    }),
    url = new URL(
      process.env.TEST_ADMIN_DATABASE_URL || process.env.DATABASE_URL,
    );
  let created = false,
    pool;
  try {
    await control.query(`CREATE DATABASE "${name}"`);
    created = true;
    url.pathname = "/" + name;
    pool = new Pool({ connectionString: url.toString() });
    await migrate(pool);
    return {
      pool,
      url: url.toString(),
      async close() {
        await pool.end();
        await control.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()",
          [name],
        );
        await control.query(`DROP DATABASE "${name}"`);
        await control.end();
      },
    };
  } catch (e) {
    await pool?.end();
    if (created) await control.query(`DROP DATABASE "${name}"`);
    await control.end();
    throw e;
  }
}
