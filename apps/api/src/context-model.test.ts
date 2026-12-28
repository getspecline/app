import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { semanticScores } from "./context-model.ts";

const model = process.env.SPECLINE_E5_DIR ?? join(homedir(), ".cache/specline/e5");
const passages = [
  { heading: "Membership", topics: "Team roles", content: "Only administrators can invite colleagues." },
  { heading: "Transfers", topics: "Settlement", content: "Wire payments settle in one business day." },
];

it("falls back when the model is disabled", async () => {
  vi.stubEnv("SPECLINE_E5_DIR", "");
  try { expect(await semanticScores("invite", passages)).toBeNull(); }
  finally { vi.unstubAllEnvs(); }
});

it.skipIf(!model || !existsSync(join(model, "model_quantized.onnx")))("scores local E5 queries independently across cached and edited passages", async () => {
  const [a, b] = await Promise.all([
    semanticScores("Who can invite a team member?", passages),
    semanticScores("How long does a wire transfer take?", passages),
  ]);
  expect(a![0]).toBeGreaterThan(a![1]!);
  expect(b![1]).toBeGreaterThan(b![0]!);
  const c = await semanticScores("Who can invite a team member?", [passages[1]!, passages[0]!]);
  expect(c).toEqual([a![1], a![0]]);
  const edited = await semanticScores("Who can invite a team member?", [
    { ...passages[0]!, content: "Account ".repeat(800) + "Only admins can invite colleagues." },
  ]);
  expect(edited![0]).toBeGreaterThan(0);
  expect(edited![0]).not.toBe(a![0]);
}, 30000);
