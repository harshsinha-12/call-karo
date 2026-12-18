import { GitHubIcon, GlobeIcon, LinkedInIcon, XIcon } from "./landing/icons";

/** Single source for author links. Used by the landing footer and the dashboard footer. */
export const SOCIALS = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/harshsinha12", Icon: LinkedInIcon },
  { label: "GitHub", href: "https://github.com/harshsinha-12", Icon: GitHubIcon },
  { label: "X", href: "https://x.com/sinhaharsh12", Icon: XIcon },
  { label: "Website", href: "https://harshsinha.dev", Icon: GlobeIcon },
] as const;
export const REPO_URL = "https://github.com/harshsinha-12/call-karo";

export function SocialLinks({ size = "md", repoLabel = "Repo" }: { size?: "sm" | "md"; repoLabel?: string }) {
  const box = size === "sm" ? "size-8" : "size-9";
  const height = size === "sm" ? "h-8" : "h-9";
  return (
    <ul className="flex items-center gap-2" aria-label="Social links">
      {SOCIALS.map(({ label, href, Icon }) => (
        <li key={label}>
          <a href={href} aria-label={label} target="_blank" rel="noopener noreferrer"
            className={`flex ${box} items-center justify-center rounded-lg border border-line text-ink-2 transition-colors hover:bg-sunken hover:text-ink`}>
            <Icon />
          </a>
        </li>
      ))}
      <li>
        <a href={REPO_URL} aria-label="Source code on GitHub" target="_blank" rel="noopener noreferrer"
          className={`t-small-m flex ${height} items-center gap-1.5 rounded-lg border border-line px-3 text-ink-2 transition-colors hover:bg-sunken hover:text-ink`}>
          {repoLabel}
        </a>
      </li>
    </ul>
  );
}
