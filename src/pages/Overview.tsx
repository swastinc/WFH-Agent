import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import EmployeeDetails, {
  type EmployeePerson,
} from "../components/EmployeeDetails";
import { Users, Clock, WifiOff, Activity } from "lucide-react";
import EmployeeAvatar from "../components/EmployeeAvatar";
import { useWorkspaceData } from "../components/WorkspaceData";
type Person = EmployeePerson;
const samples: Person[] = [
  {
    id: "demo-1",
    name: "Rahul Kumar",
    principalName: "rahul.kumar@example.com",
    designation: "Software Engineer",
    activity: "Available",
    officeLocation: "Bengaluru",
    statusMessage: "Working from home",
    classification: { classification: "WFH_CONFIRMED", is_wfh_today: null },
    department: "Engineering",
    presence: "Available",
  },
  {
    id: "demo-2",
    name: "Priya Sharma",
    principalName: "priya.sharma@example.com",
    designation: "QA Engineer",
    activity: "InAMeeting",
    officeLocation: "Pune",
    statusMessage: "Working remotely",
    classification: { classification: "WFH_CONFIRMED", is_wfh_today: null },
    department: "Quality Assurance",
    presence: "Busy",
  },
  {
    id: "demo-3",
    name: "Amit Singh",
    principalName: "amit.singh@example.com",
    designation: "Operations Specialist",
    activity: "Away",
    officeLocation: "Delhi",
    statusMessage: "In the office",
    classification: { classification: "NOT_WFH", is_wfh_today: false },
    department: "Operations",
    presence: "Away",
  },
  {
    id: "demo-4",
    name: "Neha Verma",
    principalName: "neha.verma@example.com",
    designation: "HR Specialist",
    activity: "Available",
    officeLocation: "Bengaluru",
    statusMessage: "WFH",
    classification: { classification: "WFH_CONFIRMED", is_wfh_today: null },
    department: "Human Resources",
    presence: "Available",
  },
];
const colors = ["#4285f4", "#34a853", "#fbbc04", "#ea4335", "#9ca3af"];
export default function Overview({
  demo = false,
}: {
  demo?: boolean;
  onSignedOut: () => void;
}) {
  const shared = useWorkspaceData();
  const [rows, setRows] = useState<Person[]>([]),
    [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!demo),
    [selected, setSelected] = useState<Person | null>(null),
    [refresh, setRefresh] = useState(0),
    [cardFilter, setCardFilter] = useState<number | null>(null),
    [department, setDepartment] = useState("all");
  useEffect(() => {
    setRows([]);
    setLastSyncedAt(null);
    setError("");
    if (demo) {
      setRows(
        samples.map((person) => ({
          ...person,
          presenceHistory: [
            {
              observedAt: "2026-12-08T03:42:00Z",
              presence: "Available",
              activity: "Available",
            },
            {
              observedAt: "2026-12-08T04:12:00Z",
              presence: "Away",
              activity: "Away",
            },
            {
              observedAt: "2026-12-08T04:42:00Z",
              presence: person.presence,
              activity: person.activity ?? null,
            },
          ],
        })),
      );
      setLoading(false);
      return;
    }
    setLoading(shared.busy);
    setError(shared.error);
    setRows(shared.snapshot?.rows ?? []);
    if (shared.snapshot) {
      setSelected((previous) =>
        previous
          ? (shared.snapshot!.rows.find((p) => p.id === previous.id) ?? null)
          : null,
      );
      setLastSyncedAt(shared.snapshot.lastSyncedAt);
    }
  }, [demo, refresh, shared.snapshot, shared.busy, shared.error]);
  useEffect(() => {
    setSelected(null);
  }, [demo]);
  const people = rows.filter(
    (p) => department === "all" || p.department === department,
  );
  const groups = [
    ["Available"],
    ["Busy", "DoNotDisturb"],
    ["Away", "BeRightBack"],
    ["Offline"],
    [],
  ];
  const counts = groups.map(
    (g, i) =>
      people.filter((p) =>
        i === 4
          ? !groups
              .slice(0, 4)
              .flat()
              .includes(p.presence || "")
          : g.includes(p.presence || ""),
      ).length,
  );
  const ready = !loading && !error;
  const unavailable = people.filter(
    (p) => p.classification?.classification === "CLASSIFICATION_UNAVAILABLE",
  ).length;
  const matches = (p: Person, filter: number) =>
    filter === 0
      ? ["WFH_CONFIRMED", "LIKELY_WFH"].includes(
          p.classification?.classification ?? "",
        )
      : (filter === 1 ? [...groups[0], ...groups[1]] : groups[filter]).includes(
          p.presence ?? "",
        );
  const visiblePeople =
    cardFilter === null ? people : people.filter((p) => matches(p, cardFilter));
  const cards = [
    [
      "Remote employees",
      ready
        ? demo
          ? "3"
          : people.filter((p) =>
              ["WFH_CONFIRMED", "LIKELY_WFH"].includes(
                p.classification?.classification ?? "",
              ),
            ).length
        : "—",
      Users,
    ],
    ["Available / Busy", ready ? counts[0] + counts[1] : "—", Activity],
    ["Away", ready ? counts[2] : "—", Clock],
    ["Offline", ready ? counts[3] : "—", WifiOff],
  ];
  if (selected)
    return (
      <EmployeeDetails
        key={selected.id}
        person={selected}
        demo={demo}
        lastSyncedAt={lastSyncedAt}
        onBack={() => setSelected(null)}
      />
    );
  return (
    <div className="restored-overview">
      <header className="wfh-heading">
        <div>
          <h2>WorkSphere</h2>
          <small>WFH INTELLIGENCE · {demo ? "DEMO DATA" : "LIVE TEAM"}</small>
        </div>
        <button
          onClick={() => (demo ? setRefresh((n) => n + 1) : shared.refresh())}
          disabled={loading}
        >
          Refresh
        </button>
      </header>
      {demo && (
        <p className="wfh-notice">
          Demo workspace — all names and activity values here are illustrative.
        </p>
      )}
      {
        <>
          <h1>
            Good{" "}
            {new Date().getHours() < 12
              ? "morning"
              : new Date().getHours() < 17
                ? "afternoon"
                : "evening"}
            !
          </h1>
          <p>Here’s what’s happening across your remote workforce.</p>
          <div className="restore-toolbar">
            <span>{new Date().toLocaleDateString("en-GB")}</span>
            <select
              aria-label="Department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="all">All teams</option>
              {[...new Set(rows.map((p) => p.department).filter(Boolean))].map(
                (d) => (
                  <option key={d!}>{d}</option>
                ),
              )}
            </select>
          </div>
        </>
      }
      {error && (
        <p className="wfh-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p role="status">Loading real team data…</p>}
      <section className="restore-cards">
        {cards.map(([label, value, Icon], i) => {
          const Symbol = Icon as typeof Users;
          return (
            <button
              className={`restore-panel overview-filter-card ${cardFilter === i ? "is-selected" : ""}`}
              key={String(label)}
              disabled={!ready}
              aria-pressed={cardFilter === i}
              onClick={() => {
                setCardFilter(i);
                document
                  .getElementById("team-directory")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <Symbol size={17} color={colors[i]} />
              <strong>{String(value)}</strong>
              <span>{String(label)}</span>
              <small>
                {value === "—"
                  ? "Not available"
                  : demo
                    ? "Sample data"
                    : i === 0
                      ? "WFH / remote declarations"
                      : "Current presence"}
              </small>
            </button>
          );
        })}
      </section>
      {!demo && ready && unavailable > 0 && (
        <p className="wfh-notice" role="status">
          WFH count is incomplete: status messages could not be classified for{" "}
          {unavailable} employees. Check the AI connection or Teams
          status-message availability and refresh.
        </p>
      )}
      {!demo && (
        <p className="restore-footnote">
          WFH is based on status-message declarations, not verified location.
          Select a card to filter the directory.
        </p>
      )}
      {
        <>
          <section className="restore-panel">
            <h2>Workforce presence</h2>
            <div className="restore-bar">
              {ready &&
                counts.map((n, i) => (
                  <span
                    key={i}
                    style={{
                      width: `${people.length ? (n / people.length) * 100 : 0}%`,
                      background: colors[i],
                    }}
                  />
                ))}
            </div>
            <div className="restore-legend">
              {["Available", "Busy / DND", "Away", "Offline", "Unknown"].map(
                (label, i) => (
                  <span key={label}>
                    <i style={{ background: colors[i] }} />
                    {label}
                    <b>{ready ? counts[i] : "—"}</b>
                  </span>
                ),
              )}
            </div>
          </section>
          <section className="restore-panel" id="team-directory">
            <div className="employee-section-title">
              <h2>
                {cardFilter === null
                  ? "All people"
                  : String(cards[cardFilter][0])}{" "}
                · {visiblePeople.length}
              </h2>
              {cardFilter !== null && (
                <button onClick={() => setCardFilter(null)}>Show all</button>
              )}
            </div>
            {ready && !visiblePeople.length && (
              <p>No employees match this filter.</p>
            )}
            {visiblePeople.map((p) => (
              <button
                className="restore-person"
                key={p.id}
                onClick={() => setSelected(p)}
              >
                <EmployeeAvatar
                  key={p.id}
                  id={p.id}
                  name={p.name}
                  demo={demo}
                />
                <span>
                  <b>{p.name || "Unnamed employee"}</b>
                  <small>{p.department || "Department unavailable"}</small>
                </span>
                <em
                  className={`directory-status status-${p.presence?.toLowerCase() || "unknown"}`}
                >
                  {p.presence || "Unknown"}
                </em>
              </button>
            ))}
          </section>
          {!demo && (
            <Link to="/my-team-wfh">View WFH classification details →</Link>
          )}
        </>
      }
    </div>
  );
}
