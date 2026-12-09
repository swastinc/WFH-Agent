import { ArrowLeft, Activity, MapPin, ShieldCheck, Users } from "lucide-react";
import EmployeeAvatar from "./EmployeeAvatar";

export type EmployeePerson = {
  id: string;
  name: string | null;
  department: string | null;
  designation?: string | null;
  presence: string | null;
  statusMessage?: string | null;
  principalName?: string | null;
  officeLocation?: string | null;
  activity?: string | null;
  statusState?: string;
  presenceSpans?: {
    date: string;
    timezone: string;
    availableSeconds: number;
    awaySeconds: number;
    otherSeconds: number;
    untrackedSeconds: number;
    intervals: number;
    firstObservedAt: string | null;
    lastObservedAt: string | null;
    awayCount?: number;
    currentInactiveSeconds?: number;
    currentInactiveStatus?: string | null;
  };
  presenceHistory?: {
    observedAt: string;
    presence: string | null;
    activity: string | null;
  }[];
  classification?: {
    classification?: string;
    reason?: string;
    confidence?: number | null;
    is_wfh_today: boolean | null;
  };
};

const labels: Record<string, string> = {
  WFH_CONFIRMED: "Remote work declared",
  LIKELY_WFH: "Likely remote work",
  NOT_WFH: "Not a WFH declaration",
  UNCLEAR: "Work location unclear",
  NO_STATUS_MESSAGE: "No status message",
  CLASSIFICATION_UNAVAILABLE: "Classification unavailable",
};

