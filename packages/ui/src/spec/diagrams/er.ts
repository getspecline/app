import type { Status } from "./model";

/** A data model as specline draws it: tables with their columns, and the references between them. */
export interface ErColumn { name: string; type: string; keys: string[]; comment: string }
export interface ErTable { id: string; name: string; status: Status; columns: ErColumn[] }
export interface ErRelation { id: string; from: string; to: string; label: string | null; many: boolean }
export interface ErModel { direction: "DOWN" | "RIGHT" | "LEFT" | "UP"; tables: ErTable[]; relations: ErRelation[] }

export interface MermaidEntity { id: string; label: string; attributes: { type: string; name: string; keys: string[]; comment: string }[]; cssClasses?: string }
export interface MermaidRelationship { entityA: string; entityB: string; roleA: string; relSpec: { cardA: string; cardB: string } }

const STATUSES = ["new", "changed", "separate", "unchanged"] as const;

export function toEr(input: { entities: Map<string, MermaidEntity>; relationships: MermaidRelationship[]; direction?: string }): ErModel {
  const byKey = new Map<string, string>();
  const tables: ErTable[] = [...input.entities.entries()].map(([name, e]) => {
    byKey.set(name, name);
    byKey.set(e.id, name);
    const classes = (e.cssClasses ?? "").split(/\s+/);
    return {
      id: name,
      name: e.label || name,
      status: (STATUSES.find((s) => classes.includes(s)) ?? null) as Status,
      columns: e.attributes.map((a) => ({ name: a.name, type: a.type, keys: a.keys, comment: a.comment })),
    };
  });
  const dir = (input.direction ?? "TB").toUpperCase();
  return {
    direction: dir === "LR" ? "RIGHT" : dir === "RL" ? "LEFT" : dir === "BT" ? "UP" : "DOWN",
    tables,
    relations: input.relationships
      .map((r, i) => ({
        id: `r${i}`,
        from: byKey.get(r.entityA) ?? r.entityA,
        to: byKey.get(r.entityB) ?? r.entityB,
        label: r.roleA ? r.roleA.replace(/^"|"$/g, "") : null,
        many: /MORE|MANY/i.test(r.relSpec.cardB),
      }))
      .filter((r) => byKey.has(r.from) && byKey.has(r.to)),
  };
}
