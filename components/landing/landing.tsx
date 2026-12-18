import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AudioLines, FlaskConical, Gauge, Languages, MessageSquareQuote, Scale } from "lucide-react";
import { GitHubIcon, GlobeIcon, LinkedInIcon, XIcon } from "./icons";

export const SOCIALS = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/harshsinha12", Icon: LinkedInIcon },
  { label: "GitHub", href: "https://github.com/harshsinha-12", Icon: GitHubIcon },
  { label: "X", href: "https://x.com/sinhaharsh12", Icon: XIcon },
  { label: "Website", href: "https://harshsinha.dev", Icon: GlobeIcon },
] as const;
const REPO = "https://github.com/harshsinha-12/call-karo";

const wrap = "mx-auto w-full max-w-[1120px] px-6";
const primaryBtn = "t-body-m inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-[18px] py-2.5 text-on-primary transition-colors hover:bg-[#2a2a2a]";
const secondaryBtn = "t-body-m inline-flex items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-[18px] py-2.5 transition-colors hover:bg-sunken";

const steps = [
  { n: "01", title: "Call", body: "Screener rings each applicant and runs a short interview." },
  { n: "02", title: "Capture", body: "It confirms details and asks for anything missing. Audio and transcript are saved." },
  { n: "03", title: "Score", body: "Technical and communication scores, each backed by a quote." },
  { n: "04", title: "Shortlist", body: "Review a ranked list and call back the best." },
];

const features = [
  { Icon: AudioLines, title: "Natural turn-taking", body: "It waits for the applicant to finish before it speaks." },
  { Icon: Languages, title: "Hindi, English, Hinglish", body: "Applicants answer in the language they are comfortable in." },
  { Icon: MessageSquareQuote, title: "Evidence-backed scoring", body: "Every score points to what the applicant actually said." },
  { Icon: Scale, title: "Second-opinion judge", body: "A separate model re-scores the call and flags disagreements for review." },
  { Icon: FlaskConical, title: "Safe test mode", body: "Test calls dial your own phone, never an applicant." },
  { Icon: Gauge, title: "Call priority", body: "Ranks applicants from the public GitHub and LinkedIn profiles they applied with. Marked unverified." },
];

const faqs = [
  { q: "Does the applicant know it is an AI?", a: "Yes. The agent introduces itself as an AI interviewer at the start of every call." },
  { q: "Which languages does it speak?", a: "Hindi, English and Hinglish. The agent follows the language the applicant uses." },
  { q: "Can I try it without calling anyone?", a: "Yes. Demo mode uses made-up applicants. Test calls ring only your own phone." },
  { q: "Does it decide who gets hired?", a: "No. It gives you scores, quotes and a recommendation. People make the decision." },
];

