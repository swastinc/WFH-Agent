import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Avatar } from "../components/common";
type Classification = {
  classification: string;
  confidence: number | null;
  reason: string;
  is_wfh_today: boolean | null;
  detected_start_date: string | null;
  detected_end_date: string | null;
};
type Member = {
  id: string;
  name: string | null;
  principalName: string | null;
  designation: string | null;
  department: string | null;
  officeLocation: string | null;
  reportingManagerId: string;
  level: number;
  presence: string | null;
  activity: string | null;
  statusMessage: string | null;
  statusState: string;
  published: string | null;
  expiry: { dateTime: string; timeZone: string } | null;
  classification: Classification;
};
type Snapshot = {
  manager: { id: string; name: string | null };
  scope: string;
  rows: Member[];
  lastSyncedAt: string;
  today: string;
};
type Session = {
  configured: boolean;
  missing: string[];
  authenticated: boolean;
  aiConfigured: boolean;
  autoRefreshSeconds: number;
};
const labels: Record<string, string> = {
  WFH_CONFIRMED: "WFH Confirmed",
  LIKELY_WFH: "Likely WFH",
  NOT_WFH: "Not WFH",
  UNCLEAR: "Unclear",
  NO_STATUS_MESSAGE: "No Status Message",
  CLASSIFICATION_UNAVAILABLE: "Classification Unavailable",
};
export default function MyTeamWfh({
  onSignedOut,
}: {
  onSignedOut: () => void;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState("all");
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [department, setDepartment] = useState("all");
  const [presence, setPresence] = useState("all");
  const [selected, setSelected] = useState<Member | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    setSnapshot(null);
    setSelected(null);
    async function load() {
      try {
        const authResponse = await fetch("/api/session", {
          signal: controller.signal,
        });
        if (!authResponse.ok)
          throw new Error(
            "Backend unavailable. Start npm run server and retry.",
          );
        const auth = (await authResponse.json()) as Session;
        setSession(auth);
        if (!auth.configured || !auth.authenticated) {
          onSignedOut();
          return;
        }
        const response = await fetch(
          `/api/my-team?scope=${scope}&refresh=${refresh > 0}`,
          { signal: controller.signal },
        );
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) {
            onSignedOut();
            return;
          }
          throw new Error(result.error || "Microsoft Graph connection failed.");
        }
        if (!Array.isArray(result.rows))
          throw new Error("Invalid backend response.");
        setSnapshot(result);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Connection failed.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [scope, refresh]);
  useEffect(() => {
    if (!session?.authenticated || busy) return;
    const timer = window.setInterval(
      () => setRefresh((n) => n + 1),
      Math.max(60, session.autoRefreshSeconds) * 1000,
    );
    return () => clearInterval(timer);
  }, [session, busy]);
  useEffect(() => {
    if (!selected) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selected]);
  const rows = snapshot?.rows ?? [];
  const filtered = rows.filter(
    (e) =>
      (category === "all" || e.classification.classification === category) &&
      (department === "all" || e.department === department) &&
      (presence === "all" || e.presence === presence) &&
      `${e.name ?? ""} ${e.principalName ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="wfh-page">
      <header className="wfh-heading">
        <div>
          <span className="wfh-eyebrow">
            MICROSOFT TEAMS · MANAGER WORKSPACE
          </span>
          <h1>WFH classifications</h1>
          <p>Employee declarations, with the original message for context.</p>
        </div>
        <button disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
          <RefreshCw size={15} />
          {busy ? "Connecting…" : "Refresh"}
        </button>
      </header>
      {error && (
        <div role="alert" className="wfh-error">
          {error}
        </div>
      )}
      {busy && !snapshot && (
        <div className="panel wfh-setup" role="status">
          Connecting securely. No employee results are shown until
          synchronization succeeds.
        </div>
      )}
      {session?.authenticated && (
        <>
          <div className="wfh-toolbar">
            <label>
              Reporting scope
              <select
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value);
                  setSnapshot(null);
                  setSelected(null);
                }}
              >
                <option value="all">All reporting employees</option>
                <option value="direct">Direct reports only</option>
              </select>
            </label>
            <button
              onClick={async () => {
                const r = await fetch("/auth/logout", { method: "POST" });
                if (r.ok) {
                  setSnapshot(null);
                  setSelected(null);
                  setSession({ ...session, authenticated: false });
                  onSignedOut();
                } else setError("Sign-out failed. Please retry.");
              }}
            >
              Sign out
            </button>
          </div>
          {!session.aiConfigured && (
            <div className="wfh-notice">
              Configure AI_API_KEY and AI_MODEL to enable OpenAI classification.
              Graph records can still be retrieved.
            </div>
          )}
          {snapshot && (
            <>
              <p className="wfh-sync">
                {snapshot.manager.name ?? "Signed-in manager"} · Last
                synchronized {new Date(snapshot.lastSyncedAt).toLocaleString()}{" "}
                · Automatic refresh every {session.autoRefreshSeconds}s
              </p>
              <section className="wfh-kpis">
                <div>
                  <strong>{rows.length}</strong>
                  <span>Total employees under me</span>
                </div>
                {Object.entries(labels)
                  .filter(([k]) => k !== "CLASSIFICATION_UNAVAILABLE")
                  .map(([key, label]) => (
                    <div key={key}>
                      <strong>
                        {
                          rows.filter(
                            (e) => e.classification.classification === key,
                          ).length
                        }
                      </strong>
                      <span>{label}</span>
                    </div>
                  ))}
              </section>
              <p className="wfh-notice">
                “Confirmed” describes the message, not verified physical
                location. Graph does not expose other employees’ message
                publication/expiry times. Applicability today may be unknown.{" "}
                {
                  rows.filter(
                    (e) =>
                      e.classification.classification ===
                      "CLASSIFICATION_UNAVAILABLE",
                  ).length
                }{" "}
                classifications unavailable.
              </p>
              <div className="wfh-filters">
                <input
                  aria-label="Search team members"
                  placeholder="Search employee…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <select
                  aria-label="WFH classification"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="all">All classifications</option>
                  {Object.entries(labels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Team department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                >
                  <option value="all">All departments</option>
                  {[
                    ...new Set(rows.map((e) => e.department).filter(Boolean)),
                  ].map((d) => (
                    <option key={d!}>{d}</option>
                  ))}
                </select>
                <select
                  aria-label="Teams presence"
                  value={presence}
                  onChange={(e) => setPresence(e.target.value)}
                >
                  <option value="all">All presence</option>
                  {[
                    ...new Set(rows.map((e) => e.presence).filter(Boolean)),
                  ].map((p) => (
                    <option key={p!}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="panel wfh-table" id="team-directory">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Employee",
                        "Designation",
                        "Department",
                        "Teams presence",
                        "WFH classification",
                        "Confidence",
                        "Status message",
                      ].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <button
                            className="wfh-person"
                            onClick={() => setSelected(e)}
                          >
                            <Avatar name={e.name ?? "?"} />
                            <span>{e.name ?? "Name unavailable"}</span>
                          </button>
                        </td>
                        <td>{e.designation ?? "Not provided"}</td>
                        <td>{e.department ?? "Not provided"}</td>
                        <td>{e.presence ?? "Unavailable"}</td>
                        <td>{labels[e.classification.classification]}</td>
                        <td>
                          {e.classification.confidence === null
                            ? "—"
                            : `${Math.round(e.classification.confidence * 100)}%`}
                        </td>
                        <td>
                          {e.statusMessage ??
                            (e.statusState === "missing"
                              ? "No Status Message"
                              : "Status message unavailable")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtered.length && (
                  <div className="empty">
                    {rows.length
                      ? "No employees match these filters."
                      : "Microsoft Graph returned no active reporting employees."}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
      {selected && (
        <div className="wfh-modal-backdrop" onClick={() => setSelected(null)}>
          <section
            className="wfh-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Employee WFH declaration"
            onClick={(e) => e.stopPropagation()}
          >
            <button autoFocus onClick={() => setSelected(null)}>
              Close
            </button>
            <h2>{selected.name ?? "Name unavailable"}</h2>
            <p>
              {selected.designation ?? "Designation not provided"} ·{" "}
              {selected.department ?? "Department not provided"}
            </p>
            <p>
              {selected.principalName ?? "UPN unavailable"} ·{" "}
              {selected.officeLocation ?? "Office location not provided"}
            </p>
            <h3>Original Teams status message</h3>
            <blockquote>
              {selected.statusMessage ??
                (selected.statusState === "missing"
                  ? "No Status Message"
                  : "Status message unavailable")}
            </blockquote>
            <h3>{labels[selected.classification.classification]}</h3>
            <p>{selected.classification.reason}</p>
            <dl>
              <dt>Confidence</dt>
              <dd>
                {selected.classification.confidence === null
                  ? "Unavailable"
                  : `${Math.round(selected.classification.confidence * 100)}%`}
              </dd>
              <dt>WFH today</dt>
              <dd>
                {selected.classification.is_wfh_today === null
                  ? "Unknown"
                  : selected.classification.is_wfh_today
                    ? "Declared for today"
                    : "No current declaration"}
              </dd>
              <dt>Detected dates</dt>
              <dd>
                {selected.classification.detected_start_date ?? "Unknown"} –{" "}
                {selected.classification.detected_end_date ?? "Unknown"}
              </dd>
              <dt>Teams presence / activity</dt>
              <dd>
                {selected.presence ?? "Unavailable"} /{" "}
                {selected.activity ?? "Unavailable"}
              </dd>
              <dt>Published</dt>
              <dd>{selected.published ?? "Not exposed by Microsoft Graph"}</dd>
              <dt>Expires</dt>
              <dd>
                {selected.expiry
                  ? `${selected.expiry.dateTime} ${selected.expiry.timeZone}`
                  : "Not exposed by Microsoft Graph"}
              </dd>
              <dt>Last synchronized</dt>
              <dd>{snapshot?.lastSyncedAt}</dd>
              <dt>Reporting level</dt>
              <dd>{selected.level}</dd>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}
