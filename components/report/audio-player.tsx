"use client";
import { useMemo, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import { clock } from "@/lib/ui/format";
import { cn } from "@/components/ui/cn";

const BARS = 64;

/** Decorative waveform: deterministic per call so it does not jump between renders. */
function bars(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rand = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296);
  return Array.from({ length: BARS }, (_, i) => {
    const envelope = 0.45 + 0.55 * Math.sin((i / BARS) * Math.PI);
    return Math.round(5 + (0.35 + rand() * 0.65) * envelope * 27);
  });
}

export function AudioPlayer({ src, callId, fallbackDuration }: { src: string | null; callId: string; fallbackDuration: number | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(fallbackDuration ?? 0);
  const [failed, setFailed] = useState(false);
  const heights = useMemo(() => bars(callId), [callId]);
  const progress = length ? time / length : 0;

  if (!src) {
    return <p className="t-body text-ink-3">No recording for this call yet.</p>;
  }

  function toggle() {
    const el = audio.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setFailed(true)); else el.pause();
  }
  function seek(fraction: number) {
    const el = audio.current;
    if (!el || !length) return;
    el.currentTime = Math.min(Math.max(fraction, 0), 1) * length;
    setTime(el.currentTime);
  }
  function key(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); seek(progress + 5 / (length || 1)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); seek(progress - 5 / (length || 1)); }
  }

  return (
    <div>
      <div className="flex items-center gap-4">
        <audio ref={audio} src={src} preload="metadata"
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
          onError={() => setFailed(true)} />
        <button type="button" onClick={toggle} aria-label={playing ? "Pause recording" : "Play recording"} disabled={failed}
          className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary text-on-primary transition-colors hover:bg-[#2a2a2a] disabled:cursor-not-allowed disabled:opacity-40">
          {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4 translate-x-px" fill="currentColor" />}
        </button>
        <div role="slider" tabIndex={0} aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(time)}
          aria-valuetext={`${clock(time)} of ${clock(length)}`} onKeyDown={key}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left) / r.width); }}
          className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-px sm:gap-[3px]">
          {heights.map((h, i) => (
            <span key={i} style={{ height: h }} className={cn("w-[3px] flex-1 rounded-full", i / BARS < progress ? "bg-ink" : "bg-line-strong")} />
          ))}
        </div>
        <div className="t-mono w-[44px] shrink-0 text-right tabular-nums text-ink">{clock(time)}</div>
        {failed && <span className="t-small text-bad">Could not load audio.</span>}
      </div>
    <a href={`/api/calls/${callId}/recording`}
      className="t-small-m mt-3 inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 py-1.5 text-ink hover:bg-sunken">
      <Download className="size-3.5" aria-hidden /> Download recording
    </a>
    </div>
  );
}
