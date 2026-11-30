import { PageHead } from "@specline/ui";
import { Link, Outlet } from "@tanstack/react-router";
import { useWorkspaceSlug } from "../workspace";

/** Settings: the team and this person's agents, each at its own address. */
export function Settings() {
  const workspace = useWorkspaceSlug();
  return (
    <>
      <PageHead title="Settings" />
      <div className="wrap">
        <nav className="big-tabs" aria-label="Settings">
          <Link to="/$workspace/settings/team" params={{ workspace }} activeProps={{ "aria-current": "page" }}>Team</Link>
          <Link to="/$workspace/settings/agents" params={{ workspace }} activeProps={{ "aria-current": "page" }}>Agents</Link>
        </nav>
        <Outlet />
        <div className="list-end" />
      </div>
    </>
  );
}
