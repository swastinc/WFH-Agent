import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { EmployeePerson } from "./EmployeeDetails";
type Settings = { inactiveMinutes: number; awayCount: number };
type Snapshot = { rows: EmployeePerson[]; lastSyncedAt: string; today: string };
const defaults: Settings = { inactiveMinutes: 20, awayCount: 3 };
const Context = createContext<{
  snapshot: Snapshot | null;
  error: string;
  busy: boolean;
  refresh: () => void;
  settings: Settings;
  saveSettings: (value: Settings) => void;
  storageError: string;
} | null>(null);
export function WorkspaceData({
  children,
  account,
  onSignedOut,
}: {
  children: ReactNode;
  account: string;
  onSignedOut: () => void;
}) {
  const key = `worksphere.thresholds.${account}`;
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) || "null");
      return s &&
        Number.isInteger(s.inactiveMinutes) &&
        s.inactiveMinutes >= 1 &&
        s.inactiveMinutes <= 480 &&
        Number.isInteger(s.awayCount) &&
        s.awayCount >= 1 &&
        s.awayCount <= 100
        ? s
        : defaults;
    } catch {
      return defaults;
    }
  });
  const [storageError, setStorageError] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0);
  const signOut = useRef(onSignedOut);
  signOut.current = onSignedOut;
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function sync() {
      setBusy(true);
      setError("");
      try {
        const r = await fetch("/api/my-team?scope=all&refresh=true", {
          signal: controller.signal,
          cache: "no-store",
        });
        const d = await r.json();
        if (controller.signal.aborted) return;
        if (r.status === 401) {
          signOut.current();
          return;
        }
        if (!r.ok) throw Error(d.error || "Unable to refresh team");
        if (!Array.isArray(d.rows)) throw Error("Invalid team response");
        setSnapshot(d);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Unable to refresh");
          setSnapshot(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setBusy(false);
          timer = window.setTimeout(sync, 60000);
        }
      }
    }
    void sync();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt]);
  function saveSettings(value: Settings) {
    setSettings(value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setStorageError("");
    } catch {
      setStorageError(
        "Saved for this session only; browser storage is unavailable.",
      );
    }
  }
  return (
    <Context.Provider
      value={{
        snapshot,
        error,
        busy,
        refresh: () => setAttempt((n) => n + 1),
        settings,
        saveSettings,
        storageError,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useWorkspaceData() {
  const ctx = useContext(Context);
  if (!ctx) throw Error("Workspace data provider missing");
  return ctx;
}
export function usePresenceAlerts() {
  const { snapshot, settings, error } = useWorkspaceData();
  if (
    !snapshot ||
    error ||
    Date.now() - Date.parse(snapshot.lastSyncedAt) > 300000
  )
    return [];
  return snapshot.rows.flatMap((person) => {
    const s = person.presenceSpans;
    if (!s) return [];
    const alerts: { key: string; person: EmployeePerson; message: string }[] =
      [];
    if (
      s.currentInactiveStatus &&
      (s.currentInactiveSeconds ?? 0) >= settings.inactiveMinutes * 60
    )
      alerts.push({
        key: `${person.id}:duration`,
        person,
        message: `${s.currentInactiveStatus} for approximately ${Math.floor((s.currentInactiveSeconds ?? 0) / 60)} minutes across consecutive checks.`,
      });
    if ((s.awayCount ?? 0) >= settings.awayCount)
      alerts.push({
        key: `${person.id}:count`,
        person,
        message: `${s.awayCount} observed Away transitions on ${s.date} (${s.timezone}).`,
      });
    return alerts;
  });
}
