import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import "../src/config.js";
import { featuredMovies, originalFeaturedMovies } from "../src/catalog.js";

if (!process.env.DATABASE_URL)
  throw new Error("DATABASE_URL chưa được cấu hình.");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(4031102)");
  const ids = featuredMovies.map((movie) => movie.id);
  const { rows } = await client.query(
    "SELECT id, body FROM movies WHERE id = ANY($1::text[]) FOR UPDATE",
    [ids],
  );
  const original = new Map(
    originalFeaturedMovies.map((movie) => [movie.id, movie]),
  );
  const corrected = new Map(featuredMovies.map((movie) => [movie.id, movie]));
  const changes = rows.filter(({ id, body }) => {
    const seed = original.get(id);
    const movie = corrected.get(id);
    return (
      seed &&
      ((body.title === seed.title && body.poster === seed.poster) ||
        ([movie.title, seed.title].includes(body.title) &&
          body.sourceUrl === movie.sourceUrl &&
          ((!body.poster && movie.poster) ||
            body.genre?.includes(" ? ") ||
            (!body.director && movie.director) ||
            (!body.cast?.length && movie.cast?.length) ||
            (!body.trailer && movie.trailer) ||
            (body.description ===
              "Nội dung phim đang được nhà phát hành cập nhật." &&
              movie.description !== body.description))))
    );
  });
  if (changes.length) {
    const backupDir = path.resolve("backend/backups");
    fs.mkdirSync(backupDir, { recursive: true });
    const backup = path.join(
      backupDir,
      `catalog-before-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
    );
    fs.writeFileSync(backup, JSON.stringify(changes, null, 2));
  }
  for (const { id, body } of changes) {
    const movie = corrected.get(id);
    await client.query("UPDATE movies SET body = $2::jsonb WHERE id = $1", [
      id,
      JSON.stringify({ ...body, ...movie }),
    ]);
  }
  await client.query("COMMIT");
  console.log(
    `Đã đồng bộ ${changes.length}/${rows.length} phim; giữ nguyên các bản ghi đã chỉnh sửa thủ công.`,
  );
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
