import { describe, expect, it } from "vitest";
import { daysUntil, dueText } from "./primitives";

const now = new Date(2026, 11, 1, 22, 30);

describe("due dates", () => {
  it("counts whole days from today, whatever the time of day", () => {
    expect(daysUntil("2026-12-01", now)).toBe(0);
    expect(daysUntil("2026-12-02", now)).toBe(1);
    expect(daysUntil("2026-11-28", now)).toBe(-3);
  });

  it("says when it is due in words", () => {
    expect(dueText("2026-12-01", now)).toBe("Due today");
    expect(dueText("2026-12-02", now)).toBe("Due tomorrow");
    expect(dueText("2026-12-05", now)).toBe("Due in 4 days");
    expect(dueText("2026-12-24", now)).toBe("Due 24 Dec");
    expect(dueText("2027-01-10", now)).toBe("Due 10 Jan 2027");
    expect(dueText("2026-11-30", now)).toBe("1 day overdue");
    expect(dueText("2026-11-20", now)).toBe("11 days overdue");
  });
});
