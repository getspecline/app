import { mentionToken } from "@specline/contract";

export interface MentionPerson {
  readonly id: string;
  readonly name: string;
}

/** The mention being typed: where its "@" is, and what follows it up to the caret. */
export interface MentionQuery {
  readonly start: number;
  readonly query: string;
}

const MAX_QUERY = 40;

/** The mention being typed at the caret: an "@" at the start or after white space, then a few characters on the same line. */
export const mentionAt = (text: string, caret: number): MentionQuery | null => {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf("@");
  if (start < 0) return null;
  if (start > 0 && !/\s/.test(before[start - 1]!)) return null;
  const query = before.slice(start + 1);
  if (query.length > MAX_QUERY || query.includes("\n")) return null;
  return { start, query };
};

/** People whose name, or any word of it, starts with the query. In the order given. */
export const matchPeople = <P extends MentionPerson>(people: ReadonlyArray<P>, query: string, limit = 6): P[] => {
  const q = query.toLowerCase();
  return people
    .filter((p) => {
      const name = p.name.toLowerCase();
      return name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
    })
    .slice(0, limit);
};

/** Puts "@Name " where the mention was being typed. Answers the new text and where the caret goes. */
export const insertMention = (text: string, at: MentionQuery, caret: number, person: MentionPerson) => {
  // Picked with the caret inside a word, the rest of that word goes too.
  const rest = text.slice(caret).replace(/^[\p{L}\p{N}]+/u, "");
  const inserted = `@${person.name}${/^\s/.test(rest) ? "" : " "}`;
  return { text: text.slice(0, at.start) + inserted + rest, caret: at.start + person.name.length + 2 };
};

/** True right after a pick: the caret still sits behind that "@Name ", where a longer name could match again. */
export const justPicked = (at: MentionQuery, last: { readonly start: number; readonly name: string } | null) =>
  last !== null && at.start === last.start && at.query.startsWith(`${last.name} `);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text as it is sent: each picked person's "@Name" becomes their token. A longer name wins over one it starts with. */
export const encodeMentions = (text: string, picked: ReadonlyArray<MentionPerson>) =>
  [...picked]
    .sort((a, b) => b.name.length - a.name.length)
    .reduce((body, person) => body.replace(new RegExp(`@${escape(person.name)}(?![\\p{L}\\p{N}])`, "gu"), mentionToken(person.id)), text);
