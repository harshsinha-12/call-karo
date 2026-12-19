# HireRight SDE Screener

A voice AI first-round screen for an SDE role. HR adds an applicant, an AI interviewer (Riya, on [CallKaro](https://docs.callkaro.ai)) phones them in English or Hindi, and the dashboard turns the call into a report: transcript, recording, scores, evidence and a recommendation.

## Architecture

```mermaid
flowchart LR
  HR([HR]) --> UI[Next.js dashboard]
  UI --> Gate[Passcode gate]
  Gate --> API[API routes]
  API -->|outbound call + metadata| CK[CallKaro agent]
  CK <-->|phone call| A([Applicant])
  CK -->|call ended webhook| Hook[Webhook route]
  API <--> DB[(Supabase Postgres)]
  Hook --> DB
  Hook -.after the response.-> Judge[OpenAI judge]
  Judge --> DB
  API -->|resume text| OAI[OpenAI summary]
  API -.optional.-> Monid[Monid enrichment]
```

In demo mode an in-memory repository with fake applicants replaces Supabase, and calls are simulated.

## One call, end to end

```mermaid
sequenceDiagram
  actor HR
  participant D as Dashboard
  participant API as Next.js API
  participant DB as Supabase
  participant CK as CallKaro
  participant J as LLM judge
  HR->>D: Place call
  D->>API: POST /api/candidates/{id}/call
  API->>DB: Reserve call (rate limits, idempotency)
  API->>CK: Outbound call with metadata
  CK-->>API: Call SID
  API->>DB: Mark queued
  Note over CK: Riya interviews, then CallKaro extracts 21 variables
  CK->>API: call_ended webhook + secret header
  API->>DB: Store transcript, recording URL, variables
  API-->>CK: 200
  API->>J: Transcript (when JUDGE_ENABLED)
  J-->>API: Scores, evidence, recommendation
  API->>DB: Save judgment, flag disagreement
  D->>API: Fetch report
  API->>DB: Read
  API-->>D: Report
```

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Contracts | Zod schemas in [lib/contract.ts](lib/contract.ts) |
| Data | Supabase Postgres via PostgREST, SQL migrations, RPCs for atomic steps |
| Voice | CallKaro outbound agent |
| LLM | OpenAI Responses API with strict structured output |
| Extras | `unpdf` for resumes, Monid for optional enrichment |
| Tests and hosting | Vitest (PGlite for migrations), Vercel |

## Features

- Ranked candidate table with filters, search, sort and **Call top 3**
- Report with summary, recording player and download, evidence, scores and confirmed details
- Second-opinion LLM judge that flags disagreement with CallKaro's scores for HR review
- Consent-based test calls, kept out of screening rankings
- Resume-aware questions
- Optional GitHub / LinkedIn enrichment with a deterministic call priority

## Resume pipeline

```mermaid
flowchart LR
  PDF[Text PDF] --> X[Extract text] --> S[OpenAI structured summary] --> DB[(Text + summary)]
  DB --> M["resume_summary + resume_probes"] --> CK[Call metadata]
```

The PDF itself is discarded. Details in [Resumes and interview questions](#resumes-and-interview-questions).

## Data model in brief

```mermaid
erDiagram
  candidates |o--o{ calls : has
  candidates ||--o| enrichments : has
  candidates ||--o| candidate_resumes : has
```

`calls` holds status, mode (live or test), transcript, recording URL, raw webhook, extracted variables and the judgment. Smaller tables track rate limits, cooldowns, daily budgets and settings. See [supabase/migrations](supabase/migrations).

## Safety controls

| Control | Behaviour |
| --- | --- |
| Dashboard passcode | Protects dashboard and API, with a login rate limit |
| Webhook secret | `X-CallKaro-Webhook-Secret` must match, else 401 |
| Live calls | Need `ALLOW_LIVE_CALLS=true` and explicit confirmation |
| Test calls | Require consent, carry no applicant details unless it is a test profile's own |
| Daily cap | `TEST_CALL_DAILY_CAP`, default 30 test calls per UTC day |
| Countries | `TEST_CALL_COUNTRY_CODES` restricts test numbers, default `+91` |
| Recording download | Server fetches only over HTTPS from CallKaro's recording host |
| Open mode | `DASHBOARD_AUTH_DISABLED=true` removes the passcode for everyone. With `ALLOW_LIVE_CALLS=true`, anyone with the app link can place live calls. Test calls to saved applicant numbers and applicant phone edits are blocked |

**Calls are conditional for now.** As of 2026-12-19, compliance is not yet verified on the CallKaro account behind this project, so calls are expected to connect only to the owner's OTP-verified number. Anyone else would need to verify their number with an OTP on CallKaro first. CallKaro applies this restriction, not the app: the app has no OTP step, so turning on live calls does not by itself make other numbers reachable.

## CallKaro platform changes

Transcriber moved to Sarvam with language auto-detect, turn-taking retuned so applicants are not cut off, Hindi switching enabled, 21 post-call variables and a signed-by-secret webhook. Full settings, prompt and lessons: **[docs/CALLKARO_AGENT.md](docs/CALLKARO_AGENT.md)**.

Agent: [HireRight SDE Screener, v1](https://callkaro.ai/agent/6b2612d9435a3fa5ed1269c8?mode=create&version=6b2612d9435a3fa5ed1269c9) (opens in the CallKaro editor; needs a signed-in account with access).

## Known limits

- The bilingual language rule in the prompt is not yet verified on a call.
- CallKaro refuses API calls to unverified numbers until account compliance is verified.
- One shared passcode. No per-user accounts or roles.
- Resumes must be text-based PDFs.
- An ambiguous dial result stays `pending`; check CallKaro history before retrying.
- Per-question agent scores are not available, only the judge's.
- Demo data resets when the server restarts.

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
cp .env.example .env.local
# .env.example already sets the fake demo passcode: demo-only-not-a-secret
npm run dev
```

The example environment sets `DEMO_MODE=true`, `JUDGE_ENABLED=true`, and `ALLOW_LIVE_CALLS=false`. Protected routes need `DASHBOARD_PASSWORD`. `.env.example` sets the obviously fake value `demo-only-not-a-secret` for local demos, so open `/login`, enter it, and view 12 fake applicants. The seeded judge results and enrichment display without provider credentials. To judge newly ingested demo calls, set `OPENAI_API_KEY` and `OPENAI_JUDGE_MODEL`. A Vercel demo also needs Supabase credentials for the shared per-call judge cooldown, while `DEMO_MODE=true` keeps the applicant records in memory. Scripts can use HTTP Basic with username `hr` on `http://localhost:3000/api/candidates`. Seeded interviews include scores, per-question evidence, example profiles and a generated placeholder recording at `/demo/placeholder.wav`. The recording is a short tone and contains no interview audio. One call is labeled Test. Demo LinkedIn URLs use the reserved `example.invalid` domain and demo profile data uses no provider quota. Candidate changes and call records are in memory and reset when the server process restarts. Test calls are simulated in demo mode, including when no test phone is configured. Both demo mode and the absence of Supabase configuration select the memory repository.

To replay the fake webhook locally, set a local `CALLKARO_WEBHOOK_SECRET`, and restart the dev server. Run `npm run webhook:sample` twice. Both responses should be HTTP 200. The seeded Aarav Sample record should have one call for `fixture-call-ended`. For a different dev-server port, run `npm run webhook:sample -- 3100`.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

### Verify the PostgREST integration locally

Install the [official PostgREST binary](https://docs.postgrest.org/en/stable/explanations/install.html) and run `npm run verify:postgrest`. If it is outside your PATH, set `POSTGREST_BIN=/path/to/postgrest`. This opt-in check starts PostgREST and migrated, in-memory PGlite on loopback. It exercises Settings, resumes, test-call reservations, and judge cooldowns with fixture provider responses and local credentials.

## Frontend

Light, minimal dashboard built with Next.js, Tailwind CSS v4 and Geist. It talks only to the API routes above and runs fully on demo data.

```sh
npm ci
cp .env.example .env.local   # demo passcode: demo-only-not-a-secret
npm run dev                  # http://localhost:3000 (landing), /login, /dashboard
```

| Route | Screen |
| --- | --- |
| `/` | Public landing page |
| `/login` | Passcode sign in, then redirects to `/dashboard` |
| `/dashboard` | Candidates: stats, filters, search, sort, ranked table, Add applicant, Call top 3 |
| `/dashboard/candidates/[id]` | Report: summary, recording player and download, evidence, scores, confirmed details, call priority |
| `/dashboard/calls` | Every call, newest first |
| `/dashboard/settings` | Agent name, feature flags, Monid enrichment switch, masked test phone, webhook URL |

Judge columns and Re-run judge use `JUDGE_ENABLED`. The priority card uses the effective enrichment setting. Test calls are the default. The Live tab needs `ALLOW_LIVE_CALLS=true` plus the confirmation checkbox. The demo seed includes sample judge results and a placeholder recording. The screenshots below come from the demo seed with `JUDGE_ENABLED=true DASHBOARD_PASSWORD=<any>`.

| Landing | Sign in |
| --- | --- |
| ![Landing](docs/screenshots/landing.png) | ![Sign in](docs/screenshots/login.png) |

| Candidates |
| --- |
| ![Candidates](docs/screenshots/candidates.png) |

| Report | Place call |
| --- | --- |
| ![Report](docs/screenshots/report.png) | ![Place call](docs/screenshots/place-call.png) |

Code layout: `components/ui` holds the primitives (Button, Chip, Avatar, Card, Meter, StatCard, Dialog, SegmentedControl, Toggle, Toast), `components/{candidates,report,call,calls,settings}` hold the screens, and `lib/ui` holds the typed API client and list logic.

## Configure Supabase and Vercel

For the full step-by-step checklist (Supabase, env profiles, Vercel, CallKaro webhook, test calls) see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

1. Apply the ordered migrations listed below, preferably through the Supabase GitHub integration (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)); the SQL Editor or `supabase db push` also work. Use one path only and do not mix them. Start with the first migration your project has yet to apply. New projects start with no applicants. PostgreSQL 15 or later is required for the security-invoker view.
2. Add the variables below to the Vercel deployment environment you plan to use. Set `DEMO_MODE=false`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DASHBOARD_PASSWORD` to enable persistence and dashboard authentication. Keep credentials server-side.
3. Deploy the app and visit `/dashboard` over HTTPS. Sign in with `DASHBOARD_PASSWORD`. HTTP clients can use Basic authentication with username `hr` and the same password. Webhook requests authenticate with their own header.
4. Add applicants using `POST /api/candidates`. Provide E.164 numbers and optional applicant-submitted profile URLs.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DEMO_MODE` | Auto-detect | `true` forces the fake in-memory repository. `.env.example` sets `true`, so set `false` for a real deployment. Missing Supabase URL or key also enables demo mode. |
| `SUPABASE_URL` | Empty | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Empty | Server-only Supabase secret key or legacy service-role JWT. |
| `DASHBOARD_PASSWORD` | Empty | Shared dashboard passcode. Required for protected dashboard and API routes, including demo. |
| `DASHBOARD_AUTH_DISABLED` | `false` | Exactly `true` opens the dashboard and APIs to anyone. Live calls still follow `ALLOW_LIVE_CALLS`. |
| `TRUST_PROXY` | `false` | Outside Vercel, `true` permits a trusted reverse proxy to supply one client IP via `X-Forwarded-For`. |
| `DASHBOARD_TRUSTED_CLIENT_IP_HEADER` | Empty | Outside Vercel, the name of a trusted proxy header carrying one client IP. |
| `CALLKARO_API_KEY` | Empty | Server-only CallKaro API key for outbound calls. |
| `CALLKARO_AGENT_ID` | Empty | ID of the HireRight SDE Screener agent. |
| `CALLKARO_WEBHOOK_SECRET` | Empty | Shared secret for the `X-CallKaro-Webhook-Secret` header. |
| `TEST_PHONE_NUMBER` | Empty | Optional team-controlled fallback in E.164. It must be a supported mobile or landline number in an allowed country. |
| `TEST_CALL_COUNTRY_CODES` | `+91` | Comma-separated country dial codes allowed for test calls, for example `+91,+1`. |
| `TEST_CALL_DAILY_CAP` | `30` | Global test call attempts per UTC day. `0` blocks new test calls. |
| `ALLOW_LIVE_CALLS` | `false` | `true` enables confirmed live calls in persistent mode. |
| `JUDGE_ENABLED` | `false` when unset | `true` enables background judging and authenticated manual reruns. The demo example sets `true`. |
| `OPENAI_API_KEY` | Empty | Server-side key for the OpenAI Responses API, used for judging and resume summaries. |
| `OPENAI_JUDGE_MODEL` | Empty | OpenAI model ID with strict structured output support. |
| `OPENAI_RESUME_MODEL` | `OPENAI_JUDGE_MODEL` | Optional model override for resume summaries. The model must support strict structured outputs. |
| `RESUME_MAX_BYTES` | `4194304` (4 MiB) | Positive byte limit for each PDF. Values above `5242880` are capped at 5 MiB. |
| `NEXT_PUBLIC_SITE_URL` | `https://call-karo-nu.vercel.app` | Optional public site URL used for Open Graph and Twitter preview metadata. |
| `ENRICHMENT_ENABLED` | `false` | Default enrichment setting for persistent mode when a Monid key is available. The dashboard can override it. |
| `MONID_API_KEY` | Empty | Server-only Monid REST API key. |
| `MONID_DAILY_CAP` | `50` | Monid `/v1/run` attempts per UTC day across the database. `0` allows existing cached results only. |

Next.js sets `NODE_ENV=production` for production builds, which enables the Secure cookie attribute. Vercel provides `VERCEL=1`, which selects hosted rate-limit handling. These are runtime settings, separate from the variables you configure above.

## Supabase migrations in order

1. [`20261218000100_screening.sql`](supabase/migrations/20261218000100_screening.sql)
2. [`20261218000200_outbound.sql`](supabase/migrations/20261218000200_outbound.sql)
3. [`20261218000300_webhook.sql`](supabase/migrations/20261218000300_webhook.sql)
4. [`20261218000400_judge.sql`](supabase/migrations/20261218000400_judge.sql)
5. [`20261218000500_enrichment_budget.sql`](supabase/migrations/20261218000500_enrichment_budget.sql)
6. [`20261218000600_call_rate_limit.sql`](supabase/migrations/20261218000600_call_rate_limit.sql)
7. [`20261218000700_screening_review.sql`](supabase/migrations/20261218000700_screening_review.sql)
8. [`20261218000800_call_mode_summaries.sql`](supabase/migrations/20261218000800_call_mode_summaries.sql)
9. [`20261218000900_outbound_idempotency.sql`](supabase/migrations/20261218000900_outbound_idempotency.sql)
10. [`20261218001000_linkedin_enrichment.sql`](supabase/migrations/20261218001000_linkedin_enrichment.sql)
11. [`20261218001100_judge_budget.sql`](supabase/migrations/20261218001100_judge_budget.sql)
12. [`20261218001200_call_list_candidate_edits.sql`](supabase/migrations/20261218001200_call_list_candidate_edits.sql)
13. [`20261218001300_dashboard_login_limits.sql`](supabase/migrations/20261218001300_dashboard_login_limits.sql)
14. [`20261218001400_outbound_phone_check.sql`](supabase/migrations/20261218001400_outbound_phone_check.sql)
15. [`20261218001500_login_address_fallback.sql`](supabase/migrations/20261218001500_login_address_fallback.sql)
16. [`20261219100000_judge_cooldown.sql`](supabase/migrations/20261219100000_judge_cooldown.sql)
17. [`20261219100100_app_settings.sql`](supabase/migrations/20261219100100_app_settings.sql)
18. [`20261219100200_test_calls.sql`](supabase/migrations/20261219100200_test_calls.sql)
19. [`20261219100300_candidate_resumes.sql`](supabase/migrations/20261219100300_candidate_resumes.sql)
20. [`20261219100400_test_call_applicant_number.sql`](supabase/migrations/20261219100400_test_call_applicant_number.sql)

## Connect CallKaro

1. In the HireRight SDE Screener agent, configure the post-call variables listed by `postCallSchema` and add the webhook destination `https://<deployment-host>/api/webhooks/callkaro` for `call_ended`.
2. Add `X-CallKaro-Webhook-Secret` as a custom header. Use the Secrets Vault value `x_secrets.HR_SCREENING_WEBHOOK` and set that vault secret to the same value as `CALLKARO_WEBHOOK_SECRET` on Vercel. CallKaro must be able to reach the endpoint through any deployment protection.
3. Set `CALLKARO_API_KEY` and `CALLKARO_AGENT_ID`. Keep `ALLOW_LIVE_CALLS=false` while testing. Use the test-profile flow in [the API contract](docs/EXTRAS_API.md), and verify that the webhook stores the transcript, recording URL, and structured extraction on the returned call ID.
4. Inspect the raw extraction on the full call response and compare it with the configured variables. The fixture and docs cover the expected envelope. The exact extraction shapes and spelling for your live agent still need confirmation.

Dashboard users can place test calls to their own supported mobile or landline number, or use the configured fallback. Each test request requires explicit consent, recorded with its timestamp. A test number may match an applicant's saved phone; the test call still carries no applicant details and never counts as their screen. Test calls share a UTC-day cap. Test profiles can have an optional resume and appear in test call history. Live calls require both `ALLOW_LIVE_CALLS=true` and `{"mode":"live","confirm":true}`. The call endpoint allows 2 new attempts per candidate and 12 total in each fixed minute. Clients can send an `Idempotency-Key` header to keep retries tied to one call. Reuse the same key for one action and generate a new one for an intentional new dial. The key is scoped to the candidate and call mode. Requests without a key reuse any matching unkeyed pending or queued call and any matching unkeyed call that ended in the last 60 seconds. In Test mode, unkeyed reuse also matches the destination. Replays use no rate-limit slot and do not dial again. If the applicant phone changes before a new dial is reserved, the API returns HTTP 409 with `phone_changed`. Refresh the applicant and explicitly confirm a new call. A call stays pending if the provider result is ambiguous. Check CallKaro history before retrying an ambiguous request. If CallKaro accepts the dial and the database link fails, the API returns HTTP 202 with the existing call ID and `status: "pending"`. Poll that call ID while the webhook reconciles it. Test calls remain visible in call history and are excluded from screening status filters and rankings. `GET /api/candidates?includeTest=true` exposes `latestTestCall` for a labeled Test view. When a candidate has no live call, `latestCall` can show the test call with `mode: "test"`. An existing live call always takes precedence. Use `latestLiveCall` for screening status, stats, scores, and verdicts. Test summaries are included by default in demo mode or when live calls are disabled. Use `includeTest=false` to hide them on the list. The candidate detail API always includes all calls with their mode. Unclassified webhook records stay in history with `mode: null`.

The webhook uses `callSid` to keep one finalized call per provider call. It checks a stored provider SID first, then app call ID or candidate ID in metadata. Unmatched calls are retained without a candidate. It stores the raw envelope alongside the normalized fields. Once stored, webhook delivery returns 200. The background judge can be rerun from `POST /api/calls/[id]/judge` using the dashboard passcode, including in demo. Automatic runs occur only after webhook ingestion. All attempts share a one-minute cooldown per call. Hosted Vercel installs use Supabase to share the cooldown across instances, including in demo mode. A standalone local process can enforce the cooldown in memory. A difference of two technical points or any recommendation mismatch flags the call for HR review. Judge failures are recorded on the call. Review should use the interview evidence and the transcript. Each judge evidence entry can include `agent_score` and `judge_score`. The current platform payload has no dependable per-question agent score, so new OpenAI results return that field as `null`. Seeded examples show both scores.

See [CallKaro outbound call](https://docs.callkaro.ai/api-reference/outbound-call.md), [call-ended event](https://docs.callkaro.ai/webhook/call-ended.md), and [webhook delivery](https://docs.callkaro.ai/webhook/introduction.md).

## Enrichment and priority

The dashboard switch controls enrichment at runtime when `MONID_API_KEY` is configured. The saved switch takes precedence over `ENRICHMENT_ENABLED`. Demo mode keeps enrichment off. The enrichment route uses applicant profile URLs already on file. For GitHub it sends `litescrape /github/user` with `input: {username}`. For LinkedIn it sends `ploid /linkedin/profile` with `input: {url}`. Both requests go to Monid `POST /v1/run`. Each profile attempt uses one slot in the shared UTC daily cap, including failed attempts. When both profiles are supplied, the API reserves both slots before sending either request. Successful results are cached for 24 hours.

Only allowlisted public profile signals are stored. GitHub accounts must be personal accounts. If Monid omits the GitHub account type, the server checks the same username through GitHub’s public API. A LinkedIn college or location can suggest a value for a missing applicant field. Suggestions are labeled `verified: false` and are kept separate from the candidate’s own details.

Call priority is deterministic and separate from technical scoring.

| Signal | Points |
| --- | --- |
| Public repositories | 3 each, up to 60 |
| Followers | 1 each, up to 20 |
| Nonempty public bio | 10 |
| Nonempty public location | 10 |

LinkedIn gives 50 points for a software role in the headline or current position, 8 points per complete year of dated work history up to 40, and 10 for an education entry with a school listed. Overlapping positions count once. Missing or unparseable dates contribute no tenure. If both sources are present, their scores are averaged and rounded to the nearest integer. Missing signals contribute zero. A score of 0 to 100 and the reasons are stored with the enrichment. `sort=priority` ranks higher values first, then falls back to recency for ties. `sort=score` ranks by the latest judge score when present, then uses the platform score when no judge score exists. `sort=recent` sorts by latest call time or applicant creation time.

See [Monid REST quickstart](https://monid.ai/docs/guide/quickstart-api.md), [Monid GitHub catalog](https://monid.ai/tools/github), [Litescrape GitHub input reference](https://litescrape.com/docs/github-user), and [GitHub public user lookup](https://docs.github.com/en/rest/users/users#get-a-user).

See [Monid LinkedIn profile input](https://monid.ai/blog/guides/proxycurl-shutdown-linkedin-data-alternatives#replace-the-profile-call) and [Ploid profile fields](https://docs.ploid.com/api/linkedin).

## Resumes and interview questions

Upload a text-based PDF of up to 4 MiB by default to an applicant or test profile. `GET /api/settings` exposes the effective `resumeMaxBytes`. The server sends up to 30,000 characters of extracted text to OpenAI to produce a structured summary. Supabase holds the extracted text, summary, filename, and byte size. The original PDF is discarded after processing. The dashboard API exposes the summary and filename. Deleting the resume or its profile removes the resume record from Supabase.

Outbound calls send CallKaro a compact `resume_summary` and up to five grounded topics in `resume_probes`, separated by ` | `. Work experience comes first, most recent first, and is marked current or with its end date only when the resume states it. The summary is capped at 2,000 characters, dropping skills, education, and then extra detail to fit. Resumes uploaded before these details were extracted still work; upload them again to get the richer summary. Calls without resume context send `No resume on file.` and `none`. A test call linked to an applicant uses the tester's own name and omits applicant resume context. Paste the [resume prompt block](docs/AGENT_RESUME_PROMPT.md) into the agent's existing technical stage.

Vercel's default 4.5 MB request limit includes multipart overhead. To raise the file limit to 5 MiB on eligible Pro and Enterprise deployments, enable Fluid Compute, select Performance (4 GB) memory, and set `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` and `RESUME_MAX_BYTES=5242880` before redeploying. See the [Vercel request body limits](https://vercel.com/docs/errors/function_payload_too_large).

## Call history and applicant edits

`GET /api/calls` lists calls newest first. Use `?mode=test` or `?mode=live` to limit the list. Unclassified calls appear in the unfiltered list with `mode: null`. Each summary includes `id`, `candidateId`, `candidateName`, `mode`, `status`, `outcome`, `createdAt`, `technical_score`, `communication_score`, `judge_score`, `judge_communication_score`, `recommendation`, and `needs_review`. Use `GET /api/calls/[id]` for the full transcript and audio URL.

`PATCH /api/candidates/[id]` accepts any nonempty subset of the candidate creation fields and returns the updated candidate detail. Omitted fields retain their values. Send `null` to clear an optional field. A changed GitHub or LinkedIn URL invalidates the enrichment cache and any in-flight reservation for the old URLs.


## Dashboard sessions

The landing page, login page and login API, static assets, and CallKaro webhook are public. Dashboard pages are gated under `/dashboard`. Unauthenticated dashboard page requests redirect to `/login` with a relative `next` parameter. The rest of `/api` requires dashboard authentication and returns JSON errors.

`POST /api/auth/login` accepts `{"passcode":"..."}` and returns `{"authenticated":true}`. It sets the signed `hireright_session` cookie for eight hours with HttpOnly, SameSite=Lax, and Secure in production. `POST /api/auth/logout` clears that cookie and returns `{"authenticated":false}`. Changing the dashboard password invalidates previously signed cookies. Basic authentication remains available for scripts.

The login route allows five attempts per client in each fixed five-minute window. Failed Basic authentication shares that budget. Supabase shares the login counter across server instances when configured. Demo without Supabase uses an in-process counter. Cross-origin sign-in, sign-out, and authenticated writes are rejected.

Vercel supplies the trusted client IP. A standalone Node adapter can supply its socket peer address when it exposes the socket. Behind a standalone reverse proxy, set `TRUST_PROXY=true` and have the proxy overwrite `X-Forwarded-For` with a single client IP. You can also explicitly configure a dedicated header via `DASHBOARD_TRUSTED_CLIENT_IP_HEADER=X-Dashboard-Client-IP`. For example, Nginx can use `proxy_set_header X-Dashboard-Client-IP $remote_addr;`. Restrict access to the app origin so clients cannot send trusted headers directly.

When no trusted IP is available, the app keys the five-attempt window on a hash of the user agent and an unknown-IP marker. Unattributed clients also share a thirty-attempt ceiling per five-minute window. This caps attempts across user agents while keeping trusted IP budgets separate.
