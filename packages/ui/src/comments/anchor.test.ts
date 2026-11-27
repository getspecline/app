import { describe, expect, it } from "vitest";
import { collapse, locate, positionOf, quoteAt, stack, stackAround } from "./anchor";

describe("collapse", () => {
  it("joins text nodes, makes block boundaries one space and collapses whitespace like the server", () => {
    const c = collapse(["  Roles ", null, "A ", "role", "\n\n holds", null, null, " permissions. "]);
    expect(c.text).toBe("Roles A role holds permissions.");
    expect(c.origins).toHaveLength(c.text.length);
  });

  it("joins inline elements without a space, as rendered", () => {
    expect(collapse(["Only ", "owners", " can ", "delete", "."]).text).toBe("Only owners can delete.");
  });

  it("remembers where each character came from", () => {
    const c = collapse(["ab", null, " c"]);
    expect(c.text).toBe("ab c");
    expect(c.origins).toEqual([{ piece: 0, offset: 0 }, { piece: 0, offset: 1 }, { piece: -1, offset: 0 }, { piece: 2, offset: 1 }]);
  });

  it("treats non-breaking spaces as whitespace, as the server's \\s does", () => {
    expect(collapse(["a  b"]).text).toBe("a b");
  });
});

describe("positionOf", () => {
  const c = collapse(["Hello ", "big", " world"]);
  it("maps a point in a piece to the collapsed text", () => {
    expect(positionOf(c, 1, 0)).toBe(6);
    expect(positionOf(c, 1, 3)).toBe(9);
    expect(positionOf(c, 2, 6)).toBe(c.text.length);
  });
  it("maps a point inside collapsed whitespace to the next character", () => {
    const d = collapse(["a   b"]);
    expect(positionOf(d, 0, 2)).toBe(2);
  });
});

describe("quoteAt", () => {
  const text = "The owner of a workspace can invite members and give each one a role that sets what they may do.";
  it("takes the selection and up to 32 characters either side", () => {
    const start = text.indexOf("invite members");
    const q = quoteAt(text, start, start + "invite members".length)!;
    expect(q.quote.text).toBe("invite members");
    expect(q.quote.prefix).toBe("The owner of a workspace can ");
    expect(q.quote.suffix).toBe(" and give each one a role that s");
    expect(q.quote.suffix).toHaveLength(32);
  });
  it("trims spaces at the ends of the selection and returns null for only spaces", () => {
    const start = text.indexOf(" invite");
    expect(quoteAt(text, start, start + 8)!.quote.text).toBe("invite");
    expect(quoteAt(text, 3, 4)).toBeNull();
  });
  it("accepts a selection made backwards", () => {
    expect(quoteAt(text, 9, 4)!.quote.text).toBe("owner");
  });
});

describe("locate", () => {
  const text = "A role is a set of permissions. Admins edit a role. Members see a role but cannot edit it.";
  it("finds a quote that occurs once", () => {
    expect(locate(text, { text: "Admins edit", prefix: "", suffix: "" })).toEqual({ start: 32, end: 43 });
  });
  it("picks the occurrence whose surroundings match", () => {
    const want = text.lastIndexOf("a role");
    expect(locate(text, { text: "a role", prefix: "Members see ", suffix: " but cannot" })).toEqual({ start: want, end: want + 6 });
    const middle = text.indexOf("a role", 20);
    expect(locate(text, { text: "a role", prefix: "Admins edit ", suffix: ". Members" })).toEqual({ start: middle, end: middle + 6 });
  });
  it("still finds the right one when the context changed a little", () => {
    const want = text.lastIndexOf("a role");
    expect(locate(text, { text: "a role", prefix: "Guests see ", suffix: " but cannot change it" })?.start).toBe(want);
  });
  it("compares with whitespace collapsed and returns null when the words are gone", () => {
    expect(locate(text, { text: "Admins\n  edit", prefix: "", suffix: "" })?.start).toBe(32);
    expect(locate(text, { text: "Owners delete", prefix: "", suffix: "" })).toBeNull();
    expect(locate(text, { text: "  ", prefix: "", suffix: "" })).toBeNull();
  });
});

describe("stack", () => {
  it("keeps cards at their anchors and pushes overlapping ones down", () => {
    expect(stack([{ top: 100, height: 50 }, { top: 0, height: 40 }, { top: 120, height: 30 }], 10)).toEqual([100, 0, 160]);
  });
  it("pulls cards above the focused one up so it sits at its anchor", () => {
    const items = [{ top: 100, height: 80 }, { top: 120, height: 40 }];
    expect(stack(items, 10)).toEqual([100, 190]);
    expect(stackAround(items, 10, 1)).toEqual([30, 120]);
  });
  it("falls back to the plain stack rather than going above the top", () => {
    const items = [{ top: 10, height: 80 }, { top: 20, height: 40 }];
    expect(stackAround(items, 10, 1)).toEqual(stack(items, 10));
  });
});
