import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

const response = await fetch("https://files.grouplens.org/datasets/movielens/ml-32m.zip");
if (!response.ok) throw new Error(`GroupLens returned HTTP ${response.status}`);
await pipeline(response.body, createWriteStream(process.argv[2] ?? "ml-32m.zip", { flags: "wx" }));
