import type { ResumeSummary } from "./contract";

export function plainResumeLine(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}<>{}|]/gu, " ").replace(/\s+/g, " ").trim();
}

export function resumeMetadata(summary?: ResumeSummary) {
  if (!summary) return { resume_summary: "No resume on file.", resume_probes: "none" };
  const { headline, education, experience, projects, skills, probe_topics } = summary;
  const school = [education.college, education.year].filter(Boolean).join(", ");
  return {
    resume_summary: plainResumeLine([
      headline,
      ...projects.map(({ name, one_line, tech }) => `${name}: ${one_line}${tech.length ? ` (${tech.join(", ")})` : ""}`),
      ...experience.map(({ company, role, one_line }) => `${role} at ${company}: ${one_line}`),
      school && `Education: ${school}`,
      skills.length && `Skills: ${skills.join(", ")}`,
    ].filter(Boolean).join(". ")).slice(0, 1200).toWellFormed().trim() || "No resume on file.",
    resume_probes: probe_topics.slice(0, 3).map(plainResumeLine).filter(Boolean).join(" | ") || "none",
  };
}
