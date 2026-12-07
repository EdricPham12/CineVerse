import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const env = path.join(root, "backend/.env");
if (fs.existsSync(env)) process.loadEnvFile(env);
export const testMode = process.env.EMAIL_TEST_MODE === "1";
if (process.env.NODE_ENV === "production" && !process.env.APP_SECRET)
  throw new Error("Production yêu cầu APP_SECRET cố định từ môi trường");
if (testMode && process.env.NODE_ENV === "production")
  throw new Error("EMAIL_TEST_MODE không được bật ở production");
export const secret =
  process.env.APP_SECRET || crypto.randomBytes(48).toString("hex");
if (!testMode && (secret.length < 32 || /replace-with|local-demo/.test(secret)))
  throw new Error("APP_SECRET phải là chuỗi ngẫu nhiên ít nhất 32 ký tự.");
if (!process.env.APP_SECRET)
  console.warn(
    "APP_SECRET chưa được lưu: phiên sẽ hết hiệu lực khi khởi động lại.",
  );
