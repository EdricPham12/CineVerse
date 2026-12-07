import { spawn } from "node:child_process";
const child = spawn(
  process.execPath,
  ["--test", "backend/src/operations.test.js"],
  { stdio: "inherit", env: { ...process.env, CINEVERSE_UI_TEST: "1" } },
);
child.on("exit", (code) => (process.exitCode = code || 0));
