import { spawn, execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { expect, it, vi } from "vitest";
import { POST as judge } from "@/app/api/calls/[id]/judge/route";
import { POST as dial } from "@/app/api/candidates/[id]/call/route";
import { DELETE as deleteResume, POST as uploadResume } from "@/app/api/candidates/[id]/resume/route";
import { PATCH as patchSettings } from "@/app/api/settings/route";
import { parseCallEnded, webhookEnvelopeSchema } from "@/lib/call-ended";
import { createDashboardSession, dashboardCookieName } from "@/lib/dashboard-session";
import { SupabaseRepository } from "@/lib/supabase-repository";
import callEndedFixture from "@/tests/fixtures/call-ended.json";
import { pdf } from "@/tests/fixtures/resume-pdf";

const nativeFetch = globalThis.fetch.bind(globalThis);
const fixturePassword = "postgrest-local-fixture";
const testerPhone = "+919876543210";
const applicantPhone = "+919876543211";

function localServiceToken(secret: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role: "service_role" })}`;
  return `${claims}.${createHmac("sha256", secret).update(claims).digest("base64url")}`;
}

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a local PostgREST port.");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function startPostgrest(socket: PGLiteSocketServer, secret: string) {
  const binary = process.env.POSTGREST_BIN || "postgrest";
  const version = execFileSync(binary, ["--version"], { encoding: "utf8" }).trim();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(binary, [], {
    env: {
      PATH: process.env.PATH,
      DYLD_LIBRARY_PATH: process.env.DYLD_LIBRARY_PATH,
      NODE_ENV: "test",
      PGRST_DB_URI: `postgresql://authenticator@${socket.getServerConn()}/postgres?sslmode=disable`,
      PGRST_DB_SCHEMAS: "public",
      PGRST_DB_ANON_ROLE: "anon",
      PGRST_JWT_SECRET: secret,
      PGRST_DB_POOL: "1",
      PGRST_DB_PREPARED_STATEMENTS: "false",
      PGRST_DB_CHANNEL_ENABLED: "false",
      PGRST_DB_CONFIG: "false",
      PGRST_SERVER_HOST: "127.0.0.1",
      PGRST_SERVER_PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(child, "close");
  let log = "";
  child.stdout.on("data", (data) => { log += data; });
  child.stderr.on("data", (data) => { log += data; });
  const stop = async () => {
    child.kill();
    await stopped;
  };
  try {
    for (let attempt = 0; attempt < 60 && child.exitCode === null; attempt++) {
      const response = await nativeFetch(origin, {
        headers: { Authorization: `Bearer ${localServiceToken(secret)}` },
        signal: AbortSignal.timeout(500),
      }).catch(() => null);
      if (response?.ok) return { origin, stop, version };
      await setTimeout(100);
    }
    throw new Error(`Official PostgREST did not become ready.\n${log}`);
  } catch (error) {
    await stop();
    throw error;
  }
}

function modelResponse(summary: object) {
  return Response.json({
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(summary) }] }],
  });
}

type RecordedResponse = { endpoint: string; method: string; status: number; empty: boolean };

