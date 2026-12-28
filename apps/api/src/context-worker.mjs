// One CPU session per API process. The worker owns the tokenizer and derived vectors only.
import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import { InferenceSession, Tensor } from "onnxruntime-node";

const json = file => JSON.parse(readFileSync(join(workerData, file), "utf8"));
const tokenizer = new Tokenizer(json("tokenizer.json"), json("tokenizer_config.json"));
const session = await InferenceSession.create(join(workerData, "model_quantized.onnx"), {
  intraOpNumThreads: 1, interOpNumThreads: 1, executionProviders: ["cpu"],
});

async function embed(ids) {
  const shape = [1, ids.length];
  const tensor = values => new Tensor("int64", BigInt64Array.from(values, BigInt), shape);
  const { last_hidden_state: state } = await session.run({
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
    token_type_ids: tensor(ids.map(() => 0)),
  });
  const pooled = new Float32Array(state.dims[2]);
  for (let i = 0; i < state.data.length; i++) pooled[i % pooled.length] += state.data[i];
  const norm = Math.hypot(...pooled);
  return pooled.map(x => x / norm);
}

const encode = text => tokenizer.encode(text, { add_special_tokens: false }).ids;
const framed = ids => [0, ...ids, 2]; // XLM-R <s> and </s>
async function vectors({ heading, content, topics }) {
  const full = tokenizer.encode("passage: " + heading + " / " + content + " / Related topics: " + topics).ids;
  if (full.length <= 512) return [await embed(full)];
  // Keep the path on every window and cover the tail of long rules and diagrams.
  const prefix = encode("passage: " + heading).slice(0, 130);
  const suffix = encode(" / Related topics: " + topics).slice(0, 80);
  const body = encode(" / " + content);
  const width = 510 - prefix.length - suffix.length;
  const result = [];
  for (let i = 0; i < body.length; i += width - 32) {
    result.push(await embed(framed([...prefix, ...body.slice(i, i + width), ...suffix])));
    if (i + width >= body.length) break;
  }
  return result;
}

const cache = new Map();
let windows = 0;
async function search({ query, passages }) {
  const q = await embed(framed(encode("query: " + query).slice(0, 510)));
  const scores = [];
  for (const passage of passages) {
    const key = createHash("sha256").update(JSON.stringify(passage)).digest("hex");
    let vs = cache.get(key);
    if (!vs) {
      vs = await vectors(passage);
      windows += vs.length;
    }
    cache.delete(key);
    cache.set(key, vs);
    while (windows > 20000) {
      const oldest = cache.keys().next().value;
      windows -= cache.get(oldest).length;
      cache.delete(oldest);
    }
    scores.push(Math.max(...vs.map(v => v.reduce((sum, x, i) => sum + x * q[i], 0))));
  }
  return scores;
}
parentPort.on("message", async request => {
  try { parentPort.postMessage(await search(request)); }
  catch { parentPort.postMessage(null); }
});
