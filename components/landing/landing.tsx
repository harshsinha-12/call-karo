import Link from "next/link";
import { AlignLeft, Check, Languages, Mic, Minus, Phone, Plus, Scale, TrendingUp } from "lucide-react";
import { GitHubIcon, GlobeIcon, LinkedInIcon, XIcon } from "./icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip, type Tone } from "@/components/ui/chip";
import { REPO_URL } from "@/components/social-links";

const wrap = "mx-auto w-full max-w-[1200px] px-6";
const primaryBtn = "t-body-m inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-[18px] py-2.5 text-on-primary transition-colors hover:bg-[#2a2a2a]";
const secondaryBtn = "t-body-m inline-flex items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-[18px] py-2.5 transition-colors hover:bg-sunken";
const h2 = "mt-3 text-[30px] font-semibold leading-[1.17] tracking-[-0.022em] md:text-[36px] md:leading-[42px]";

const nav = [["How it works", "#how"], ["Features", "#features"], ["Responsible", "#responsible"], ["FAQ", "#faq"]];

const preview: { name: string; sub: string; score: string; tone: Tone; verdict: string }[] = [
  { name: "Aarav Mehta", sub: "IIT Patna · 2026", score: "4 / 5", tone: "good", verdict: "Shortlist" },
  { name: "Ananya Rao", sub: "NIT Trichy · 2025", score: "3 / 5", tone: "warn", verdict: "Maybe" },
  { name: "Sana Khan", sub: "BITS Pilani · 2025", score: "5 / 3", tone: "accent", verdict: "Needs review" },
  { name: "Priya Das", sub: "Jadavpur · 2025", score: "2 / 2", tone: "bad", verdict: "Reject" },
];

const strip = [
  ["Hindi, English, Hinglish", "Follows whichever the applicant speaks"],
  ["One question at a time", "Waits through pauses, never talks over"],
  ["Evidence for every score", "Quotes HR can check in seconds"],
];

const steps = [
  ["01", "Call", "Pick an applicant and place the call. Test mode rings your own phone."],
  ["02", "Capture", "The agent confirms details, fills gaps and asks three to five technical questions."],
  ["03", "Score", "Every answer is scored with a quote, then checked by a second model."],
  ["04", "Shortlist", "HR reads a three-line summary and the verdict. No call listening needed."],
];

const features = [
  { Icon: Mic, title: "Waits for the applicant", body: "Tuned to tolerate thinking pauses, so answers are never cut off." },
  { Icon: Languages, title: "Hindi, English, Hinglish", body: "Follows the applicant and keeps technical terms in English." },
  { Icon: AlignLeft, title: "Evidence for every score", body: "Each rating comes with the question and a short quote." },
  { Icon: Scale, title: "Second-opinion judge", body: "A second model rescored the call and flags any disagreement." },
  { Icon: Phone, title: "Safe test mode", body: "Rings your own phone with made-up details. Live calls need a confirmation." },
  { Icon: TrendingUp, title: "Call priority", body: "Ranks applicants from their public GitHub and LinkedIn. Marked unverified." },
];

const rules = [
  "Always introduces itself as an AI interviewer.",
  "Never promises a job, a result or a salary.",
  "Never asks about age, gender, religion, caste or health.",
  "Only calls applicants who applied. Enrichment uses public profiles of applicants only.",
];

const faqs = [
  ["Does it replace the HR team?", "No. It runs the first round so HR spends time on the people worth talking to. People make the decision."],
  ["What happens if details are missing?", "The agent asks for them during the call and records what the applicant confirms."],
  ["Can I try it without calling an applicant?", "Yes. Demo mode uses made-up applicants, and test calls ring only your own phone."],
  ["How are scores checked?", "Each score has a quote from the call, and a second model re-scores it. Disagreements are flagged for review."],
];

const Logo = () => (
  <span className="flex items-center gap-2.5">
    <span className="size-6 rounded-lg bg-accent" aria-hidden />
    <span className="t-body-m" style={{ fontWeight: 600 }}>Screener</span>
  </span>
);
const Label = ({ children }: { children: string }) => (
  <div className="t-label text-accent">{children}</div>
);

