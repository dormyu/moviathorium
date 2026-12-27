import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readBackup, mergeEntries } from "../src/diary.ts";
import { recommendations, tasteProfile } from "../src/taste.ts";
import { titles } from "../src/library.ts";

const film = (id, subjects, rating = null) => ({
  id,
  name: id,
  kind: "movie",
  year: null,
  credit: "",
  genres: [],
  subjects,
  rating,
  watched: false,
  note: "",
});
const martian = film("The Martian", ["space", "survival"], 5);
const contact = film("Contact", ["space"], 3);
const gravity = film("Gravity", ["space", "survival"]);

test("ships ten distinct quiz films and portable metadata for every catalog title", () => {
  const catalog = JSON.parse(readFileSync(new URL("../src/catalog.json", import.meta.url), "utf8"));
  const ids = new Set(titles.map((title) => title.id));
  assert.equal(ids.size, titles.length);
  const links = JSON.parse(readFileSync(new URL("../../ml/imdb.json", import.meta.url), "utf8"));
  assert.equal(new Set(Object.values(links)).size, 384);
  assert.ok(Object.keys(links).every((id) => ids.has(id)));
  assert.equal(new Set(catalog.quiz).size, 10);
  assert.equal(catalog.quiz.length, 10);
  for (const id of catalog.quiz) {
    assert.equal(catalog.titles.find((title) => title.id === id)?.kind, "movie");
  }
  const entries = titles.map((title) => ({ ...title, watched: false, rating: null, note: "" }));
  assert.deepEqual(readBackup(JSON.stringify({ format: "moviathorium", version: 1, entries })), entries);
});

test("averages known coordinates and weights them for a candidate", () => {
  const profile = tasteProfile([martian, contact]);
  assert.deepEqual(profile.get("Space"), { value: 0.5, count: 2 });
  assert.deepEqual(profile.get("Survival"), { value: 1, count: 1 });
  assert.equal(profile.has("Music"), false);
  assert.equal(recommendations([martian, contact], [gravity, martian])[0].score, 0.75);
  const neutral = { ...martian, rating: 3 };
  assert.deepEqual(tasteProfile([neutral]).get("Space"), { value: 0, count: 1 });
  assert.equal(tasteProfile([{ ...martian, rating: 1 }]).get("Space").value, -1);
});

test("watched marks and notes have no effect on taste or ranking", () => {
  const changed = [
    { ...martian, watched: true, note: "A note" },
    { ...gravity, watched: true },
  ];
  assert.deepEqual(tasteProfile(changed), tasteProfile([martian]));
  assert.deepEqual(recommendations(changed, [gravity]), recommendations([martian], [gravity]));
});

test("validates the whole backup before merging by stable title ID", () => {
  const file = (entries) => JSON.stringify({ format: "moviathorium", version: 1, entries });
  assert.deepEqual(readBackup(file([gravity])), [gravity]);
  assert.throws(() => readBackup(file([gravity, gravity])), /duplicate/);
  assert.throws(() => readBackup(file([gravity, { ...contact, rating: 0 }])), /invalid/);
  assert.throws(() => readBackup(file([{ ...gravity, watched: 1 }])), /invalid/);
  assert.throws(() => readBackup(file([{ ...gravity, subjects: [42] }])), /invalid/);
  assert.throws(() => readBackup("{"), /valid JSON/);
  const changed = { ...martian, watched: true, rating: null };
  assert.deepEqual(mergeEntries([martian, contact], [changed]), [changed, contact]);
});
