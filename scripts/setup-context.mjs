import { createHash } from "node:crypto";
import { mkdir, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

const dir = process.env.SPECLINE_E5_DIR || join(homedir(), ".cache/specline/e5");
const base = "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/";
await mkdir(dir, { recursive: true });
for (const [file, hash] of Object.entries({
  "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
  "tokenizer_config.json": "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
  "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
})) {
  const response = await fetch(base + file);
  if (!response.ok) throw new Error(file + " HTTP " + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(data).digest("hex") !== hash) throw new Error("Checksum mismatch for " + file);
  const path = join(dir, file.split("/").pop());
  await writeFile(path + ".tmp", data);
  await rename(path + ".tmp", path);
}
console.log("Installed multilingual-e5-small in", dir);
