import test from "node:test";
import assert from "node:assert/strict";
import { themeNames } from "../src/taste.ts";
import { compareProfiles, decodeProfile, encodeProfile, similarityPercent } from "../src/similarity.ts";

const profile = (space, survival) => new Map([
  ["Space", { value: space, count: 300 }],
  ["Survival", { value: survival, count: 1 }],
]);

test("the v1 wire format is fixed, symmetric and preserves known zeroes", () => {
  assert.equal(themeNames.length, 32);
  const text = encodeProfile(profile(-0.5, 0));
  assert.match(text, /^[\w-]{88}$/);
  const restored = decodeProfile(text);
  assert.deepEqual(restored.get("Space"), { value: -64 / 127, count: 255 });
  assert.deepEqual(restored.get("Survival"), { value: 0, count: 1 });
  assert.equal(restored.has("Drama"), false);
  assert.equal(encodeProfile(restored), text);
  const other = decodeProfile(encodeProfile(profile(1, 0.5)));
  assert.deepEqual(compareProfiles(restored, other), compareProfiles(other, restored));
  assert.equal(compareProfiles(restored, restored).percent, 100);
  assert.equal(compareProfiles(restored, new Map()), null);
  assert.equal(compareProfiles(restored, profile(0, 0)), null);
});

test("rejects malformed, unsupported and inconsistent profile snapshots", () => {
  assert.equal(decodeProfile("bad"), null);
  assert.equal(decodeProfile("!".repeat(88)), null);
  for (const [index, value] of [[0, 2], [1, 2], [2, 128], [3, 10]]) {
    const data = new Uint8Array(66);
    data.set([1, 1]);
    data[index] = value;
    assert.equal(decodeProfile(Buffer.from(data).toString("base64url")), null);
  }
});

test("geometry respects the angle anchors and the two 65-degree examples", () => {
  for (const [angle, expected] of [[0, 100], [45, 50], [90, 25], [180, 0]]) {
    assert.equal(similarityPercent(angle, angle === 0 ? 0 : 1), expected);
  }
  assert.equal(similarityPercent(65, 1.81921).toFixed(1), "30.5");
  assert.equal(similarityPercent(65, 1.00202).toFixed(1), "37.1");
  assert.deepEqual(compareProfiles(profile(1, 0.2), profile(0.1, 1)).shared, ["Survival", "Space"]);
});
