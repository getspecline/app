import type { DocumentSummary } from "@specline/contract";
import { ago, Avatar, CommentCount, LiveActivity, StatusPill, Tag } from "@specline/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { call } from "./api";
import { useWorkspaceSlug } from "./workspace";

export const useDocuments = () =>
  useQuery({ queryKey: ["documents"], queryFn: () => call((api) => api.documents.list()), refetchInterval: 15_000 });

/** The agents this person connected. `poll` checks more often, for the onboarding that waits for one. */
export const useAgents = (poll = false) =>
  useQuery({ queryKey: ["agents"], queryFn: () => call((api) => api.documents.agents()), refetchInterval: poll ? 2_000 : 30_000 });

export const useTeam = (enabled = true) => useQuery({ queryKey: ["team"], queryFn: () => call((api) => api.settings.listTeam()), enabled });

/** The last change, or what an agent is doing right now. */
export function Changed({ doc }: { doc: DocumentSummary }) {
  if (doc.activity) return <LiveActivity>Agent: {doc.activity}</LiveActivity>;
  return <>{ago(doc.changedAt)}{doc.changedViaAgent ? ", via agent" : ""}</>;
}

export function Owner({ person, size = 24 }: { person: DocumentSummary["owner"]; size?: number }) {
  return (
    <span className="owner">
      <Avatar seed={person.id} size={size} />
      <span>{person.name}</span>
    </span>
  );
}

export function DocLink({ doc }: { doc: DocumentSummary }) {
  const workspace = useWorkspaceSlug();
  return <Link className="doc-title" to="/$workspace/specs/$slug" params={{ workspace, slug: doc.slug }}>{doc.title}</Link>;
}

/**
 * One document as a row: title (the whole row opens it), where it sits or what it is about, status,
 * owner, last change and open comments. `lead` goes before the title, such as the tree's toggle.
 */
export function DocRow({ doc, detail = "path", lead, depth = 0, children }: { doc: DocumentSummary; detail?: "path" | "summary"; lead?: ReactNode; depth?: number; children?: ReactNode }) {
  const sub = detail === "summary" ? doc.summary : doc.path.length ? doc.path.join(" / ") : null;
  return (
    <li>
      <div className="doc-row" style={depth ? ({ "--depth": depth } as React.CSSProperties) : undefined}>
        <div className="doc-main">
          {lead}
          <div className="doc-text">
            <span className="doc-name">
              <DocLink doc={doc} />
              {doc.type === "research" ? <Tag tone="lilac">Research</Tag> : null}
            </span>
            {sub ? <small>{sub}</small> : null}
          </div>
        </div>
        <span className="doc-status"><StatusPill status={doc.status} /></span>
        <span className="doc-owner"><Owner person={doc.owner} /></span>
        <span className="doc-change"><Changed doc={doc} /></span>
        <span className="doc-comments"><CommentCount count={doc.openThreads} /></span>
      </div>
      {children}
    </li>
  );
}

export function DocRows({ docs, detail }: { docs: ReadonlyArray<DocumentSummary>; detail?: "path" | "summary" }) {
  return <ul className="doc-rows">{docs.map((d) => <DocRow key={d.id} doc={d} detail={detail} />)}</ul>;
}
