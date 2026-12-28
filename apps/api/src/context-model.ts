import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

type Passage = { heading: string; content: string; topics: string };
let worker: Worker | undefined;
let queue = Promise.resolve();
let pending = 0;
let retryAt = 0;

// Serialize inference to bound CPU and avoid duplicating a cold index under concurrent load.
export function semanticScores(query: string, passages: Passage[]): Promise<number[] | null> {
  const dir = process.env.SPECLINE_E5_DIR ?? join(homedir(), ".cache/specline/e5");
  if (!dir || pending >= 8 || Date.now() < retryAt || !existsSync(join(dir, "model_quantized.onnx"))) {
    return Promise.resolve(null);
  }
  pending++;
  const result = queue.then(() => new Promise<number[] | null>((resolve) => {
    if (Date.now() < retryAt) return resolve(null);
    const current = worker ??= new Worker(new URL("./context-worker.mjs", import.meta.url), { workerData: dir });
    current.ref();
    const finish = (scores: number[] | null) => {
      clearTimeout(timer);
      current.off("message", finish);
      current.off("error", fail);
      current.off("exit", fail);
      current.unref();
      if (!scores) {
        worker = undefined;
        retryAt = Date.now() + 60_000;
        void current.terminate();
        console.warn("Knowledge model unavailable. Using full-text search.");
      }
      resolve(scores);
    };
    const fail = () => finish(null);
    const timer = setTimeout(fail, 90_000);
    current.once("message", finish).once("error", fail).once("exit", fail);
    current.postMessage({ query, passages });
  })).catch(() => null).finally(() => { pending--; });
  queue = result.then(() => {});
  return result;
}
