"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Candidate, SettingsResponse } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";

type State = {
  settings: SettingsResponse | null;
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

  const refresh = useCallback(async () => {
    try {
      setCandidates(await api.candidates());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong.");
    }
  }, []);

  useEffect(() => {
    api.settings().then(setSettings).catch(() => setSettings(null));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ settings, candidates, error, refresh }), [settings, candidates, error, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
