import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("applies the extras migrations over the deployed schema and preserves existing behavior", async () => {
  const db = new PGlite();
  try {
    const migrations = resolve("supabase/migrations");
    const files = (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort();
    const apply = async (file: string) => db.exec(await readFile(resolve(migrations, file), "utf8"));
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    expect(files.filter((file) => file.startsWith("20261218"))).toHaveLength(15);
    for (const file of files.filter((file) => file.startsWith("20261218"))) await apply(file);
    const applicant = "+919876543210";
    const tester = "+919876543211";
    const secondNumber = "+919876543212";
    const insertCandidate = async (phone: string, test = false) => (
      await db.query<{ id: string }>(
        test ? "insert into candidates(phone, self_test) values ($1, true) returning id"
          : "insert into candidates(phone) values ($1) returning id",
        [phone],
      )
    ).rows[0].id;
    const applicantId = await insertCandidate(applicant);
    await db.query("insert into calls(candidate_id, mode, status) values ($1, 'test', 'ended')", [applicantId]);
    await db.exec("insert into judge_daily_usage values (current_date, 1000)");
    const legacyId = await insertCandidate("+919876543299");
    await db.query("insert into calls(candidate_id, mode, status) values ($1, 'test', 'queued')", [legacyId]);

    for (const file of files.filter((file) => file.startsWith("20261219"))) await apply(file);
    await db.exec("set role service_role");
    const scalar = async <T>(sql: string, params: unknown[] = []) =>
      (await db.query<{ value: T }>(sql, params)).rows[0].value;
    expect(await scalar("select count(*)::int as value from calls where candidate_id = $1", [applicantId])).toBe(1);
    expect(await scalar("select reserve_judge_attempt('legacy', 0) as value")).toBe("reserved");
    await db.exec("update judge_cooldowns set attempted_at = clock_timestamp() - interval '30 seconds' where call_key = 'legacy'");
    expect(await scalar("select reserve_judge_attempt('legacy') as value")).toEqual({
      status: "cooldown", retry_after_seconds: 30,
    });
    expect(await scalar("select reserve_judge_attempt('second') as value")).toEqual({ status: "reserved" });
    expect(await scalar("select attempts as value from judge_daily_usage")).toBe(1000);
    await db.exec("insert into app_settings(key, value) values ('enrichment', 'true')");
    expect(await scalar("select value from app_settings where key = 'enrichment'")).toBe(true);

    const profileIds = await Promise.all(Array.from({ length: 4 }, () => insertCandidate(tester, true)));
    const otherId = await insertCandidate(secondNumber, true);
    expect(await scalar("select count(*)::int as value from candidate_summaries")).toBe(2);
    expect(await scalar("select self_test as value from screening_profiles where id = $1", [profileIds[0]])).toBe(true);

    type Reservation = { kind: string; callId: string };
    const reserve = (id: string, expected: string, destination: string, cap = 30, key: string | null = "first", consent = true) =>
      scalar<Reservation>("select begin_test_call($1, $2, $3, $4, $5, $6) as value", [
        id, key, expected, destination, consent, cap,
      ]);
    await expect(reserve(profileIds[0], tester, tester, 30, "denied", false)).rejects.toThrow("Invalid test call reservation");
    expect((await reserve(profileIds[0], applicant, tester)).kind).toBe("candidate_phone_changed");
    expect((await reserve(profileIds[0], tester, secondNumber)).kind).toBe("test_destination_changed");
    expect((await reserve(applicantId, applicant, applicant)).kind).toBe("test_destination_conflict");
    expect((await reserve(legacyId, "+919876543299", tester, 30, null)).kind).toBe("reused");
    const conflictId = await insertCandidate(secondNumber);
    expect((await reserve(otherId, secondNumber, secondNumber)).kind).toBe("test_destination_conflict");
    await db.query("delete from candidates where id = $1", [conflictId]);

    const results = await Promise.all(profileIds.map((id) => reserve(id, tester, tester)));
    expect(results.map((result) => result.kind)).toEqual(["created", "created", "created", "created"]);
    expect(await reserve(profileIds[0], tester, tester)).toMatchObject({ kind: "reused", callId: results[0].callId });
    expect(await scalar("select test_consent and test_consent_at is not null as value from calls where id = $1",
      [results[0].callId])).toBe(true);
    expect((await reserve(otherId, secondNumber, secondNumber, 6)).kind).toBe("test_daily_limit");
    await db.query("update calls set created_at = date_trunc('day', now(), 'UTC') - interval '1 second' where id = $1", [results[0].callId]);
    expect((await reserve(otherId, secondNumber, secondNumber, 6)).kind).toBe("created");

    expect(await scalar<Reservation>("select begin_outbound_call($1, 'live', 'legacy', $2, null) as value",
      [applicantId, applicant])).toMatchObject({ kind: "created" });
    await db.query(
      "insert into candidate_resumes(candidate_id, extracted_text, summary, filename, byte_size) values ($1, 'text', '{}', 'test.pdf', 100)",
      [profileIds[0]],
    );
    await db.query("delete from candidates where id = $1", [profileIds[0]]);
    expect(await scalar("select count(*)::int as value from candidate_resumes")).toBe(0);

    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      for (const table of ["candidate_resumes", "app_settings", "screening_profiles"]) {
        await expect(db.query(`select * from ${table}`)).rejects.toThrow("permission denied");
      }
      await expect(db.query("select reserve_judge_attempt('unauthorized')")).rejects.toThrow("permission denied");
      await expect(reserve(otherId, secondNumber, secondNumber)).rejects.toThrow("permission denied");
    }
  } finally {
    await db.close();
  }
}, 20000);
