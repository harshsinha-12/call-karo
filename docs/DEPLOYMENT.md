# Deployment runbook

Step-by-step checklist to take the HireRight SDE Screener from a merged `main` to a deployed app plus two recorded assignment calls. Work top to bottom.

Legend: **[OWNER]** only the repo owner can do it (accounts, secrets, dashboards). **[CODE]** a fact verified in this repo. Nothing here needs a real call or credential to read.

```mermaid
flowchart LR
  S[1 Supabase] --> E[2 Env vars]
  E --> V[3 Vercel deploy]
  V --> C[4 CallKaro agent + webhook]
  C --> R[5 Test calls + submission]
```

## 0. Before you start

- [ ] **[OWNER]** Accounts ready: Supabase, Vercel (linked to GitHub), CallKaro (app.callkaro.ai), OpenAI. Monid is optional (only for GitHub/LinkedIn enrichment).
- [ ] **[OWNER]** A phone you control that can receive a call. This becomes `TEST_PHONE_NUMBER` (E.164, for example `+919876543210`).
- [ ] **[CODE]** Node `>=22.13.0` is required (`package.json` `engines`). On Vercel set Node.js 22.x.
- [ ] Pull the latest `main`: `git checkout main && git pull`.

---

## 1. Supabase

### 1.1 Create the project

- [ ] **[OWNER]** Create a Supabase project. Pick a region close to where you will run Vercel functions (Mumbai if you call India numbers). Postgres 15 or later is required (the views use `security_invoker`); new projects satisfy this.
- [ ] **[OWNER]** Save the database password somewhere safe (needed by `supabase link`).

### 1.2 Apply the migrations, in this exact order

Every file is wrapped in `begin; ... commit;`, so a failed file rolls back cleanly. Do not skip or reorder: later files replace functions and views from earlier ones.

| # | File | What it does |
| --- | --- | --- |
| 1 | `20261218000100_screening.sql` | Creates `candidates`, `calls`, `enrichments`, the `calls_candidate_history` index, the `candidate_summaries` view, enables RLS, grants only to `service_role`. |
| 2 | `20261218000200_outbound.sql` | Adds RPC `settle_outbound_call` (links a dialed call to the provider SID). |
| 3 | `20261218000300_webhook.sql` | Adds `calls.raw_webhook`, RPC `ingest_ended_call` (idempotent webhook ingest), and a revised `settle_outbound_call`. |
| 4 | `20261218000400_judge.sql` | Adds `call_judge_attempts` and RPC `save_call_judge`. |
| 5 | `20261218000500_enrichment_budget.sql` | Adds `monid_daily_usage`, `monid_enrichment_leases`, RPCs `reserve_enrichment` and `finish_enrichment`. |
| 6 | `20261218000600_call_rate_limit.sql` | Adds `call_rate_limits` and RPC `take_call_rate_slot` (outbound call throttle). |
| 7 | `20261218000700_screening_review.sql` | Adds the `verified_enrichments` view, rewrites `candidate_summaries` and `reserve_enrichment`. |
| 8 | `20261218000800_call_mode_summaries.sql` | Rewrites `candidate_summaries` to expose latest live and latest test call separately. |
| 9 | `20261218000900_outbound_idempotency.sql` | Adds `calls.outbound_idempotency_key`, a unique index, and RPC `begin_outbound_call` (3 args). |
| 10 | `20261218001000_linkedin_enrichment.sql` | Rewrites `verified_enrichments`, adds RPC `reserve_profile_enrichment` (GitHub + LinkedIn). |
| 11 | `20261218001100_judge_budget.sql` | Adds `judge_daily_usage`, `judge_cooldowns`, RPC `reserve_judge_attempt` (daily cap + per-call cooldown). |
| 12 | `20261218001200_call_list_candidate_edits.sql` | Adds the `call_list` view, RPCs `update_screening_candidate` and `finish_profile_enrichment`. |
| 13 | `20261218001300_dashboard_login_limits.sql` | Adds `dashboard_login_limits` and RPC `allow_dashboard_login` (2 args, shared login rate limit). |
| 14 | `20261218001400_outbound_phone_check.sql` | Adds the 5-arg `begin_outbound_call` (phone-changed and test-destination checks). |
| 15 | `20261218001500_login_address_fallback.sql` | Adds the 3-arg `allow_dashboard_login` (unknown-IP fallback bucket). |
| 16 | `20261219100000_judge_cooldown.sql` | Retains the judge cooldown and removes daily enforcement. |
| 17 | `20261219100100_app_settings.sql` | Stores the dashboard enrichment switch. |
| 18 | `20261219100200_test_calls.sql` | Adds test profiles, consent and atomic test call quotas. |
| 19 | `20261219100300_candidate_resumes.sql` | Stores extracted resume text and summaries. |
| 20 | `20261219100400_test_call_applicant_number.sql` | Lets a test call ring a number that is saved on an applicant. |

**Preferred path: the Supabase GitHub integration. Fallback: `supabase db push` or the SQL editor.**

