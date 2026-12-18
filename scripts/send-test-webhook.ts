import { readFile } from "node:fs/promises";
import { loadEnvFile } from "node:process";

const root = new URL("../", import.meta.url);
try {
  loadEnvFile(new URL(".env.local", root));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
const secret = process.env.CALLKARO_WEBHOOK_SECRET;
if (!secret) throw new Error("Set CALLKARO_WEBHOOK_SECRET in .env.local or the process environment.");
const port = process.argv[2] ?? "3000";
if (!/^\d{1,5}$/.test(port)) throw new Error("Specify a localhost port number.");
const body = await readFile(new URL("../tests/fixtures/call-ended.json", import.meta.url), "utf8");
const response = await fetch(`http://localhost:${port}/api/webhooks/callkaro`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-CallKaro-Webhook-Secret": secret },
  body,
  redirect: "error",
  signal: AbortSignal.timeout(12000),
});
console.log(response.status, await response.text());
if (!response.ok) process.exitCode = 1;
