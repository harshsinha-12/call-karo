import type { ResumeSummary } from "./contract";

export function plainResumeLine(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}<>{}|]/gu, " ").replace(/\s+/g, " ").trim();
}

const summaryLimit = 2000;
const currentRole = /^(present|current|currently|ongoing|now|till date|till now|to date)$/i;
// [highlights per entry, include skills, include education], from fullest to leanest.
const detailLevels = [
  [3, true, true], [3, false, true], [3, false, false], [2, false, false], [1, false, false], [0, false, false],
] as const;

export function resumeMetadata(summary?: ResumeSummary) {
  if (!summary) return { resume_summary: "No resume on file.", resume_probes: "none" };
  const { headline, education, experience, projects, skills, probe_topics } = summary;
  const school = [education.college, education.year].filter(Boolean).join(", ");
  const unstopped = (line: string) => line.replace(/\.+$/, "");
  const entry = (title: string, one_line: string, tech: string[] = [], highlights: string[] = []) =>
    [`${title}: ${unstopped(one_line)}${tech.length ? ` (${tech.join(", ")})` : ""}`, ...highlights.map(unstopped)].join("; ");
  const render = ([depth, withSkills, withSchool]: (typeof detailLevels)[number]) => plainResumeLine([
    headline,
    ...experience.map(({ company, role, end, one_line, tech, highlights }) => {
      const when = !end ? "" : currentRole.test(end) ? " (current)" : ` (end date: ${end})`;
      return entry(`${role} at ${company}${when}`, one_line, tech, highlights?.slice(0, depth));
    }),
    ...projects.map(({ name, one_line, tech, highlights }) => entry(name, one_line, tech, highlights?.slice(0, depth))),
    withSchool && school && `Education: ${school}`,
    withSkills && skills.length && `Skills: ${skills.join(", ")}`,
  ].filter(Boolean).join(". "));
  let text = "";
  for (const level of detailLevels) {
    text = render(level);
    if (text.length <= summaryLimit) break;
  }
  return {
    resume_summary: text.slice(0, summaryLimit).toWellFormed().trim() || "No resume on file.",
    resume_probes: probe_topics.slice(0, 5).map(plainResumeLine).filter(Boolean).join(" | ") || "none",
  };
}