function connectRepository(origin: string, token: string) {
  const recorded: RecordedResponse[] = [];
  let dials = 0;
  const settings = {
    SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: token, DEMO_MODE: "false",
    DASHBOARD_PASSWORD: fixturePassword, MONID_API_KEY: "fixture-key", ENRICHMENT_ENABLED: "false",
    CALLKARO_API_KEY: "fixture-key", CALLKARO_AGENT_ID: "fixture-agent", TEST_CALL_COUNTRY_CODES: "+91",
    TEST_CALL_DAILY_CAP: "1", TEST_PHONE_NUMBER: testerPhone, ALLOW_LIVE_CALLS: "false",
    JUDGE_ENABLED: "true", OPENAI_API_KEY: "fixture-key", OPENAI_RESUME_MODEL: "fixture-resume",
    OPENAI_JUDGE_MODEL: "fixture-judge", RESUME_MAX_BYTES: "4194304",
  };
  for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", async (input: URL | string, options?: RequestInit) => {
    const url = new URL(input);
    // Supabase adds /rest/v1; bare PostgREST serves the same API at /.
    if (url.origin === origin && url.pathname.startsWith("/rest/v1/")) {
      url.pathname = url.pathname.slice("/rest/v1".length);
      const response = await nativeFetch(url, options);
      recorded.push({
        endpoint: url.pathname, method: options?.method ?? "GET", status: response.status,
        empty: (await response.clone().text()) === "",
      });
      return response;
    }
    if (url.href === "https://api.callkaro.ai/call/outbound") {
      dials++;
      return Response.json({ status: "done", call_sid: callEndedFixture.data.callSid });
    }
    if (url.href === "https://api.openai.com/v1/responses") {
      const { model } = JSON.parse(String(options?.body));
      if (model === "fixture-resume") return modelResponse({
        headline: "Developer", education: { college: null, year: null }, experience: [], projects: [],
        skills: ["Postgres"], probe_topics: ["Postgres"],
      });
      if (model === "fixture-judge") return modelResponse({
        technical_score: 4, communication_score: 3, recommendation: "shortlist", evidence: [], confidence: 0.8,
      });
    }
    throw new Error("Unexpected network request in local PostgREST verification.");
  });
  return { repo: new SupabaseRepository(origin, token), recorded, dialCount: () => dials };
}

async function verifyReservations(repo: SupabaseRepository, origin: string, token: string, testerId: string) {
  const testContext = { params: Promise.resolve({ id: testerId }) };
  const request = (phone: string, consent: boolean, key: string) => new Request("http://localhost/api/test-call", {
    method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify({ mode: "test", phone, consent }),
  });
  const applicant = await repo.createCandidate({ phone: applicantPhone });
  const changed = await dial(request(applicantPhone, true, "changed"), testContext);
  expect(changed.status).toBe(409);
  expect(await changed.json()).toMatchObject({ error: { code: "test_destination_changed" } });
  const noConsent = await dial(request(testerPhone, false, "no-consent"), testContext);
  expect(noConsent.status).toBe(400);
  expect(await noConsent.json()).toMatchObject({ error: { code: "test_consent_required" } });

  const dbNoConsent = await nativeFetch(`${origin}/rpc/begin_test_call`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      target_id: testerId, request_key: "rpc-no-consent", expected_phone: testerPhone, test_number: testerPhone,
      consent: false, daily_cap: 1,
    }),
  });
  expect(dbNoConsent.status).toBe(400);
  expect(await dbNoConsent.json()).toMatchObject({ message: "Invalid test call reservation" });

  const dialed = await dial(request(testerPhone, true, "valid"), testContext);
  expect(dialed.status).toBe(200);
  const queued = await dialed.json();
  expect(await repo.getCall(queued.callId)).toMatchObject({
    mode: "test", test_consent: true, test_consent_at: expect.any(String),
  });
  const replay = await dial(request(testerPhone, true, "valid"), testContext);
  expect(await replay.json()).toEqual(queued);
  const other = await repo.createCandidate({ phone: "+919876543212" }, true);
  const cap = await dial(request(other.phone, true, "new"), { params: Promise.resolve({ id: other.id }) });
  expect(cap.status).toBe(429);
  expect(await cap.json()).toMatchObject({ error: { code: "test_daily_limit" } });
  expect((await repo.listCandidates()).map(({ id }) => id)).toEqual([applicant.id]);
  const shared = await repo.createCandidate({ phone: applicantPhone }, true);
  const sharedDial = await repo.beginOutboundCall(shared.id, "test", "shared", {
    expectedPhone: applicantPhone, testNumber: applicantPhone, consent: true, testDailyCap: 2,
  });
  expect(sharedDial.kind).toBe("created");
  expect(await repo.candidateCalls(applicant.id)).toEqual([]);
  console.log("Test calls: verified consent rejection and persistence, shared applicant number, changed destination, replay, and global cap.");
  return queued.callId as string;
}