export function Landing() {
  return (
    <div className="bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
        <div className={`${wrap} flex h-14 items-center justify-between`}>
          <Link href="/" className="flex items-center gap-2.5">
            <span className="size-5 rounded-md bg-accent" aria-hidden />
            <span className="t-body-m" style={{ fontWeight: 600 }}>Screener</span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            {[["How it works", "#how"], ["Features", "#features"], ["FAQ", "#faq"]].map(([l, h]) => (
              <a key={h} href={h} className="t-body text-ink-2 hover:text-ink">{l}</a>
            ))}
          </nav>
          <Link href="/dashboard" className={`${primaryBtn} !py-1.5`}>Open dashboard</Link>
        </div>
      </header>

      <main>
        <section className={`${wrap} pb-16 pt-20 text-center md:pt-28`}>
          <p className="t-label mx-auto mb-6 inline-flex rounded-full border border-line bg-surface px-3 py-1.5 text-ink-2">First-round screening</p>
          <h1 className="mx-auto max-w-[820px] text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] md:text-[64px]">
            An AI interviewer that screens every applicant, in Hindi and English.
          </h1>
          <p className="t-body mx-auto mt-6 max-w-[560px] text-ink-2" style={{ fontSize: 16, lineHeight: "26px" }}>
            Screener calls each applicant, asks a few technical questions, and hands you scored reports with quotes as evidence.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard" className={primaryBtn}>Open dashboard <ArrowRight className="size-4" /></Link>
            <a href="#how" className={secondaryBtn}>See how it works</a>
          </div>
          <div className="relative mx-auto mt-16 max-w-[1040px] overflow-hidden rounded-2xl border border-line bg-surface p-2 shadow-[0_30px_80px_-30px_rgba(20,20,20,0.25)]">
            <Image src="/screenshots/candidates.png" alt="The candidates list with scores, verdicts and call actions" width={2880} height={1800} priority className="h-auto w-full rounded-xl" />
          </div>
        </section>

        <section id="how" className={`${wrap} scroll-mt-20 py-20`}>
          <SectionHead label="How it works" title="Four steps, no scheduling." />
          <ol className="mt-10 grid gap-4 md:grid-cols-4">
            {steps.map((s) => (
              <li key={s.n} className="rounded-xl border border-line bg-surface p-5">
                <div className="t-label text-accent">{s.n}</div>
                <div className="t-heading mt-6">{s.title}</div>
                <p className="t-body mt-1.5 text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className={`${wrap} scroll-mt-20 py-20`}>
          <SectionHead label="Features" title="Built for a hiring team that is short on time." />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ Icon, title, body }) => (
              <li key={title} className="rounded-xl border border-line bg-surface p-6">
                <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent"><Icon className="size-4" strokeWidth={1.75} /></span>
                <div className="t-heading mt-5">{title}</div>
                <p className="t-body mt-1.5 text-ink-2">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="product" className={`${wrap} scroll-mt-20 py-20`}>
          <SectionHead label="The product" title="Every call, one report." />
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            {[
              { src: "/screenshots/report.png", alt: "A candidate report with summary, recording, evidence and scores", cap: "Report with recording, evidence and scores" },
              { src: "/screenshots/place-call.png", alt: "The place call dialog showing what the agent will know", cap: "Test or live call, with what the agent will know" },
            ].map((s) => (
              <figure key={s.src} className="overflow-hidden rounded-2xl border border-line bg-surface p-2">
                <Image src={s.src} alt={s.alt} width={2880} height={1800} className="h-auto w-full rounded-xl" />
                <figcaption className="t-small px-3 pb-2 pt-3 text-ink-3">{s.cap}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section className={`${wrap} py-20`}>
          <div className="rounded-2xl border border-line bg-surface p-8 md:p-12">
            <SectionHead label="Built responsibly" title="Clear rules for every call." align="left" />
            <ul className="mt-8 grid gap-x-10 gap-y-4 md:grid-cols-2">
              {[
                "Introduces itself as an AI at the start of the call.",
                "Never promises a job or a next step it cannot guarantee.",
                "Asks nothing about protected attributes.",
                "Calls applicants only, people who applied for the role.",
              ].map((t) => (
                <li key={t} className="t-body flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-good" />{t}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className={`${wrap} scroll-mt-20 py-20`}>
          <SectionHead label="FAQ" title="Questions people ask." />
          <div className="mx-auto mt-10 max-w-[760px] divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="t-heading flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-ink-3 transition-transform group-open:rotate-45" style={{ fontSize: 20 }}>+</span>
                </summary>
                <p className="t-body mt-2 max-w-[62ch] text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${wrap} pb-24 pt-8`}>
          <div className="rounded-2xl bg-primary px-8 py-14 text-center text-on-primary md:py-20">
            <h2 className="mx-auto max-w-[620px] text-[30px] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[40px]">See your first report in minutes.</h2>
            <p className="t-body mx-auto mt-3 max-w-[460px] text-white/70">Open the dashboard and place a test call. It rings your own phone.</p>
            <Link href="/dashboard" className="t-body-m mt-8 inline-flex items-center gap-2 rounded-lg bg-white px-[18px] py-2.5 text-ink transition-colors hover:bg-sunken">
              Open dashboard <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className={`${wrap} grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]`}>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="size-5 rounded-md bg-accent" aria-hidden />
              <span className="t-body-m" style={{ fontWeight: 600 }}>Screener</span>
            </div>
            <p className="t-body mt-3 max-w-[320px] text-ink-2">An AI interviewer that runs first-round screening calls and reports back.</p>
            <ul className="mt-5 flex gap-2" aria-label="Social links">
              {SOCIALS.map(({ label, href, Icon }) => (
                <li key={label}>
                  <a href={href} aria-label={label} target="_blank" rel="noopener noreferrer"
                    className="flex size-9 items-center justify-center rounded-lg border border-line text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
                    <Icon />
                  </a>
                </li>
              ))}
              <li>
                <a href={REPO} aria-label="Source code on GitHub" target="_blank" rel="noopener noreferrer"
                  className="t-small-m flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
                  <GitHubIcon /> Repo
                </a>
              </li>
            </ul>
          </div>
          <FooterCol title="Product" links={[["How it works", "#how"], ["Features", "#features"], ["FAQ", "#faq"], ["Dashboard", "/dashboard"]]} />
          <div>
            <div className="t-label text-ink-3">Built by</div>
            <ul className="mt-4 space-y-2.5">
              <li className="t-body">Harsh Sinha</li>
              <li><a className="t-body text-ink-2 hover:text-ink" href="https://harshsinha.dev" target="_blank" rel="noopener noreferrer">harshsinha.dev</a></li>
              <li><a className="t-body text-ink-2 hover:text-ink" href={REPO} target="_blank" rel="noopener noreferrer">Source on GitHub</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <div className={`${wrap} flex flex-col gap-1 py-6 sm:flex-row sm:items-center sm:justify-between`}>
            <p className="t-small text-ink-3">Built by Harsh Sinha for the CallKaro AI Forward Deployed Engineer round.</p>
            <p className="t-small text-ink-3">© 2026 Harsh Sinha</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function SectionHead({ label, title, align = "center" }: { label: string; title: string; align?: "left" | "center" }) {
  return (
    <div className={align === "center" ? "text-center" : ""}>
      <div className="t-label text-ink-3">{label}</div>
      <h2 className="mt-3 text-[28px] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[36px]">{title}</h2>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <div className="t-label text-ink-3">{title}</div>
      <ul className="mt-4 space-y-2.5">
        {links.map(([l, h]) => (
          <li key={l}>{h.startsWith("/") ? <Link href={h} className="t-body text-ink-2 hover:text-ink">{l}</Link> : <a href={h} className="t-body text-ink-2 hover:text-ink">{l}</a>}</li>
        ))}
      </ul>
    </div>
  );
}