export function Landing() {
  return (
    <div className="bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className={`${wrap} flex h-[76px] items-center justify-between`}>
          <Link href="/" aria-label="Screener home"><Logo /></Link>
          <nav aria-label="Primary" className="hidden items-center gap-8 md:flex">
            {nav.map(([l, h]) => <a key={h} href={h} className="t-small-m text-ink-2 hover:text-ink">{l}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="t-small-m rounded-lg px-3.5 py-2 text-ink-2 hover:text-ink">Sign in</Link>
            <Link href="/dashboard" className={`${primaryBtn} !py-2`}>Open dashboard</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="px-6 pb-24 pt-16 text-center md:pt-24">
          <p className="t-small-m mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-ink-2">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />Voice screening for hiring teams
          </p>
          <h1 className="mx-auto mt-7 max-w-[820px] text-[44px] font-semibold leading-[1.06] md:text-[68px] md:leading-[72px]" style={{ letterSpacing: "-0.034em" }}>
            Screen every applicant, in Hindi and English.
          </h1>
          <p className="mx-auto mt-6 max-w-[620px] text-[18px] leading-[28px] text-ink-2">
            An AI interviewer calls each applicant, waits for their answers, and hands HR a scored shortlist with the evidence.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard" className={primaryBtn}>Open dashboard</Link>
            <a href="#how" className={secondaryBtn}>See how it works</a>
          </div>

          <div className="mx-auto mt-16 max-w-[1040px] overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-[0_24px_60px_-28px_rgba(20,20,20,0.18)]" aria-label="Product preview">
            <div className="flex items-center gap-1.5 border-b border-line bg-sunken px-5 py-3.5" aria-hidden>
              {[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-line-strong" />)}
            </div>
            <ul className="p-2">
              {preview.map((r) => (
                <li key={r.name} className="flex items-center gap-4 border-b border-line px-4 py-3.5 last:border-0">
                  <Avatar name={r.name} />
                  <div className="min-w-0 flex-1">
                    <div className="t-body-m">{r.name}</div>
                    <div className="t-small text-ink-3">{r.sub}</div>
                  </div>
                  <span className="t-body tabular-nums">{r.score}</span>
                  <span className="hidden w-[110px] sm:block"><Chip tone={r.tone}>{r.verdict}</Chip></span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-y border-line bg-surface">
          <div className={`${wrap} grid gap-5 py-9 md:grid-cols-3`}>
            {strip.map(([t, s]) => (
              <div key={t}><div className="t-small-m">{t}</div><div className="t-small mt-0.5 text-ink-3">{s}</div></div>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-20 py-24">
          <div className={wrap}>
            <Label>HOW IT WORKS</Label>
            <h2 className={`${h2} max-w-[900px]`}>From applicant list to shortlist, without the phone tag.</h2>
            <ol className="mt-12 grid gap-4 md:grid-cols-4">
              {steps.map(([n, t, b]) => (
                <li key={n} className="rounded-xl border border-line bg-surface p-5">
                  <div className="t-mono text-[11px] text-ink-3">{n}</div>
                  <div className="t-body-m mt-3">{t}</div>
                  <p className="t-small mt-2 text-ink-2" style={{ lineHeight: "18px" }}>{b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 bg-surface py-24">
          <div className={wrap}>
            <Label>FEATURES</Label>
            <h2 className={`${h2} max-w-[900px]`}>Built for the hard parts of screening calls.</h2>
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ Icon, title, body }) => (
                <li key={title} className="rounded-xl border border-line bg-bg p-6">
                  <span className="flex size-10 items-center justify-center rounded-[10px] border border-line bg-surface"><Icon className="size-4" strokeWidth={1.75} /></span>
                  <div className="t-body-m mt-5">{title}</div>
                  <p className="t-small mt-1.5 text-ink-2" style={{ lineHeight: "18px" }}>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="responsible" className="scroll-mt-20 bg-primary py-24 text-on-primary">
          <div className={`${wrap} grid gap-12 md:grid-cols-2`}>
            <div>
              <Label>BUILT RESPONSIBLY</Label>
              <h2 className={`${h2} max-w-[460px] text-white`}>A screener you can explain to an applicant.</h2>
            </div>
            <ul>
              {rules.map((r) => (
                <li key={r} className="t-small flex items-start gap-4 border-b border-white/[0.16] py-4 first:pt-0 last:border-0" style={{ fontSize: 13 }}>
                  <Check className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden />{r}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 py-24">
          <div className={wrap}>
            <Label>FAQ</Label>
            <h2 className={h2}>Questions, answered.</h2>
            <div className="mt-12 border-t border-line">
              {faqs.map(([q, a], i) => (
                <details key={q} open={i === 0} className="group border-b border-line py-5">
                  <summary className="t-body-m flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                    {q}
                    <Plus className="size-4 shrink-0 text-ink-2 group-open:hidden" aria-hidden />
                    <Minus className="hidden size-4 shrink-0 text-ink-2 group-open:block" aria-hidden />
                  </summary>
                  <p className="t-small mt-2 max-w-[900px] text-ink-2" style={{ fontSize: 13 }}>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`${wrap} pb-24`}>
          <div className="rounded-[20px] bg-sunken px-6 py-16 text-center md:py-20">
            <h2 className="mx-auto max-w-[640px] text-[30px] font-semibold leading-[1.17] tracking-[-0.022em] md:text-[36px] md:leading-[42px]">Give every applicant a first-round call.</h2>
            <p className="t-body mt-3 text-ink-2">See the dashboard with demo data. No keys needed.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/dashboard" className={primaryBtn}>Open dashboard</Link>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={secondaryBtn}>Read the README</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className={`${wrap} grid gap-10 py-14 md:grid-cols-[1.6fr_1fr_1fr_1fr]`}>
          <div>
            <Logo />
            <p className="t-small mt-4 max-w-[260px] text-ink-2">A voice AI interviewer for first-round screening. Built on CallKaro AI for HireRight Tech.</p>
          </div>
          <FooterCol title="PRODUCT" items={[["How it works", "#how"], ["Features", "#features"], ["Responsible", "#responsible"], ["FAQ", "#faq"], ["Dashboard", "/dashboard"]]} />
          <FooterCol title="PROJECT" items={[["README", REPO_URL], ["Source on GitHub", REPO_URL], ["Demo mode", "/dashboard"]]} />
          <div>
            <div className="t-label text-ink-3">CONNECT</div>
            <ul className="mt-4 space-y-3">
              {[
                ["LinkedIn", "https://www.linkedin.com/in/harshsinha12", LinkedInIcon],
                ["GitHub", "https://github.com/harshsinha-12", GitHubIcon],
                ["X", "https://x.com/sinhaharsh12", XIcon],
                ["harshsinha.dev", "https://harshsinha.dev", GlobeIcon],
              ].map(([l, h, Icon]) => {
                const I = Icon as () => React.JSX.Element;
                return (
                  <li key={l as string}>
                    <a href={h as string} target="_blank" rel="noopener noreferrer" aria-label={l === "harshsinha.dev" ? "Website" : (l as string)}
                      className="t-small flex items-center gap-2.5 text-ink-2 hover:text-ink"><span className="[&_svg]:size-3.5"><I /></span>{l as string}</a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <div className={`${wrap} flex flex-col gap-1 py-6 sm:flex-row sm:items-center sm:justify-between`}>
            <p className="t-small text-ink-3">Built by Harsh Sinha for the CallKaro AI Forward Deployed Engineer round.</p>
            <p className="t-small text-ink-3">© 2026 Screener</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterCol({ title, items }: { title: string; items: string[][] }) {
  return (
    <div>
      <div className="t-label text-ink-3">{title}</div>
      <ul className="mt-4 space-y-3">
        {items.map(([l, h]) => (
          <li key={l}>
            {h.startsWith("/") || h.startsWith("#")
              ? (h.startsWith("/") ? <Link href={h} className="t-small text-ink-2 hover:text-ink">{l}</Link> : <a href={h} className="t-small text-ink-2 hover:text-ink">{l}</a>)
              : <a href={h} target="_blank" rel="noopener noreferrer" className="t-small text-ink-2 hover:text-ink">{l}</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}
