import { describe, expect, it } from "vitest";
import { mentionedIds, mentionsAsText, mentionToken, splitMentions } from "./mentions.ts";

const ilse = "0b6f1c1e-7d0a-4a52-9a53-1f2f6f0f8a11";
const ana = "5e2a9d4c-3b7f-4c1d-8e6a-9c0b1d2e3f44";

describe("mentions", () => {
  it("writes a token and finds the ids in a body, each once, in order", () => {
    expect(mentionToken(ilse)).toBe(`<@${ilse}>`);
    expect(mentionedIds(`${mentionToken(ana)} and ${mentionToken(ilse)}, again ${mentionToken(ana)}`)).toEqual([ana, ilse]);
    expect(mentionedIds("no one here, not even <@someone> or a@b.example")).toEqual([]);
  });

  it("reads ids in any letter case as lower case", () => {
    expect(mentionedIds(`<@${ilse.toUpperCase()}>`)).toEqual([ilse]);
  });

  it("cuts a body at its mentions", () => {
    expect(splitMentions(`Hi ${mentionToken(ilse)}, see ${mentionToken(ana)}`)).toEqual([
      { text: "Hi " },
      { mention: ilse },
      { text: ", see " },
      { mention: ana },
    ]);
    expect(splitMentions("plain")).toEqual([{ text: "plain" }]);
    expect(splitMentions("")).toEqual([]);
  });

  it("leaves a token inside inline code alone", () => {
    const body = `Write \`${mentionToken(ilse)}\` to mention, ${mentionToken(ana)}.`;
    expect(mentionedIds(body)).toEqual([ana]);
    expect(splitMentions(body)).toEqual([{ text: `Write \`${mentionToken(ilse)}\` to mention, ` }, { mention: ana }, { text: "." }]);
  });

  it("shows mentions as names in plain text", () => {
    const people = [{ id: ilse, name: "Ilse Brandt" }];
    expect(mentionsAsText(`${mentionToken(ilse)} and ${mentionToken(ana)}?`, people)).toBe("@Ilse Brandt and @someone?");
  });
});
