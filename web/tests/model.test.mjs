import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { titles } from "../src/library.ts";
import { rank, validateModel } from "../src/ranker.ts";
import report from "../src/benchmark.json" with { type: "json" };
import reference from "./reference.json" with { type: "json" };

const bytes = readFileSync(new URL("../src/model.json", import.meta.url));
const model = validateModel(JSON.parse(bytes.toString("utf8")));
const pool = titles.filter((title) => model.ids.includes(title.id));
const history = Object.entries(reference.input).map(([id, rating]) => ({
  ...pool.find((title) => title.id === id),
  rating,
  watched: false,
  note: "",
}));

test("the browser serves the artifact measured in the benchmark", () => {
  assert.equal(bytes.length, report.modelBytes);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), report.sha256);
  assert.equal(pool.length, report.items);
  assert.equal(model.ids.length, pool.length);
  assert.equal(model.themeWeight, report.hybrid.themeWeight);
  assert.equal(model.lambda, report.hybrid.lambda);
  assert.throws(() => validateModel({ ...model, weights: model.weights.slice(1) }));
});

test("the top ten and scores agree with the Python reference", () => {
  const actual = rank(history, pool, model).slice(0, 10);
  assert.deepEqual(actual.map(({ title, score }) => ({ id: title.id, score })), reference.top);
  for (const pick of actual) {
    assert.ok(Math.abs(pick.score - pick.collaborative - pick.content) < 1e-8);
    assert.ok(!history.some((entry) => entry.id === pick.title.id));
  }
  const edited = history.map((entry) => ({ ...entry, watched: true, note: "Different note" }));
  assert.deepEqual(rank(edited, pool, model), rank(history, pool, model));
});

test("series and unseen metadata still contribute without collaborative rows", () => {
  const series = { id: "new", name: "Orbit", subjects: ["space"], genres: [], kind: "series" };
  const candidate = { ...series, id: "unknown", name: "Moon" };
  const [pick] = rank([{ ...series, rating: 5 }], [candidate], model);
  assert.equal(pick.collaborative, 0);
  assert.equal(pick.score, model.themeWeight);
  assert.deepEqual(pick.reasons, ["Space"]);
  for (const rating of [null, 1, 2, 3]) {
    assert.deepEqual(rank([{ ...series, rating, watched: true }], [candidate], model), []);
  }
});
