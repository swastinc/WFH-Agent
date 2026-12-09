import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ShieldCheck, RefreshCw } from "lucide-react";
import WorkspaceShell from "./components/WorkspaceShell";
import MyTeamWfh from "./pages/MyTeamWfh";
import Overview from "./pages/Overview";
import { WorkspaceData } from "./components/WorkspaceData";
import PresenceNotifications from "./pages/PresenceNotifications";
import PresenceSettings from "./pages/PresenceSettings";

export type AuthSession = {
  configured: boolean;
  missing: string[];
  authenticated: boolean;
  aiConfigured: boolean;
  autoRefreshSeconds: number;
  manager: { name: string | null; email: string | null } | null;
};
export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setError("");
    fetch("/api/session", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "The authentication service is unavailable. Please try again.",
          );
        const auth = await response.json();
        if (
          typeof auth.authenticated !== "boolean" ||
          typeof auth.configured !== "boolean"
        )
          throw new Error(
            "The authentication service returned an invalid response.",
          );
        setSession(auth);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setSession(null);
          setError(
            e instanceof Error
              ? e.message
              : "Unable to connect to Microsoft authentication.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [attempt]);
  if (checking || !session?.authenticated)
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-brand">
            <span className="sidebar-mark">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span>
              WorkSphere<small>WFH INTELLIGENCE</small>
            </span>
          </div>
          <div className="login-symbol">
            <ShieldCheck size={29} />
          </div>
          <h1>Your team. One connected workspace.</h1>
          <p>
            Sign in with your Microsoft work account to see your team’s WFH
            declarations and Teams presence.
          </p>
          {checking ? (
            <div className="login-status" role="status">
              Checking your Microsoft session…
            </div>
          ) : (
            <>
              {error && (
                <div className="wfh-error" role="alert">
                  {error}
                </div>
              )}
              {session?.configured ? (
                <a className="login-microsoft" href="/auth/login">
                  <span className="microsoft-logo">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Sign in with Microsoft
                </a>
              ) : (
                <>
                  <button className="login-microsoft" disabled>
                    <span className="microsoft-logo">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                    Sign in with Microsoft
                  </button>
                  {session && (
                    <div className="login-configuration">
                      <strong>Microsoft sign-in needs configuration</strong>
                      <p>
                        Configure the backend environment and restart the
                        authentication service.
                      </p>
                      <ul>
                        {session.missing.map((key) => (
                          <li key={key}>
                            <code>{key}</code>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              <button
                className="login-retry"
                onClick={() => setAttempt((n) => n + 1)}
              >
                <RefreshCw size={14} />
                Check connection
              </button>
            </>
          )}
          <div className="login-footer">
            <ShieldCheck size={14} />
            <span>Only your reporting team is accessible after sign-in.</span>
          </div>
        </div>
      </div>
    );
  return (
    <WorkspaceData
      key={session.manager?.email ?? "manager"}
      account={session.manager?.email ?? "manager"}
      onSignedOut={() => setSession({ ...session, authenticated: false })}
    >
      <WorkspaceShell
        managerName={session.manager?.name ?? null}
        managerEmail={session.manager?.email ?? null}
      >
        <div className="compact-app live-workspace">
          <Routes>
            <Route path="/notifications" element={<PresenceNotifications />} />
            <Route path="/settings" element={<PresenceSettings />} />
            <Route
              path="/overview"
              element={
                <Overview
                  onSignedOut={() =>
                    setSession({ ...session, authenticated: false })
                  }
                />
              }
            />
            <Route
              path="/demo"
              element={
                <Overview
                  demo
                  onSignedOut={() =>
                    setSession({ ...session, authenticated: false })
                  }
                />
              }
            />
            <Route
              path="/my-team-wfh"
              element={
                <MyTeamWfh
                  onSignedOut={() =>
                    setSession({ ...session, authenticated: false })
                  }
                />
              }
            />
            <Route path="*" element={<Navigate to="/overview" replace />} />
          </Routes>
        </div>
      </WorkspaceShell>
    </WorkspaceData>
  );
}