export default function EmployeeDetails({
  person,
  demo,
  lastSyncedAt,
  onBack,
}: {
  person: EmployeePerson;
  demo: boolean;
  lastSyncedAt?: string | null;
  onBack: () => void;
}) {
  const classification =
    labels[person.classification?.classification ?? ""] ??
    "Classification unavailable";
  const spans = person.presenceSpans;
  const duration = (seconds: number) =>
    `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m ${Math.floor(seconds % 60)}s`;
  const cards = [
    {
      label: "Teams presence",
      value: person.presence || "Not provided",
      icon: Users,
      color: "blue",
      note: "Latest Teams presence",
    },
    {
      label: "Teams activity",
      value: person.activity || "Not provided",
      icon: Activity,
      color: "green",
      note: "Latest Teams activity",
    },
    {
      label: "WFH declaration",
      value: classification,
      icon: ShieldCheck,
      color: "green",
      note: "Based on the status message",
    },
    {
      label: "Office location",
      value: person.officeLocation || "Not provided",
      icon: MapPin,
      color: "amber",
      note: "Directory office · not live location",
    },
  ];
  return (
    <article className="employee-reference">
      <button className="employee-back" onClick={onBack}>
        <ArrowLeft size={14} />
        Back to {demo ? "demo" : "overview"}
      </button>
      <header className="employee-brand">
        <div>
          <h1>WorkSphere</h1>
          <p>WFH Intelligence · Employee Overview</p>
        </div>
        <span className="employee-badge">
          {demo ? "Demo overview" : "Live overview"}
        </span>
      </header>
      {demo && (
        <p className="employee-demo-note">
          Sample data · Illustrative employee details
        </p>
      )}
      <section className="employee-identity">
        <EmployeeAvatar
          key={person.id}
          id={person.id}
          name={person.name}
          demo={demo}
          className="employee-initials"
        />
        <div className="employee-person">
          <h2>{person.name || "Unnamed employee"}</h2>
          <p>
            {person.designation || "Role not provided"} ·{" "}
            {person.department || "Department not provided"}
          </p>
          <p>
            <span
              className={`employee-badge presence-${person.presence?.toLowerCase()}`}
            >
              {person.presence || "Unknown presence"}
            </span>{" "}
            {["WFH_CONFIRMED", "LIKELY_WFH"].includes(
              person.classification?.classification ?? "",
            ) && (
              <span className="employee-remote-label">
                Remote work declared
              </span>
            )}
          </p>
        </div>
        <div className="employee-id">
          <small>Directory ID</small>
          <span title={person.id}>
            {person.id.length > 16 ? `${person.id.slice(0, 8)}…` : person.id}
          </span>
        </div>
      </section>
      <section className="employee-card employee-live-summary employee-snapshot">
        <div className="employee-section-title">
          <h2>Current snapshot</h2>
          <small>
            {demo
              ? "Sample data"
              : lastSyncedAt
                ? new Date(lastSyncedAt).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : "Latest available data"}
          </small>
        </div>
        <div className="employee-activity-grid">
          <div>
            <small>Microsoft account</small>
            <p>{person.principalName || "Not provided"}</p>
          </div>
          <div>
            <small>Department</small>
            <p>{person.department || "Not provided"}</p>
          </div>
          <div>
            <small>Job title</small>
            <p>{person.designation || "Not provided"}</p>
          </div>
          <div>
            <small>Last refreshed</small>
            <p className="green">
              {demo
                ? "Demo snapshot"
                : lastSyncedAt
                  ? new Date(lastSyncedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Not provided"}
            </p>
          </div>
        </div>
        <p className="employee-caption">
          Current profile and Teams signals from the latest refresh.
        </p>
      </section>
      <section className="employee-metrics employee-current-metrics">
        {!demo && (
          <div className="employee-card" style={{ gridColumn: "1 / -1" }}>
            <div className="employee-section-title">
              <h2>Today’s observed time</h2>
              {spans && (
                <small>
                  {spans.date} · {spans.timezone}
                </small>
              )}
            </div>
            <div className="employee-activity-grid">
              <div>
                <small>Available span</small>
                <strong className="green">
                  {spans?.intervals
                    ? duration(spans.availableSeconds)
                    : spans
                      ? "Waiting for next check"
                      : "Tracking not connected"}
                </strong>
              </div>
              <div>
                <small>Away / Be right back span</small>
                <strong className="amber">
                  {spans?.intervals
                    ? duration(spans.awaySeconds)
                    : spans
                      ? "Waiting for next check"
                      : "Tracking not connected"}
                </strong>
              </div>
            </div>
            <p className="employee-caption">
              Estimated from one-minute checks while this page is open. Each
              interval uses the earlier status; gaps over five minutes are
              untracked. Busy, DND and offline are excluded from both spans.
            </p>
            {!spans && (
              <p className="wfh-notice">
                The backend has not returned time tracking data. Restart the
                backend, sign in again, and refresh.
              </p>
            )}
            {spans && (
              <p className="employee-caption">
                Other observed time: {duration(spans.otherSeconds)} · Untracked
                gaps between checks: {duration(spans.untrackedSeconds)}
              </p>
            )}
            {spans && (
              <p className="employee-caption">
                Observed Away transitions today: {spans.awayCount ?? 0}
              </p>
            )}
          </div>
        )}
        {cards.map(({ label, value, icon: Icon, color, note }) => (
          <div className="employee-card employee-metric" key={label}>
            <div>
              <Icon size={15} className={color} />
              <small>{label}</small>
            </div>
            <strong>{value}</strong>
            <p>{note}</p>
          </div>
        ))}
      </section>
      <section className="employee-card employee-live-summary employee-status-panel">
        <h2>Teams status message</h2>
        <blockquote className="employee-status-quote">
          {person.statusMessage ||
            (person.statusState === "missing"
              ? "No status message set"
              : "Teams did not provide a status message")}
        </blockquote>
        <div className="employee-status-result">
          <span>Work location declaration</span>
          <span className="employee-badge">{classification}</span>
        </div>
        {person.classification?.reason && (
          <p className="employee-caption">{person.classification.reason}</p>
        )}
        {person.classification?.confidence != null && (
          <div className="employee-confidence">
            <div>
              <small>AI classification confidence</small>
              <span>{Math.round(person.classification.confidence * 100)}%</span>
            </div>
            <progress
              aria-label="AI classification confidence"
              max={100}
              value={Math.round(person.classification.confidence * 100)}
            />
          </div>
        )}
        <p className="employee-caption">
          WFH classification reflects the status message; it does not verify
          physical location. Presence reflects the latest overview refresh.
        </p>
      </section>
      <section className="employee-card employee-live-summary">
        <h2>Teams presence timeline</h2>
        <p className="employee-caption">
          Observed snapshots · gaps between checks are not tracked
        </p>
        {person.presenceHistory?.length ? (
          <ol className="presence-observations">
            {person.presenceHistory.map((item) => (
              <li key={item.observedAt}>
                <span
                  className={`employee-badge presence-${item.presence?.toLowerCase()}`}
                >
                  {item.presence || "Unknown"}
                </span>
                <span>{item.activity || "Activity unavailable"}</span>
                <time dateTime={item.observedAt}>
                  {new Date(item.observedAt).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="employee-caption">
            No observations collected yet. Return to Overview and refresh to
            record current presence.
          </p>
        )}
        <p className="employee-caption">
          Records are stored in server memory for this sign-in session, up to 8
          hours and 6,000 checks per employee. Signing out or restarting the
          server clears them. Time before recording started is unknown. This is
          not an attendance or active-time record.
        </p>
      </section>
    </article>
  );
}
