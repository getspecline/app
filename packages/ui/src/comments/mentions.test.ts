import { describe, expect, it } from "vitest";
import { encodeMentions, insertMention, justPicked, matchPeople, mentionAt } from "./mentions";

const ilse = { id: "0b6f1c1e-7d0a-4a52-9a53-1f2f6f0f8a11", name: "Ilse Brandt" };
const ana = { id: "5e2a9d4c-3b7f-4c1d-8e6a-9c0b1d2e3f44", name: "Ana Silva" };
const anabel = { id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", name: "Anabel Ortiz" };
const people = [ana, anabel, ilse];

describe("mentionAt", () => {
  it("finds the mention being typed at the caret", () => {
    expect(mentionAt("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionAt("Hi @il", 6)).toEqual({ start: 3, query: "il" });
    expect(mentionAt("Hi @ilse br and more", 11)).toEqual({ start: 3, query: "ilse br" });
    expect(mentionAt("line one\n@an", 12)).toEqual({ start: 9, query: "an" });
  });

  it("is not fooled by an email, a line break or text far behind", () => {
    expect(mentionAt("mail a@b.example", 16)).toBeNull();
    expect(mentionAt("@ana\nnext line", 14)).toBeNull();
    expect(mentionAt(`@${"x".repeat(41)}`, 42)).toBeNull();
    expect(mentionAt("no at sign", 5)).toBeNull();
  });
});

describe("matchPeople", () => {
  it("offers everyone for an empty query, and narrows by the start of any word of the name", () => {
    expect(matchPeople(people, "")).toEqual([ana, anabel, ilse]);
    expect(matchPeople(people, "an")).toEqual([ana, anabel]);
    expect(matchPeople(people, "BRA")).toEqual([ilse]);
    expect(matchPeople(people, "ana s")).toEqual([ana]);
    expect(matchPeople(people, "zz")).toEqual([]);
  });

  it("offers at most the limit", () => {
    expect(matchPeople(people, "", 2)).toEqual([ana, anabel]);
  });
});

describe("insertMention", () => {
  it("replaces what was typed with the name and puts the caret after it", () => {
    expect(insertMention("Hi @il, ok?", { start: 3, query: "il" }, 6, ilse)).toEqual({ text: "Hi @Ilse Brandt , ok?", caret: 16 });
  });
});

describe("insertMention inside a word", () => {
  it("takes the rest of the word, and adds no second space", () => {
    expect(insertMention("Hi @ilse ok", { start: 3, query: "il" }, 6, ilse)).toEqual({ text: "Hi @Ilse Brandt ok", caret: 16 });
  });
});

describe("justPicked", () => {
  it("is true only at the mention just picked, while its name is still whole", () => {
    const last = { start: 3, name: "Ana" };
    expect(justPicked({ start: 3, query: "Ana " }, last)).toBe(true);
    expect(justPicked({ start: 3, query: "An" }, last)).toBe(false);
    // A later "@Ana S", reaching for Ana Silva, is a new mention.
    expect(justPicked({ start: 20, query: "Ana S" }, last)).toBe(false);
    expect(justPicked({ start: 3, query: "Ana " }, null)).toBe(false);
  });
});

describe("encodeMentions", () => {
  it("swaps picked names for tokens, longest name first, and leaves other text alone", () => {
    expect(encodeMentions("@Ana Silva and @Anabel Ortiz, not @Ana Silvan", [ana, anabel])).toBe(
      `<@${ana.id}> and <@${anabel.id}>, not @Ana Silvan`,
    );
    expect(encodeMentions("@Ilse Brandt?", [])).toBe("@Ilse Brandt?");
  });

  it("copes with names that hold characters special to patterns", () => {
    const odd = { id: ilse.id, name: "J. (Jo) O'Neil" };
    expect(encodeMentions("@J. (Jo) O'Neil: hi", [odd])).toBe(`<@${ilse.id}>: hi`);
  });
});
