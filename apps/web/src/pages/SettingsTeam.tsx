import type { ConnectedAgent, Role, TeamMember } from "@specline/contract";
import { Avatar, Button, ConfirmDialog, Dialog, Field, formatDate, Loading, Problem, Select, type SelectOption, Tag, usedAgo } from "@specline/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ClientLogo } from "../AgentLogo";
import { call } from "../api";
import { useTeam } from "../documents";
import { useMembership } from "./Layout";

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", member: "Member" };
const ROLES: ReadonlyArray<SelectOption<Role>> = [
  { value: "member", label: "Member", hint: "Reads, comments, reviews and connects agents." },
  { value: "admin", label: "Admin", hint: "Also invites and removes people and changes roles." },
];

/** The role picker of the invite form, sent with it as `role`. */
function RolePicker() {
  const [role, setRole] = useState<Role>("member");
  return <Select name="role" label="Role" value={role} options={ROLES} onChange={setRole} />;
}

type Pending =
  | { kind: "remove"; member: TeamMember }
  | { kind: "disconnect"; member: TeamMember; agent: ConnectedAgent };

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} title="Invite someone">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          setError(null);
          try {
            await call((api) =>
              api.settings.inviteMember({ payload: { email: String(form.get("email")).trim(), name: String(form.get("name")).trim(), role: form.get("role") as Role } }),
            );
            await queryClient.invalidateQueries({ queryKey: ["team"] });
            close();
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="dialog-text">They can then create an account with this email on the sign-in page.</p>
        <Field label="Email"><input className="input" name="email" type="email" required autoComplete="off" autoFocus /></Field>
        <Field label="Name"><input className="input" name="name" required maxLength={200} autoComplete="off" /></Field>
        <Field label="Role">
          <RolePicker />
        </Field>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions dialog-actions">
          <Button variant="fill" type="submit" disabled={busy}>{busy ? "Inviting…" : "Send invite"}</Button>
          <Button onClick={close}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Everyone in the workspace with their agents. Admins invite, change roles, remove people and disconnect agents. */
export function Team() {
  const me = useMembership()!;
  const team = useTeam();
  const queryClient = useQueryClient();
  const isAdmin = me.role === "admin";
  const [inviting, setInviting] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ memberId: string | null; message: string } | null>(null);

  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["team"] }), queryClient.invalidateQueries({ queryKey: ["agents"] })]);
  const run = async (memberId: string | null, action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
      return true;
    } catch (err) {
      setError({ memberId, message: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeRole = (member: TeamMember, role: Role) =>
    run(member.id, async () => {
      await call((api) => api.settings.changeRole({ params: { id: member.id }, payload: { role } }));
      if (member.id === me.memberId) await queryClient.invalidateQueries({ queryKey: ["me"] });
    });

  const confirm = async () => {
    if (!pending) return;
    const { member } = pending;
    const ok =
      pending.kind === "remove"
        ? await run(null, () => call((api) => api.settings.removeMember({ params: { id: member.id } })))
        : await run(null, () => call((api) => api.settings.disconnectMemberAgent({ params: { id: member.id, clientId: pending.agent.clientId } })));
    if (!ok) return;
    setPending(null);
    // Leaving the workspace: open another one, or create one.
    if (pending.kind === "remove" && member.id === me.memberId) window.location.href = "/";
  };

  return (
    <section>
      <h2 className="group-title">
        Team
        {isAdmin ? <Button small variant="fill" onClick={() => setInviting(true)}>Invite someone</Button> : null}
      </h2>

      {team.isLoading ? <Loading inline /> : null}
      {team.error ? <Problem inline error={team.error} /> : null}
      {team.data ? (
        <ul className="members">
          {team.data.map((m) => {
            const self = m.id === me.memberId;
            const canDisconnect = isAdmin || self;
            return (
              <li key={m.id} className="member">
                <div className="member-head">
                  <Avatar seed={m.id} size={44} />
                  <div className="member-who">
                    <span className="member-name">
                      <b>{m.name}</b>
                      {self ? <Tag tone="mint">You</Tag> : null}
                      {m.joinedAt ? null : <Tag tone="butter" title={`Invited ${formatDate(m.invitedAt)}`}>Invited, not joined yet</Tag>}
                    </span>
                    <small>{m.email}</small>
                  </div>
                  <div className="member-role">
                    {isAdmin ? (
                      <Select small label={`Role of ${m.name}`} value={m.role} options={ROLES} disabled={busy} onChange={(role) => void changeRole(m, role)} />
                    ) : (
                      <Tag tone={m.role === "admin" ? "sky" : undefined}>{ROLE_LABEL[m.role]}</Tag>
                    )}
                    {isAdmin ? (
                      <button type="button" className="icon-button" aria-label={`Remove ${m.name}`} title="Remove from the team" onClick={() => { setError(null); setPending({ kind: "remove", member: m }); }}>
                        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" /></svg>
                      </button>
                    ) : null}
                  </div>
                </div>
                {error && error.memberId === m.id ? <p className="error-text member-error" role="alert">{error.message}</p> : null}
                {m.agents.length ? (
                  <ul className="agent-chips" aria-label={`Agents ${m.name} connected`}>
                    {m.agents.map((a) => (
                      <li key={a.clientId} className="agent-chip" title={`${a.clientName}, connected ${formatDate(a.connectedAt)}`}>
                        <ClientLogo clientName={a.clientName} />
                        <span>{a.name}</span>
                        <small>{usedAgo(a.lastUsedAt)}</small>
                        {canDisconnect ? (
                          <button type="button" className="chip-x" aria-label={`Disconnect ${a.name} (${formatDate(a.connectedAt)}) from ${m.name}`} title="Disconnect" onClick={() => { setError(null); setPending({ kind: "disconnect", member: m, agent: a }); }}>
                            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
      <ConfirmDialog
        open={pending?.kind === "remove"}
        title={pending?.kind === "remove" ? (pending.member.id === me.memberId ? "Leave the workspace?" : `Remove ${pending.member.name}?`) : ""}
        confirmLabel={pending?.kind === "remove" && pending.member.id === me.memberId ? "Leave" : "Remove"}
        busy={busy}
        error={error && error.memberId === null ? error.message : null}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      >
        {pending?.kind === "remove" ? (
          <p>{pending.member.id === me.memberId ? "You" : "They"} can no longer open this workspace. Specs, revisions and comments keep {pending.member.id === me.memberId ? "your" : "their"} name.</p>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={pending?.kind === "disconnect"}
        title={pending?.kind === "disconnect" ? `Disconnect ${pending.agent.name}?` : ""}
        confirmLabel="Disconnect"
        busy={busy}
        error={error && error.memberId === null ? error.message : null}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      >
        {pending?.kind === "disconnect" ? (
          <p>
            {pending.member.id === me.memberId ? "Your" : `${pending.member.name}'s`} agent stops working in this workspace at once. Its past work keeps its name. {pending.member.id === me.memberId ? "You" : "They"} can connect it again any time.
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
