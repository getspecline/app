import { describe, expect, it } from "vitest";
import { toEr } from "./er";

describe("toEr", () => {
  const model = toEr({
    entities: new Map([
      ["businesses", { id: "entity-businesses-0", label: "businesses", attributes: [{ type: "id", name: "id", keys: ["PK"], comment: "" }], cssClasses: "default unchanged" }],
      ["customer_access_role", { id: "entity-customer_access_role-1", label: "customer_access_role", attributes: [], cssClasses: "default changed" }],
    ]),
    relationships: [{ entityA: "entity-businesses-0", entityB: "entity-customer_access_role-1", roleA: "business_id", relSpec: { cardA: "ONLY_ONE", cardB: "ZERO_OR_MORE" } }],
  });

  it("reads tables with their status and columns", () => {
    expect(model.tables.map((t) => [t.name, t.status, t.columns.length])).toEqual([
      ["businesses", "unchanged", 1],
      ["customer_access_role", "changed", 0],
    ]);
  });

  it("resolves relationships by entity id and keeps the column as the label", () => {
    expect(model.relations).toEqual([{ id: "r0", from: "businesses", to: "customer_access_role", label: "business_id", many: true }]);
  });
});
