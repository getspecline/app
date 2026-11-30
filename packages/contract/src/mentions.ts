/**
 * A mention in a comment body is `<@member-id>`. It is stored by id, so someone who is renamed shows
 * under their new name. Core, the web app and the MCP server all read bodies through these functions.
 */
const TOKEN = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi;

export const mentionToken = (memberId: string) => `<@${memberId}>`;

/** A body cut at its mentions: text, or the id of the member mentioned. */
export type BodyPiece = { readonly text: string } | { readonly mention: string };

/** A token inside `inline code` is text someone is showing, not a mention. */
const CODE = /(`[^`\n]+`)/;

export const splitMentions = (body: string): BodyPiece[] => {
  const pieces: BodyPiece[] = [];
  const text = (more: string) => {
    const last = pieces.at(-1);
    if (!more) return;
    if (last && "text" in last) pieces[pieces.length - 1] = { text: last.text + more };
    else pieces.push({ text: more });
  };
  body.split(CODE).forEach((part, i) => {
    if (i % 2) return text(part);
    let at = 0;
    for (const match of part.matchAll(TOKEN)) {
      text(part.slice(at, match.index));
      pieces.push({ mention: match[1]!.toLowerCase() });
      at = match.index + match[0].length;
    }
    text(part.slice(at));
  });
  return pieces;
};

/** The member ids a body mentions, each once, in order of first appearance. */
export const mentionedIds = (body: string): string[] => [
  ...new Set(splitMentions(body).flatMap((piece) => ("mention" in piece ? [piece.mention] : []))),
];

/** The body as plain text, each mention as "@Name"; someone not in `people` as "@someone". */
export const mentionsAsText = (body: string, people: ReadonlyArray<{ readonly id: string; readonly name: string }>) =>
  splitMentions(body)
    .map((piece) => ("text" in piece ? piece.text : `@${people.find((p) => p.id === piece.mention)?.name ?? "someone"}`))
    .join("");
