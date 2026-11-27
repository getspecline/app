import { PageHead } from "@specline/ui";
import { Link, Outlet } from "@tanstack/react-router";

/** Settings: the team and this person's agents, each at its own address. */
export function Settings() {
  return (
    <>
      <PageHead title="Settings" />
      <div className="wrap">
        <nav className="big-tabs" aria-label="Settings">
          <Link to="/settings/team" activeProps={{ "aria-current": "page" }}>Team</Link>
          <Link to="/settings/agents" activeProps={{ "aria-current": "page" }}>Agents</Link>
        </nav>
        <Outlet />
        <div className="list-end" />
      </div>
    </>
  );
}
