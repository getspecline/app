import { EditableText, PageHead } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { call } from "../api";
import { FeedbackList } from "../feedback";
import { useMembership } from "./Layout";
import { Team } from "./SettingsTeam";

/** Settings on one page: the workspace's name and address, the team and their agents, and for admins the feedback people sent. */
export function Settings() {
  const { workspace, role } = useMembership()!;
  const queryClient = useQueryClient();
  return (
    <>
      <PageHead title="Settings" />
      <div className="wrap">
        <h2 className="group-title">Workspace</h2>
        <dl className="facts">
          <div>
            <dt>Name</dt>
            <dd>
              {role === "admin" ? (
                <EditableText
                  value={workspace.name}
                  label="the workspace"
                  maxLength={60}
                  onSave={async (name) => {
                    await call((api) => api.workspaces.renameWorkspace({ payload: { name } }));
                    await queryClient.invalidateQueries({ queryKey: ["me"] });
                  }}
                />
              ) : (
                <b>{workspace.name}</b>
              )}
            </dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd><span className="facts-dim">{window.location.host}/</span><b>{workspace.slug}</b></dd>
          </div>
        </dl>
        <Team />
        {role === "admin" ? <FeedbackList /> : null}
        <div className="list-end" />
      </div>
    </>
  );
}
