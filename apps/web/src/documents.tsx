import { ListUpdated } from "./ListUpdated";
import type { DocumentSummary } from "@specline/contract";
import { ago, Avatar, CommentCount, DocKindBadge, DueBadge, LiveActivity, PriorityBadge, StatusPill, TagChip } from "@specline/ui";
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
  const w = doc.writing;
  if (w?.stalled) return <span className="stalled-note">Stalled · {w.idleMinutes} min</span>;
  if (w) return <LiveActivity>{w.note}</LiveActivity>;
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

/** What sits beside a title in lists: a high or urgent priority, the due date, and the tags. */
export function DocMarks({ doc }: { doc: DocumentSummary }) {
  const urgent = doc.priority === "high" || doc.priority === "urgent";
  if (!urgent && !doc.dueDate && !doc.tags.length) return null;
  return (
    <span className="doc-marks">
      {urgent ? <PriorityBadge priority={doc.priority!} /> : null}
      {doc.dueDate ? <DueBadge day={doc.dueDate} /> : null}
      {doc.tags.slice(0, 3).map((t) => <TagChip key={t}>{t}</TagChip>)}
      {doc.tags.length > 3 ? <small>+{doc.tags.length - 3}</small> : null}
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
export function DocRow({ doc, detail = "path", lead, childCount, children }: { doc: DocumentSummary; detail?: "path" | "summary" | "tree"; lead?: ReactNode; childCount?: number; children?: ReactNode }) {
  const sub = detail === "tree" ? null : detail === "summary" ? doc.summary : doc.path.length ? doc.path.join(" / ") : null;
  return (
    <li>
      <div className="doc-row">
        <div className="doc-main">
          {lead}
          <div className="doc-text">
            <span className="doc-name">
              <DocKindBadge kind={doc.type} />
              {/* The marks flow after the title's last word, so they never sit alone under it. */}
              <span className="doc-name-text">
                <DocLink doc={doc} />
                {childCount ? <span className="k-count">{childCount}</span> : null}
                <DocMarks doc={doc} />
              </span>
            </span>
            {sub ? <small>{sub}</small> : null}
          </div>
        </div>
        <span className="doc-status"><StatusPill status={doc.status} stalled={doc.writing?.stalled} /></span>
        <span className="doc-owner" title={doc.owner.name}><Owner person={doc.owner} /></span>
        <span className="doc-change">
          {detail === "tree" && !doc.writing && !doc.activity ? <ListUpdated at={doc.changedAt} /> : <Changed doc={doc} />}
        </span>
        <span className="doc-comments"><CommentCount count={doc.openThreads} /></span>
      </div>
      {children}
    </li>
  );
}

export function DocRows({ docs, detail }: { docs: ReadonlyArray<DocumentSummary>; detail?: "path" | "summary" }) {
  return <ul className="doc-rows">{docs.map((d) => <DocRow key={d.id} doc={d} detail={detail} />)}</ul>;
}
