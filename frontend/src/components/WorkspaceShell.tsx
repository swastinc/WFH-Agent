import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronRight,
  Menu,
  ShieldCheck,
  Users,
  X,
  Bell,
  Settings,
} from "lucide-react";
import { usePresenceAlerts } from "./WorkspaceData";

const navigation = [
  { to: "/overview", label: "Overview", icon: Users },
  { to: "/overview#team-directory", label: "People directory", icon: Users },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function WorkspaceShell({
  children,
  managerName,
  managerEmail,
}: {
  children: ReactNode;
  managerName: string | null;
  managerEmail: string | null;
}) {
  const [open, setOpen] = useState(false);
  const alerts = usePresenceAlerts();
  const location = useLocation();
  const current = location.pathname + location.hash;
  useEffect(() => {
    if (location.hash)
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ behavior: "smooth" });
    else window.scrollTo({ top: 0 });
  }, [current, location.hash]);
  useEffect(() => {
    setOpen(false);
  }, [current]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className="workspace-shell">
      <button
        className="mobile-nav-toggle"
        aria-label="Open navigation"
        aria-expanded={open}
        aria-controls="workspace-navigation"
        onClick={() => setOpen(true)}
      >
        <Menu size={19} />
        <span>Workspace</span>
      </button>
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={`workspace-sidebar ${open ? "is-open" : ""}`}
        id="workspace-navigation"
      >
        <div className="sidebar-brand">
          <span className="sidebar-mark">
            <i />
            <i />
            <i />
            <i />
          </span>
          <div>
            WorkSphere<small>WFH INTELLIGENCE</small>
          </div>
          <button
            className="sidebar-close"
            aria-label="Close sidebar"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switch">
          <span className="workspace-initial">W</span>
          <div>
            <strong>Your workspace</strong>
            <small>People & collaboration</small>
          </div>
          <span className="workspace-tag">GRAPH</span>
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav aria-label="Workspace navigation">
          {navigation.map(({ to, label, icon: Icon }) => {
            const active = to.startsWith("/employees")
              ? location.pathname.startsWith("/employees/")
              : current === to;
            return (
              <Link
                key={to}
                to={to}
                className={`sidebar-link ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                <Icon size={18} />
                <span>{label}</span>
                {to === "/notifications" && alerts.length > 0 && (
                  <span className="notification-count">{alerts.length}</span>
                )}
                {active && <ChevronRight size={14} />}
              </Link>
            );
          })}
        </nav>
        <p className="nav-caption">DEMO WORKSPACE</p>
        <Link
          to="/demo"
          className={`sidebar-link ${location.pathname === "/demo" ? "is-active" : ""}`}
        >
          <Users size={18} />
          <span>Demo dashboard</span>
        </Link>
        <div className="sidebar-footer">
          <div className="workspace-note">
            <span className="note-icon">
              <ShieldCheck size={20} />
            </span>
            <strong>People first. Always.</strong>
            <p>
              Collaboration signals offer context, not a measure of
              productivity.
            </p>
            <span className="demo-status">
              <i />
              Microsoft account connected
            </span>
          </div>
          <div className="sidebar-profile">
            <span
              className="sidebar-profile-avatar profile-email-target"
              title={managerEmail || "Email unavailable"}
              aria-label={managerEmail || "Email unavailable"}
            >
              {managerName
                ?.split(" ")
                .map((s) => s[0])
                .slice(0, 2)
                .join("") || <Users size={16} />}
            </span>
            <div>
              <strong>{managerName ?? "Signed-in manager"}</strong>
              <small>{managerEmail ?? "Microsoft work account"}</small>
            </div>
            <ShieldCheck size={16} />
          </div>
        </div>
      </aside>
      <div className="workspace-content">{children}</div>
    </div>
  );
}
