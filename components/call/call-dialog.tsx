"use client";
import type { CandidateDetail, Candidate } from "@/lib/contract";
export function CallDialog(_: { open: boolean; candidate: Candidate | CandidateDetail; onClose: () => void; onPlaced: () => void }) {
  return null;
}