#### Decision rule (read first, do not mix paths)

- [ ] **[OWNER]** Pick exactly one path for the first apply:
  - **Path 1 (recommended): let the integration apply everything.** Do not run any migration by hand. Nothing in the production database may come from the SQL editor first.
  - **Path 2 (fallback): apply by hand, then tell Supabase they are applied.** Apply the outstanding migrations with `supabase db push` or the SQL editor, then mark every version as applied (see "Marking versions applied" below) **before** relying on the integration. Otherwise it will try to re-run them.
- **Why:** most files use plain `create` (not `if not exists`), so a re-run fails on "already exists". The Supabase docs say a history version with no matching file fails the step, and a failed migrate step stops the deploy.
- **If the database already has some of these objects** (a half-applied manual run, or an earlier attempt): do not retry blindly. Check what is applied (queries in 1.3), check the failed run in the Supabase dashboard, then either mark the already-applied versions with `migration repair` or reset the empty project. A migration file is wrapped in `begin; ... commit;`, so a failed file leaves nothing partial, but earlier files in the same run may already be committed.

#### Path 1: GitHub integration (recommended)

**[OWNER] state reported for this project:** integration connected to `harshsinha-12/call-karo`, working directory `.`, "Deploy to production" ON, production branch `main`. The 15 migrations are already on `main`.

