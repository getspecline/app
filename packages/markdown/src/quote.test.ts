import { describe, expect, it } from "vitest";
import { findQuote, plainText, quoteOccurs } from "./quote";

const section = `A company sets a **limit**. Transfers above it wait for [approval](https://example.com).

- Held until a second person approves.
- Then \`released\` in one go.

| Who | Can |
| --- | --- |
| Admin | Approve |

<details><summary>Why two people</summary>

Fraud.

</details>`;

describe("plainText", () => {
  it("drops Markdown syntax and keeps the words people see", () => {
    const text = plainText(section);
    expect(text).toContain("A company sets a limit. Transfers above it wait for approval.");
    expect(text).toContain("Then released in one go.");
    expect(text).toContain("Why two people");
    expect(text).not.toContain("**");
    expect(text).not.toContain("https://example.com");
  });
});

describe("quoteOccurs", () => {
  it("finds text selected in the rendered section, even across formatting", () => {
    expect(quoteOccurs(section, "sets a limit. Transfers")).toBe(true);
    expect(quoteOccurs(section, "wait for approval")).toBe(true);
  });

  it("finds text across list items and paragraphs, whatever the whitespace", () => {
    expect(quoteOccurs(section, "second person approves.\nThen released")).toBe(true);
    expect(quoteOccurs(section, "  Then   released  ")).toBe(true);
  });

  it("finds text quoted from the Markdown source", () => {
    expect(quoteOccurs(section, "a **limit**")).toBe(true);
  });

  it("finds text inside a table cell", () => {
    expect(quoteOccurs(section, "Approve")).toBe(true);
  });

  it("refuses text that is not there, and an empty quote", () => {
    expect(quoteOccurs(section, "three people")).toBe(false);
    expect(quoteOccurs(section, "   ")).toBe(false);
  });
});

describe("findQuote", () => {
  it("returns the quote with about 32 characters on each side", () => {
    const found = findQuote(section, "wait for approval");
    expect(found).toEqual({ text: "wait for approval", prefix: "ets a limit. Transfers above it ", suffix: ". Held until a second person app" });
  });

  it("is null when the quote does not occur", () => {
    expect(findQuote(section, "nowhere")).toBeNull();
  });
});