it("runs real PostgREST against migrated embedded Postgres", async () => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 1 });
  let postgrest: Awaited<ReturnType<typeof startPostgrest>> | undefined;
  try {
    const migrations = "supabase/migrations";
    const files = (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort();
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role authenticator noinherit login;
      grant anon, service_role to authenticator;
    `);
    for (const file of files) await db.exec(await readFile(join(migrations, file), "utf8"));
    await socket.start();
    const secret = randomBytes(32).toString("hex");
    postgrest = await startPostgrest(socket, secret);
    const token = localServiceToken(secret);
    const { repo, recorded, dialCount } = connectRepository(postgrest.origin, token);
    console.log(`${postgrest.version} connected to in-memory Postgres with ${files.length} migrations.`);

    for (const enrichment of [false, true]) {
      const settings = await patchSettings(new Request("http://localhost/api/settings", {
        method: "PATCH", body: JSON.stringify({ enrichment }),
      }));
      expect(settings.status).toBe(200);
      expect(await settings.json()).toMatchObject({ flags: { enrichment } });
    }
    expect(await repo.getEnrichmentSetting()).toBe(true);
    console.log("Settings PATCH: saved enrichment through real PostgREST and read back true.");

    const tester = await repo.createCandidate({ phone: testerPhone, name: "PostgREST fixture" }, true);
    const context = { params: Promise.resolve({ id: tester.id }) };
    const form = new FormData();
    form.set("file", new File([pdf("Developed with Postgres")], "fixture.pdf", { type: "application/pdf" }));
    const upload = await uploadResume(new Request("http://localhost/api/resume", { method: "POST", body: form }), context);
    expect(upload.status).toBe(200);
    const stored = await upload.json();
    expect(stored).toMatchObject({ filename: "fixture.pdf", summary: { probe_topics: ["Postgres"] } });
    const persisted = await repo.getResume(tester.id);
    expect(persisted).toMatchObject({ filename: stored.filename, summary: stored.summary });
    expect(Date.parse(persisted?.updatedAt ?? "")).toBe(Date.parse(stored.updatedAt));
    const removed = await deleteResume(new Request("http://localhost/api/resume", { method: "DELETE" }), context);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ resume: null });
    expect(await repo.getResume(tester.id)).toBeNull();
    console.log("Resume: uploaded a fixture PDF, read the persisted summary, and deleted the row.");

    const callId = await verifyReservations(repo, postgrest.origin, token, tester.id);
    expect(dialCount()).toBe(1);
    const { call } = parseCallEnded(webhookEnvelopeSchema.parse(callEndedFixture));
    await repo.ingestEndedCall(call, { callId, candidateId: tester.id });
    const judgeRequest = new Request("http://localhost/api/judge", {
      method: "POST", headers: { Cookie: `${dashboardCookieName}=${createDashboardSession(fixturePassword)}` },
    });
    const judgeContext = { params: Promise.resolve({ id: callId }) };
    expect((await judge(judgeRequest, judgeContext)).status).toBe(200);
    const secondJudge = await judge(judgeRequest, judgeContext);
    expect(secondJudge.status).toBe(429);
    const delay = secondJudge.headers.get("Retry-After");
    expect(Number(delay)).toBeGreaterThan(0);
    expect(await secondJudge.json()).toMatchObject({
      error: { code: "judge_cooldown", retry_after_seconds: Number(delay) },
    });
    expect((await repo.getCall(callId))?.judge?.technical_score).toBe(4);
    console.log(`Judge: saved the fixture judgment and returned a ${delay}s cooldown on rerun.`);

    const writes = [
      ["POST", "/app_settings"], ["POST", "/candidate_resumes"],
      ["DELETE", "/candidate_resumes"], ["POST", "/rpc/save_call_judge"],
    ];
    for (const [method, endpoint] of writes) {
      const response = recorded.find((entry) => entry.method === method && entry.endpoint === endpoint);
      expect(response?.status).toBeGreaterThanOrEqual(200);
      expect(response?.status).toBeLessThan(300);
      expect(response?.empty).toBe(true);
      console.log(`  ${method} ${endpoint}: ${response?.status} (empty body)`);
    }
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await postgrest?.stop();
    await socket.stop();
    await db.close();
  }
}, 30000);
