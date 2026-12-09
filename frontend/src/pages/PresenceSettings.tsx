import { useState } from "react";
import { useWorkspaceData } from "../components/WorkspaceData";
export default function PresenceSettings() {
  const { settings, saveSettings, storageError } = useWorkspaceData();
  const [minutes, setMinutes] = useState(String(settings.inactiveMinutes)),
    [count, setCount] = useState(String(settings.awayCount)),
    [saved, setSaved] = useState(false),
    [error, setError] = useState("");
  return (
    <section className="restored-overview">
      <h1>Settings</h1>
      <p>Presence notification thresholds</p>
      <form
        className="restore-panel settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          const inactiveMinutes = Number(minutes),
            awayCount = Number(count);
          if (
            !Number.isInteger(inactiveMinutes) ||
            inactiveMinutes < 1 ||
            inactiveMinutes > 480 ||
            !Number.isInteger(awayCount) ||
            awayCount < 1 ||
            awayCount > 100
          ) {
            setError("Enter 1–480 minutes and 1–100 Away transitions.");
            return;
          }
          saveSettings({ inactiveMinutes, awayCount });
          setError("");
          setSaved(true);
        }}
      >
        <label>
          Long Away / Offline threshold (minutes)
          <input
            type="number"
            min="1"
            max="480"
            required
            value={minutes}
            onChange={(e) => {
              setMinutes(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <small>
          Notify when the same Away or Offline state is observed for at least
          this long.
        </small>
        <label>
          Daily Away count threshold
          <input
            type="number"
            min="1"
            max="100"
            required
            value={count}
            onChange={(e) => {
              setCount(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <small>
          Notify at this many observed transitions into Away / Be right back in
          the team’s calendar day.
        </small>
        <button type="submit" className="settings-save">
          Save settings
        </button>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">{storageError || "Settings saved."}</p>}
      </form>
      <p className="restore-footnote">
        Thresholds are saved for your account in this browser. Records stay in
        server memory during your sign-in session. Checks run every minute while
        this workspace is open. Changes between checks may be missed; a gap over
        five minutes resets long-duration tracking. A first observation already
        showing Away is not counted as a transition.
      </p>
    </section>
  );
}
