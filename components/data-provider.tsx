"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Candidate, SettingsResponse } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";

type State = {
  settings: SettingsResponse | null;
  settingsFailed: boolean;
  retrySettings: () => void;
  candidates: Candidate[] | null;
  error: string | null;
  refresh: () => Promise<void>;
};
const Ctx = createContext<State | null>(null);

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("DataProvider missing");
  return v;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const loadSettings = useCallback(() => {
    api.settings().then(setSettings).catch(() => { setSettings(null); setSettingsFailed(true); });
  }, []);
  const retrySettings = useCallback(() => { setSettingsFailed(false); loadSettings(); }, [loadSettings]);

  const refresh = useCallback(async () => {
    try {
      setCandidates(await api.candidates());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong.");
    }
  }, []);

  useEffect(() => {
    loadSettings();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh, loadSettings]);

  // Calls can finish while the user is elsewhere, so keep summaries fresh.
  const inFlight = candidates?.some((c) => [c.latestCall, c.latestLiveCall, c.latestTestCall].some((l) => l && (l.status === "pending" || l.status === "queued"))) ?? false;
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => void refresh(), 5000);
    return () => clearInterval(t);
  }, [inFlight, refresh]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, [refresh]);

  const value = useMemo(() => ({ settings, settingsFailed, retrySettings, candidates, error, refresh }), [settings, settingsFailed, retrySettings, candidates, error, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