- [ ] **What it does:** when you push or merge to `main`, it applies new files in `supabase/migrations` to the linked production project and records them in `supabase_migrations.schema_migrations`. **Source:** the docs say "Enable the Deploy to production option ... to automatically deploy changes when you push or merge to production branch", and list "New migrations are applied" among the deployed changes ([GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration), [Branching](https://supabase.com/docs/guides/deployment/branching)).
- [ ] **Does saving the setting apply the existing 15 migrations immediately?** Not stated. The documented trigger is a push or merge to the production branch; I found no statement that enabling or saving the setting runs a deploy. **Unsure, so verify instead of assuming:**
  1. Supabase Dashboard > Database > Migrations (and the GitHub integration page for the latest run): are versions 20261218000100 to 20261218001500 listed?
  2. Run in the SQL editor:

```sql
select version, name from supabase_migrations.schema_migrations order by version;
-- expect 15 rows, 20261218000100 ... 20261218001500
```

  3. If the list is empty, the integration has not applied them yet. Merge any commit to `main` (this runbook PR counts) and recheck. Do **not** also paste the files by hand.
  4. If the run shows a failed step, open it, read the error, and follow the decision rule above. Do not retry blindly.
- [ ] **config.toml:** the repo has none, and that is not documented as required. The working-directory rule is "Enter `.` when `supabase/` is at the repository root", which matches this repo. Without a config file the docs say the configure step "only turns on Database Webhooks"; migrations are a separate step. Verify by watching the first run succeed. **Optional follow-up (not part of this PR):** run `supabase init` and commit the generated `supabase/config.toml` so the CLI and the integration share one config; the docs' own setup flow uses `supabase init`.
- [ ] **Preview branches:** if Supabase Branching is enabled (the docs describe it as isolated preview environments per pull request; I could not confirm pricing from the docs), PRs get a preview branch that runs the migrations on a throwaway database. If Branching is not enabled, the integration still deploys pushes to `main` ("You can deploy directly from GitHub on any plan"); PRs simply get no preview environment. What a PR check shows when Branching is off is not documented. The assignment demo only needs the production project, so Branching is not required.
- [ ] **Future migrations are production changes.** Any later PR that adds a file under `supabase/migrations` is applied to production automatically on merge to `main`. Review it like a production deploy: read the SQL, check it is additive or reversible, use a timestamp newer than `20261218001500`, and never edit an already-merged migration (add a new one). The docs recommend a required check for the Supabase integration to block merges when migration checks fail; consider enabling it in GitHub branch protection.
- [ ] **The integration does not set env vars.** `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` still have to be copied into Vercel (section 1.4 and 2). The integration deploys schema only.

#### Marking versions applied (Path 2 only)

After applying by hand, record each version so the integration treats it as done. Needs `supabase link` first (see Path 3).

```sh
for v in 20261218000100 20261218000200 20261218000300 20261218000400 20261218000500 \
         20261218000600 20261218000700 20261218000800 20261218000900 20261218001000 \
         20261218001100 20261218001200 20261218001300 20261218001400 20261218001500; do
  supabase migration repair --status applied "$v"
done
supabase migration list   # local and remote columns must match for applied migrations
```

The three Supabase pages I read do not mention `migration repair`; this is the CLI's documented history-repair command, so confirm with `supabase migration repair --help` on your CLI version.

#### Path 3: Supabase CLI (fallback)

- [ ] Install the CLI (`brew install supabase/tap/supabase`) and log in: `supabase login`.
- [ ] From the repo root: `supabase link --project-ref <project-ref>` (ref is in the project URL `https://<project-ref>.supabase.co`; enter the DB password when asked).
- [ ] Preview: `supabase db push --dry-run`. It must list the outstanding files in the order above.
- [ ] Apply: `supabase db push`. This records versions in `supabase_migrations.schema_migrations`, so the integration will see them as applied.
- [ ] Note: the repo has no `supabase/config.toml`. If the CLI complains about a missing project config, run `supabase init` once. That creates untracked files; do not commit them to this PR.

#### Path 4: SQL editor (last resort)

- [ ] Supabase > SQL Editor > New query. For each file 1 to 15 in order: paste the whole file, Run, confirm "Success" before the next.
- [ ] If one fails, stop. The file rolled back. Fix the cause, then re-run only that file and continue.
- [ ] This path writes **no** migration history. You must run the "Marking versions applied" loop afterwards, or the integration will re-run and fail on the next push to `main`.

### 1.3 Verify (run in the SQL editor)

- [ ] Migration history lists all versions through `20261219100300`:

```sql
select version from supabase_migrations.schema_migrations order by 1;
```

- [ ] Tables exist (expect 10 rows):

```sql
select table_name from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE' order by 1;
-- call_judge_attempts, call_rate_limits, calls, candidates, dashboard_login_limits,
-- enrichments, judge_cooldowns, judge_daily_usage, monid_daily_usage, monid_enrichment_leases
```

- [ ] Views exist (expect `call_list`, `candidate_summaries`, `verified_enrichments`):

```sql
select table_name from information_schema.views where table_schema = 'public' order by 1;
```

- [ ] RLS is on for every table (expect `rowsecurity = true` for all 10):

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
```

- [ ] RPCs exist (expect 15 rows: `begin_outbound_call` and `allow_dashboard_login` appear twice each, once per signature; the migrations contain no `drop function`, so the older overloads remain):

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' order by 1, 2;
-- allow_dashboard_login x2, begin_outbound_call x2, finish_enrichment, finish_profile_enrichment,
-- ingest_ended_call, reserve_enrichment, reserve_judge_attempt, reserve_profile_enrichment,
-- save_call_judge, settle_outbound_call, take_call_rate_slot, update_screening_candidate
```

- [ ] Only `service_role` may execute the RPCs (expect no `anon` or `authenticated` grants):

```sql
select routine_name, grantee from information_schema.routine_privileges
where routine_schema = 'public' and grantee in ('anon', 'authenticated');
-- expect zero rows
```

### 1.4 Copy the keys

- [ ] **[OWNER]** Project Settings > API (or Data API): copy the **Project URL** into `SUPABASE_URL`.
- [ ] **[OWNER]** Copy the **service-role key** (or the newer `sb_secret_...` secret key) into `SUPABASE_SERVICE_ROLE_KEY`. **[CODE]** `lib/supabase-repository.ts` accepts both: `sb_secret_` keys are sent as `apikey` only, legacy JWT keys also as a Bearer token.
- [ ] The GitHub integration does not copy these for you. Paste both into Vercel (section 3) yourself.
- [ ] **Warning:** the service-role key bypasses RLS. It is server-only. Never put it in a `NEXT_PUBLIC_*` variable, the browser, a screenshot, or git. The app never needs the anon key.

### 1.5 Seed and demo data

- [ ] **[CODE]** There is no SQL seed and no seed script for Supabase. `lib/seed.ts` holds the 12 fake "Sample" applicants, and they are loaded only by the in-memory repository, which is used when `DEMO_MODE=true` or when either Supabase variable is missing (`lib/env.ts`, `lib/repository.ts`). Persistent mode starts empty.
- [ ] For real data, add applicants via the dashboard "Add applicant" dialog or `POST /api/candidates` (E.164 phone required). For the two assignment calls you only need one or two applicants whose phone is **not** your `TEST_PHONE_NUMBER`.
- [ ] Do not use demo mode on Vercel for real calls: its state is per-instance memory, resets on cold start, and outbound calls are simulated (`callKaroConfig` is skipped in demo).

---

## 2. Environment variables

**[CODE]** Complete list from `grep process.env` across the repo (`app/`, `lib/`, `scripts/`, `proxy.ts`). Booleans are compared to the exact string `true`.

| Variable | Required? | Breaks without it | Safe default | Where to get it | Example format |
| --- | --- | --- | --- | --- | --- |
| `DEMO_MODE` | Yes, set explicitly | `true` (the `.env.example` value) forces the in-memory fake repo and simulated calls even with Supabase set | `false` in any real deploy | You choose | `false` |
| `SUPABASE_URL` | Yes (persistent mode) | Missing silently switches the whole app to demo mode | none | Supabase > Settings > API | `https://abcd1234.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (persistent mode) | Same silent demo fallback; also shared judge cooldown and login limit | none | Supabase > Settings > API | `eyJ...` or `sb_secret_...` |
| `DASHBOARD_PASSWORD` | Yes | Dashboard pages and `/api/*` return 503 `dashboard_unconfigured`; login impossible | none | You choose; long and random | `correct-horse-battery-staple-92` |
| `DASHBOARD_AUTH_DISABLED` | Optional | `true` opens the dashboard and APIs to anyone (all applicant data included). With `ALLOW_LIVE_CALLS=true`, anyone with the link can also place live calls. Test calls to saved applicant numbers and applicant phone edits stay refused | `false` | You choose | `false` |
| `CALLKARO_API_KEY` | Yes for real calls | Outbound calls fail with 503 `callkaro_unconfigured` | none | app.callkaro.ai API settings | `ck_...` (opaque) |
| `CALLKARO_AGENT_ID` | Yes for real calls | Same 503 | none | app.callkaro.ai agent page | opaque id |
| `CALLKARO_WEBHOOK_SECRET` | Yes | Webhook returns 503 `webhook_unconfigured`; no call results are ever stored | none | You generate: `openssl rand -hex 32` | 64 hex chars |
| `TEST_PHONE_NUMBER` | Optional | Fallback when a test call omits a phone | none | Your own phone | `+919876543210` |
| `ALLOW_LIVE_CALLS` | Optional | Live tab stays locked (403 `live_call_forbidden`) | `false` | You choose | `false` |
| `JUDGE_ENABLED` | Optional | No automatic judging; `POST /api/calls/[id]/judge` returns 404 `judge_disabled`; judge UI hidden | `false` when unset | You choose | `true` |
| `OPENAI_API_KEY` | Needed if judge is on | Judge attempts fail with 503 `judge_unconfigured`, recorded in `calls.judge_error` | none | platform.openai.com | `sk-...` |
| `OPENAI_JUDGE_MODEL` | Needed if judge is on | Same 503. No default in code | none | OpenAI model list; must support strict structured outputs (Responses API) | a model id you have access to |
| `ENRICHMENT_ENABLED` | Optional | Default enrichment switch before a dashboard override | `false` | You choose | `false` |
| `MONID_API_KEY` | Needed if enrichment is on | 503 `monid_unconfigured` | none | Monid dashboard | opaque |
| `MONID_DAILY_CAP` | Optional | Invalid value gives 503 `monid_unconfigured`; `0` allows cached results only | `50` | You choose | `50` |
| `TRUST_PROXY` | Optional, not on Vercel | Ignored on Vercel. Elsewhere `true` trusts `X-Forwarded-For` for the login limit | `false` | You choose | `false` |
| `DASHBOARD_TRUSTED_CLIENT_IP_HEADER` | Optional, not on Vercel | Ignored on Vercel. Elsewhere names a trusted single-IP header | empty | Your proxy config | `X-Dashboard-Client-IP` |
| `NEXT_PUBLIC_SITE_URL` | Optional | Open Graph / Twitter image URLs point at `http://localhost:3000` | `http://localhost:3000` | Your public URL | `https://screener.example.com` |
| `VERCEL` | Auto, do not set | Set to `1` by Vercel. Switches client-IP source and makes hosted judging require Supabase | n/a | Vercel | `1` |
| `NODE_ENV` | Auto, do not set | `production` on build makes the session cookie `Secure` | n/a | Next.js | `production` |

Notes:

- `NEXT_PUBLIC_SITE_URL` is read in `app/layout.tsx` but is not in `.env.example` or the README (see Discrepancies).
- `scripts/send-test-webhook.ts` also reads `CALLKARO_WEBHOOK_SECRET` (from `.env.local`); it is local-only.
- Changing `DASHBOARD_PASSWORD` invalidates all existing dashboard cookies (it is the signing key).
- `.env.example` ships `DASHBOARD_PASSWORD=demo-only-not-a-secret`. Never deploy that value.

### 2.1 Profile A - safe first deploy (test mode only)

Goal: prove the plumbing with zero risk of dialing a real applicant.

```text
DEMO_MODE=false
SUPABASE_URL=<project url>
SUPABASE_SERVICE_ROLE_KEY=<service-role key>
DASHBOARD_PASSWORD=<long random>
CALLKARO_API_KEY=<key>
CALLKARO_AGENT_ID=<agent id>
CALLKARO_WEBHOOK_SECRET=<openssl rand -hex 32>
TEST_PHONE_NUMBER=<your phone, E.164>
ALLOW_LIVE_CALLS=false
JUDGE_ENABLED=true
OPENAI_API_KEY=<key>
OPENAI_JUDGE_MODEL=<model id>
ENRICHMENT_ENABLED=false
MONID_DAILY_CAP=0
```

Leave `TRUST_PROXY` and `DASHBOARD_TRUSTED_CLIENT_IP_HEADER` unset. Skip `MONID_API_KEY` until you want enrichment.

### 2.2 Profile B - demo recording

Same as Profile A with these changes, so the recording shows judge scores and the report page:

- `JUDGE_ENABLED=true` with valid `OPENAI_API_KEY` and `OPENAI_JUDGE_MODEL` (the judge scores only appear if this works).
- `ALLOW_LIVE_CALLS=false` still. The two assignment calls are placed in **Test** mode to your own phone, so live calling is never needed.
- Optional: `ENRICHMENT_ENABLED=true`, `MONID_API_KEY`, `MONID_DAILY_CAP=5` if you want the priority card in the video. Use applicants with real GitHub URLs; demo-style `example.invalid` URLs will fail.
- `NEXT_PUBLIC_SITE_URL=https://<your-domain>` so link previews are right.

### 2.3 Trusted client IP on Vercel

**[CODE]** `lib/dashboard-login-limit.ts`, `trustedClientAddress()`:

- When `VERCEL=1` (automatic on Vercel) the code reads only `x-vercel-forwarded-for`. `TRUST_PROXY` and `DASHBOARD_TRUSTED_CLIENT_IP_HEADER` are ignored there.
- So on Vercel: [ ] leave `TRUST_PROXY=false` (or unset) and [ ] leave `DASHBOARD_TRUSTED_CLIENT_IP_HEADER` empty. Setting them does nothing but adds confusion.
- If you put another proxy or CDN in front of Vercel, the limiter sees the proxy's IP via `x-vercel-forwarded-for`, so all users share one budget (5 attempts per 5 minutes). Avoid that setup.
- Off Vercel only: `TRUST_PROXY=true` requires the proxy to overwrite `X-Forwarded-For` with a single IP; or set the dedicated header variable. With neither, clients share the user-agent-hash bucket plus a 30-attempt ceiling.

---

## 3. Vercel

- [ ] **[OWNER]** Vercel > Add New > Project > import `harshsinha-12/call-karo` from GitHub.
- [ ] Framework preset: **Next.js** (auto-detected; there is no `vercel.json` or `next.config`). Root directory: repo root.
- [ ] Build and install commands: leave defaults. **[CODE]** `package.json`: install `npm ci` (lockfile is `package-lock.json`), build `next build`, start `next start`. Do not override.
- [ ] Node.js version: Project Settings > General > **22.x** (repo requires `>=22.13.0`).
- [ ] Environment variables: Project Settings > Environment Variables. Add every variable of Profile A. Tick **Production** for all of them. Tick **Preview** only if you want preview deployments to work; if you do, use a separate Supabase project or the same one knowingly, since previews would share data and caps. Never mark secrets as exposed to the browser.
- [ ] Region: Project Settings > Functions > pick the region nearest your Supabase project. Supabase calls have a 6 second timeout each (`AbortSignal.timeout(6000)`), so cross-continent latency hurts.
- [ ] Deployment Protection: CallKaro must reach `/api/webhooks/callkaro` without a Vercel login. Use the **Production** domain, and either disable Vercel Authentication for Production or exempt that route. A protected preview URL will answer the webhook with a 401/redirect from Vercel before the app sees it.
- [ ] Deploy. Note the production URL, for example `https://call-karo.vercel.app`.
- [ ] Redeploy after any env change (variables apply to new deployments only).

**Function duration (verified in code):** `maxDuration = 45` on `app/api/webhooks/callkaro/route.ts` and `app/api/calls/[id]/judge/route.ts`; `40` on `app/api/candidates/[id]/enrich/route.ts`. The judge call to OpenAI has a 22 second timeout and Monid a 12 second timeout. The webhook runs the judge inside `after()` after it has already returned 200, but the function stays alive only until `maxDuration`. Confirm your Vercel plan allows a 45 second function duration; if you see timeouts, check the plan limits.

### 3.1 Smoke test

`/api/settings` is behind dashboard auth (`proxy.ts` protects everything under `/api/` except `/api/auth/login` and `/api/webhooks/callkaro`), so authenticate first.

- [ ] Open `https://<domain>/` - landing page renders.
- [ ] Open `/login` - passcode form renders.
- [ ] Sign in with `DASHBOARD_PASSWORD` - lands on `/dashboard`, empty candidate list (persistent mode starts empty).
- [ ] Open `/dashboard/settings` - shows webhook URL, masked test phone (`•••• 1234`), flags.
- [ ] Or from a terminal (replace values; the username is literally `hr`):

```sh
curl -s -u "hr:$DASHBOARD_PASSWORD" https://<domain>/api/settings
# expect: {"flags":{"judge":true,"enrichment":false,"liveCalls":false,"demo":false},"testPhoneMasked":"•••• 1234"}
```

- [ ] `demo` must be `false`. If it is `true`, `DEMO_MODE` is still `true` or a Supabase variable is missing or misspelled.
- [ ] `testPhoneMasked` must not be `null` (null means `TEST_PHONE_NUMBER` is missing or not E.164).
- [ ] Webhook reachability (should be 401, which proves the secret check is live and Vercel protection is not in the way):

```sh
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<domain>/api/webhooks/callkaro -H 'content-type: application/json' -d '{}'
# 401 = good. 503 = CALLKARO_WEBHOOK_SECRET not set in this deployment. 401/HTML from Vercel = deployment protection.
```

### 3.2 What to check in Vercel logs

Project > Logs (Runtime), filter by path:

- `/api/webhooks/callkaro`: status 200 on deliveries. The route logs only `Unhandled API error <name>` for 500s and `Post-call judge failed <code>` for judge failures (error codes only, no transcript).
- `/api/candidates/[id]/call`: `Could not link accepted outbound call <id>` means CallKaro accepted the dial but the DB link failed (response was 202).
- 429 from `/api/auth/login` means the login rate limit tripped.
- Expect no secrets or transcripts in logs by design.

---

## 4. CallKaro

### 4.1 Create the agent

- [ ] **[OWNER]** In app.callkaro.ai create a new agent named exactly **`HireRight SDE Screener`** (case, spacing and no suffix; this exact name goes in the submission email).
- [ ] **[OWNER]** Configure the prompt, voice, and Hindi/English behaviour per the assignment brief.
- [ ] **[OWNER]** Copy the agent's ID into `CALLKARO_AGENT_ID` (Vercel env). **[OWNER]** Create an API key and put it in `CALLKARO_API_KEY`. These come from the CallKaro dashboard; this repo cannot tell you where the buttons are.
- [ ] Add post-call extraction variables. **[CODE]** `lib/post-call.ts` reads these names (case, spaces and punctuation ignored; aliases in parentheses): `call_outcome` (`outcome`), `interview_completed` (`completed`), `language_used` (`language`; values `english`/`hindi`/`hinglish`), `callback_time`, `name_confirmed`, `college` (`college_name`, `university`), `graduation_year` (`grad_year`), `city`, `notice_period`, `notice_period_days`, `details_corrected`, `technical_score` (`tech_score`), `communication_score`, `project_ownership` (`strong`/`some`/`weak`/`not_asked`), `strengths`, `gaps`, `evidence`, `red_flags`, `recommendation`, `recommendation_reason`, `hr_summary` (`summary`). Missing ones just become `null`; nothing fails.
- [ ] **[CODE]** Outbound metadata the app sends: `candidate_id`, `app_call_id`, and (only when non-empty and not the text "null") `name`, `college`, `graduation_year`, `city`. Use these as prompt variables.

### 4.2 Configure the webhook

- [ ] **[OWNER]** In the agent's webhook settings add event `call_ended`, method POST, URL:

```text
https://<deployed-domain>/api/webhooks/callkaro
```

- [ ] Add a custom header named exactly **`X-CallKaro-Webhook-Secret`** whose value equals `CALLKARO_WEBHOOK_SECRET` from Vercel. **[CODE]** The route does `matchesSecret(request.headers.get("X-CallKaro-Webhook-Secret"), CALLKARO_WEBHOOK_SECRET)`: a plain shared-secret header comparison (SHA-256 digests, constant time). There is **no HMAC body signature**; do not configure one.
- [ ] The README says to store the value in the CallKaro Secrets Vault as `x_secrets.HR_SCREENING_WEBHOOK` and reference it in the header. That is a CallKaro feature the repo cannot verify; if the dashboard lets you type a literal header value instead, that works equally well.
- [ ] Envelope the route requires: JSON `{ "event": "call_ended", "data": { "callSid": "<string>", ... } }`. Any other event name or missing `callSid` is rejected with 400.

### 4.3 Webhook request flow

```mermaid
sequenceDiagram
  participant CK as CallKaro
  participant W as /api/webhooks/callkaro
  participant DB as Supabase ingest_ended_call
  participant J as OpenAI judge
  CK->>W: POST call_ended + X-CallKaro-Webhook-Secret
  W->>W: secret set? 503. header matches? else 401
  W->>W: parse envelope (400 on bad JSON/shape)
  W->>DB: ingest (idempotent on callSid)
  DB-->>W: id, firstDelivery
  W-->>CK: 200 {"received": true}
  W->>J: after(): only if firstDelivery, transcript present, JUDGE_ENABLED
  J->>DB: save judge result (or judge_error)
```

### 4.4 Webhook responses and retries

**[CODE]** What the route returns:

| Situation | Response |
| --- | --- |
| `CALLKARO_WEBHOOK_SECRET` not set | 503 `webhook_unconfigured` |
| Header missing or wrong | 401 `unauthorized` |
| Body is not JSON | 400 `invalid_json` |
| Wrong event or no `callSid` | 400 `invalid_request` |
| First delivery, matched call | 200 `{"received":true}`; judge starts after the response |
| **Duplicate** delivery (call already `ended`) | 200 `{"received":true}`, no overwrite, no second judge run |
| **Unknown call** (no usable `app_call_id` or `candidate_id` in metadata, no stored SID) | 200 `{"received":true}`; row is stored with `candidate_id = null` and `mode = null`; it shows in call history but no applicant |
| Supabase or unexpected failure | 500 `internal_error` |

**Retries:** per the assignment brief CallKaro retries only on 5xx. In this app that means only the 503 and 500 rows will be redelivered; 400 and 401 are never retried, so a wrong secret loses the event permanently (re-send it from CallKaro if they offer a replay, or fix the secret and place a new call).

### 4.5 One end-to-end test call (Test mode)

Use the test profile and consent flow in the [extras API contract](EXTRAS_API.md). Check that the test dial code is allowed and that the destination belongs to the tester.

- [ ] Vercel env is Profile A and the latest deployment is live.
- [ ] Create a test profile with your phone and optional name or resume. Provide explicit consent when placing the call. The API returns `{callId, status:"queued"}` after provider acceptance.
- [ ] Answer your phone and run the interview.
- [ ] Confirm the webhook arrived (Supabase Table editor or SQL):

```sql
select id, candidate_id, mode, status, callkaro_call_sid, ended_at,
       "recordingUrl" is not null as has_recording, transcript is not null as has_transcript,
       judge is not null as judged, judge_error
from public.calls order by created_at desc limit 5;
```

- [ ] Expected: one row, `mode = 'test'`, `status = 'ended'`, `callkaro_call_sid` set, `candidate_id` set, transcript and recording present.
- [ ] Inspect the raw payload if fields look empty: `select raw_webhook, raw_post_call, post_call from public.calls order by created_at desc limit 1;`
- [ ] Judge: within about a minute `judge` is non-null (or `judge_error` explains why not). Then open `/dashboard/candidates/<id>`: the report shows the summary, recording player, evidence, and platform plus judge scores. If the applicant list hides test calls, open `/dashboard/calls` (lists every call, newest first).
- [ ] Cleanup (optional): `delete from public.calls where mode = 'test';` before the real recording, so the dashboard is tidy.

### 4.6 Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Webhook 401 | Header name or value mismatch; secret has trailing space/newline; secret changed on Vercel but not redeployed | Header must be exactly `X-CallKaro-Webhook-Secret`; recreate the value without whitespace; redeploy after env change |
| Webhook 503 `webhook_unconfigured` | `CALLKARO_WEBHOOK_SECRET` missing in this Vercel environment (Production vs Preview) | Add it to the right environment and redeploy |
| Webhook never reaches the app (no Vercel log line) | Vercel Deployment Protection, wrong URL, or a preview domain | Use the Production domain; disable protection for it |
| Webhook 200 but no call row for the applicant | Metadata missing `app_call_id`/`candidate_id`, so it was stored unmatched (`candidate_id` null, `mode` null) | Query `calls` ordered by `created_at`; make sure the agent echoes call metadata; re-check the outbound request |
| No call row at all after the call | Call never went out. Dashboard showed an error, or `DEMO_MODE` is still `true` (calls are simulated, status `queued` with a `demo-` SID) | Check `/api/settings` shows `demo:false`; check the call response and Vercel logs |
| Dial returns 503 `callkaro_unconfigured` / `test_call_unconfigured` | Missing API key or agent id / `TEST_PHONE_NUMBER` missing or not E.164 | Fix env, redeploy |
| Dial returns 502 `callkaro_error` | CallKaro rejected (bad key/agent/number) or did not confirm | Check CallKaro history before retrying; an unconfirmed request leaves the call `pending` |
| Judge not running | `JUDGE_ENABLED` not `true`; no transcript; duplicate delivery (judge only runs on first); missing `OPENAI_API_KEY`/`OPENAI_JUDGE_MODEL` (`judge_error` = judge unconfigured); 429 `judge_cooldown` (one attempt per call per minute); hosted mode also requires Supabase for cooldown enforcement | Fix the variable, redeploy, then use Re-run judge on the report page after the cooldown |
| Monid 422 `profile_not_found` | Provider returned 404 for the profile URL | Fix the applicant's GitHub/LinkedIn URL |
| Monid 422 `profile_mismatch` / `personal_profile_required` | Returned profile differs from the URL, or the GitHub account is an organization | Use a personal profile URL |
| Monid 404 `enrichment_disabled` | `ENRICHMENT_ENABLED` or the dashboard switch is off, Monid is unconfigured, or demo mode is on | Check the effective flag in Settings |
| Monid 429 `enrichment_cap_reached` | `MONID_DAILY_CAP` used up for the UTC day | Raise the cap or wait |
| Monid 503 `monid_unconfigured` | No `MONID_API_KEY` or bad cap | Set env |
| 409 `phone_changed` | The applicant's phone was edited between opening the dialog and dialing | Refresh the applicant and place the call again |
| 202 with `status:"pending"` | Reused pending call, or CallKaro accepted the dial but the DB link failed | Do not redial. The webhook reconciles it through `app_call_id`; poll the call id or check CallKaro history |
| 403 `live_call_forbidden` | Live mode needs `ALLOW_LIVE_CALLS=true` and the confirm checkbox | Expected in Profile A |
| 429 `call_rate_limited` | More than 2 dials per candidate or 12 total in a fixed minute | Wait a minute |
| 429 `login_rate_limited` | 5 login attempts per 5 minutes per client | Wait 5 minutes |

---

## 5. Before recording the two assignment calls

One Hindi call and one English call, both in Test mode to your own phone.

### 5.1 Still unverified (find out before you record)

The repo cannot answer these. Run a short throwaway call first.

- [ ] **Empty metadata variable behavior.** **[CODE]** The app omits `name`, `college`, `graduation_year`, `city` from metadata when empty or the text "null". It does not know what CallKaro substitutes for a prompt variable with no value (blank, literal `{{name}}`, or an error). Test with an applicant that has an empty city and listen to the opening line. Give the agent prompt a safe fallback if needed.
- [ ] **End Call function.** Confirm in the agent config that the End Call function exists and fires after the closing line, so the call hangs up cleanly and `call_ended` is sent. Check `hangup_reason` and `functions_called` in `raw_webhook` for the test call.
- [ ] **Hindi-English switching.** **[CODE]** The app never sends a `language` field (`startOutboundCall` supports it but the call route does not pass it), so the agent alone must pick the language from the speaker. Verify it follows you when you start in Hindi and switch to English and back. `language_used` accepts `english`, `hindi`, `hinglish` only.

### 5.2 Setup for the recording

- [ ] Vercel on Profile B, redeployed, `/api/settings` shows `judge:true`, `demo:false`, `liveCalls:false`.
- [ ] **[OWNER]** `TEST_PHONE_NUMBER` is the phone you will answer, in E.164. The test call dials that number, whatever the applicant's own phone is.
- [ ] Use your test profile for both calls. You can attach your own resume to exercise the technical follow-ups.
- [ ] Place call 1 (Hindi) from the Call dialog in Test mode. Wait for the report, then place call 2 (English). If you need to redial the same applicant, wait about a minute; recent ended calls and the rate limit can reuse or throttle (see 429/202 above) unless you use a fresh attempt.
- [ ] Each call: confirm the `calls` row and judge scores as in 4.5.

### 5.3 Getting the recordings

- [ ] **[OWNER]** Primary source: CallKaro dashboard call history for the agent (download the audio there).
- [ ] In the dashboard: open the candidate report and click **Download recording** under the player. The file is named with the candidate, date and test/live.
- [ ] Backup: `calls."recordingUrl"` in Supabase, also played in the dashboard report (`/dashboard/candidates/<id>`). **[CODE]** It is the URL CallKaro sent; whether it expires is not verified, so download both files right after the calls.

### 5.4 Submission email

- [ ] **[OWNER]** To: `hiring@callkaro.ai` (address from the assignment brief).
- [ ] Attach or link: recording 1 (Hindi), recording 2 (English).
- [ ] Include: the email of the CallKaro account that owns the agent, and the exact agent name `HireRight SDE Screener`.
- [ ] Optional: the deployed dashboard URL, the repo link, and a one-line note on how to log in (do not email the real dashboard password in plain text; share it separately if asked).

---

## Discrepancies found

Documentation-only task: none of these were fixed in app code.

1. **`.env.example` ships `DEMO_MODE=true`.** Correct for local demos, but copying it to Vercel unchanged keeps the deploy in memory mode with simulated calls and no persistence. The README says to set `DEMO_MODE=false` but `.env.example` has no comment saying so. This runbook calls it out in section 2.
2. **Silent demo fallback.** `lib/env.ts` treats a missing `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` as demo mode, even if `DEMO_MODE=false`. A typo in either name deploys happily in demo mode. Check `/api/settings` for `demo:false` (smoke test above).
3. **`NEXT_PUBLIC_SITE_URL` was undocumented.** Read in `app/layout.tsx` (Open Graph base URL) but absent from `.env.example` and the README table. Added to the README table in this PR; `.env.example` left untouched (optional variable).
4. **README referenced `ALLOW_DEMO_JUDGE`** (screenshot instructions) but no code reads that variable. It was a no-op; the stale mention is removed from the README in this PR.
5. **Old function overloads remain.** No migration drops the 3-arg `begin_outbound_call` (migration 9) or the 2-arg `allow_dashboard_login` (migration 13) after migrations 14 and 15 add 5-arg and 3-arg versions. Both are `service_role`-only and harmless if the app uses the new ones, but the verification query shows two rows for each.
6. **Resolved:** test numbers may now match an applicant's phone (migration `20261219100400`).
7. **Language is never passed to CallKaro.** `startOutboundCall` accepts an optional `language` but `app/api/candidates/[id]/call/route.ts` never sets it, so Hindi vs English is decided entirely by the agent.
8. **No `supabase/config.toml`.** The integration setup (working directory `.`) is not documented as requiring it, but `supabase link` and `db push` may need `supabase init` first. The README documents only the SQL editor path and does not mention the GitHub integration or the do-not-mix-paths rule; this runbook is the reference.
9. **Unverifiable from the repo:** CallKaro's retry policy (5xx only, from the brief), the `x_secrets.HR_SCREENING_WEBHOOK` vault feature, recording URL expiry, and the CallKaro and Vercel dashboard menu names.
