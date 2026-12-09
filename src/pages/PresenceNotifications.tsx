import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useWorkspaceData,
  usePresenceAlerts,
} from "../components/WorkspaceData";
import EmployeeAvatar from "../components/EmployeeAvatar";
import EmployeeDetails from "../components/EmployeeDetails";
export default function PresenceNotifications() {
  const { snapshot, busy, error, refresh, settings } = useWorkspaceData(),
    alerts = usePresenceAlerts();
  const [selected, setSelected] = useState<string | null>(null);
  const person = snapshot?.rows.find((p) => p.id === selected);
  if (person)
    return (
      <EmployeeDetails
        person={person}
        demo={false}
        lastSyncedAt={snapshot?.lastSyncedAt}
        onBack={() => setSelected(null)}
      />
    );
  return (
    <section className="restored-overview">
      <header className="wfh-heading">
        <div>
          <h1>Notifications</h1>
          <p>Current presence alerts</p>
        </div>
        <button disabled={busy} onClick={refresh}>
          Refresh
        </button>
      </header>
      <p>
        Long Away / Offline: {settings.inactiveMinutes} min · Daily Away count:{" "}
        {settings.awayCount} · <Link to="/settings">Edit settings</Link>
      </p>
      {error && (
        <p className="wfh-error" role="alert">
          {error}
        </p>
      )}
      {busy && !snapshot && <p role="status">Checking team presence…</p>}
      {!busy && !error && snapshot && !alerts.length && (
        <section className="restore-panel">
          <h2>No thresholds reached</h2>
          <p>Alerts will appear as observations accumulate.</p>
        </section>
      )}
      {alerts.map((alert) => (
        <button
          key={alert.key}
          className="restore-panel presence-alert"
          onClick={() => setSelected(alert.person.id)}
        >
          <EmployeeAvatar id={alert.person.id} name={alert.person.name} />
          <span>
            <strong>{alert.person.name || "Unnamed employee"}</strong>
            <p>{alert.message}</p>
            <small>View employee details →</small>
          </span>
        </button>
      ))}
      {snapshot && (
        <section className="restore-panel">
          <h2>Observed Away counts · {snapshot.today}</h2>
          {snapshot.rows.map((p) => (
            <button
              key={p.id}
              className="restore-person"
              onClick={() => setSelected(p.id)}
            >
              <EmployeeAvatar id={p.id} name={p.name} />
              <span>{p.name || "Unnamed employee"}</span>
              <b className="away-count">{p.presenceSpans?.awayCount ?? 0}</b>
            </button>
          ))}
        </section>
      )}
      <p className="restore-footnote">
        In-app alerts update from sampled presence while this workspace is open.
        They clear when conditions no longer meet the threshold. Counts cover
        observed transitions in this session, not unrecorded activity earlier
        today.
      </p>
    </section>
  );
}
