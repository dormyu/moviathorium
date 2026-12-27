import { tasteProfile, themeNames } from "./taste.ts";

type Profile = ReturnType<typeof tasteProfile>;

// v1 fixes the 32 theme positions, signed coordinates and saturating observation counts.
export function encodeProfile(profile: Profile) {
  const bytes = new Uint8Array(66);
  bytes[0] = 1;
  bytes[1] = 1;
  themeNames.forEach((name, i) => {
    const point = profile.get(name);
    if (!point) return;
    bytes[i + 2] = Math.sign(point.value) * Math.round(127 * Math.abs(point.value));
    bytes[i + 34] = Math.min(255, point.count);
  });
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
}

export function decodeProfile(data: string): Profile | null {
  if (!/^[\w-]{88}$/.test(data)) return null;
  const raw = atob(data.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
  if (bytes[0] !== 1 || bytes[1] !== 1) return null;
  const signed = new Int8Array(bytes.buffer);
  const result: Profile = new Map();
  for (const [i, name] of themeNames.entries()) {
    const value = signed[i + 2];
    const count = bytes[i + 34];
    if (value === -128 || (!count && value !== 0)) return null;
    if (count) result.set(name, { value: value / 127, count });
  }
  return result;
}

export function similarityPercent(angle: number, distance: number) {
  const base = (100 * (180 - angle)) / (180 + 2 * angle);
  if (angle <= 45) return 50 + (base - 50) / (1 + distance ** 2);
  const floor = angle <= 90 ? 25 : 0;
  const t = (base - floor) / 25;
  return floor + (25 * t) / (t + (1 - t) * distance ** 2);
}

export function compareProfiles(a: Profile, b: Profile) {
  let aa = 0, bb = 0, dot = 0, squared = 0, common = 0;
  const shared: { name: string; strength: number }[] = [];
  for (const name of themeNames) {
    const x = a.get(name)?.value;
    const y = b.get(name)?.value;
    if (x === undefined || y === undefined) continue;
    common++;
    aa += x * x;
    bb += y * y;
    dot += x * y;
    squared += (x - y) ** 2;
    if (x > 0 && y > 0) shared.push({ name, strength: Math.min(x, y) });
  }
  if (!aa || !bb) return null;
  const cosine = Math.max(-1, Math.min(1, dot / Math.sqrt(aa * bb)));
  const angle = (180 / Math.PI) * Math.acos(cosine);
  return {
    common,
    percent: similarityPercent(angle, Math.sqrt(squared)),
    shared: shared.sort((x, y) => y.strength - x.strength).map((theme) => theme.name),
  };
}
