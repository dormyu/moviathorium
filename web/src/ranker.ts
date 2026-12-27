import type { Entry, Title } from "./diary.ts";
import { features, tasteProfile } from "./taste.ts";

export interface ItemModel {
  format: number;
  scale: number;
  themeWeight: number;
  lambda: number;
  ids: string[];
  weights: number[][];
}

export function validateModel(model: ItemModel): ItemModel {
  const size = model.ids.length;
  if (
    model.format !== 1 ||
    !Number.isFinite(model.scale) ||
    model.scale <= 0 ||
    !Number.isFinite(model.themeWeight) ||
    !size ||
    new Set(model.ids).size !== size ||
    model.weights.length !== size ||
    !model.weights.every(
      (row, i) => row.length === size && row[i] === 0 && row.every(Number.isSafeInteger),
    )
  ) {
    throw new Error("Invalid recommendation model");
  }
  return model;
}

export interface Pick {
  title: Title;
  score: number;
  collaborative: number;
  content: number;
  source?: string;
  reasons: string[];
}

export function rank(entries: Entry[], candidates: Title[], model: ItemModel): Pick[] {
  const index = new Map(model.ids.map((id, i) => [id, i]));
  const rated = entries.filter((entry) => entry.rating !== null);
  const profile = tasteProfile(rated);
  const seen = new Set(rated.map((entry) => entry.id));
  const likes = rated.flatMap((entry) => {
    const row = index.get(entry.id);
    if (row === undefined || entry.rating === null || entry.rating < 4) return [];
    return [{ name: entry.name, strength: (entry.rating - 3) / 2, weights: model.weights[row] }];
  });
  const picks: Pick[] = [];
  for (const title of candidates) {
    if (seen.has(title.id)) continue;
    const column = index.get(title.id);
    let collaborative = 0;
    let strongest = 0;
    let source: string | undefined;
    if (column !== undefined) {
      for (const like of likes) {
        const contribution = (like.strength * like.weights[column]) / model.scale;
        collaborative += contribution;
        if (contribution > strongest) {
          strongest = contribution;
          source = like.name;
        }
      }
    }

    // Unknown themes contribute zero but still take up their share of the denominator.
    const topics = features(title);
    const total = topics.reduce((sum, [, weight]) => sum + weight, 0);
    const signals = topics.map(([name, weight]) => ({
      name,
      contribution: weight * (profile.get(name)?.value ?? 0),
    }));
    const content = total
      ? (model.themeWeight * signals.reduce((sum, s) => sum + s.contribution, 0)) / total
      : 0;
    const score = Math.round((collaborative + content) * 1e8) / 1e8;
    if (score <= 0) continue;
    const reasons = signals
      .filter((signal) => signal.contribution > 0)
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, 2)
      .map((signal) => signal.name);
    picks.push({ title, score, collaborative, content, source, reasons });
  }
  return picks.sort((a, b) => b.score - a.score || a.title.name.localeCompare(b.title.name, "en"));
}

export function explain(pick: Pick): string {
  if (pick.source && pick.collaborative > pick.content) return `Because you liked ${pick.source}`;
  return `Matches ${pick.reasons.join(" and ")}`;
}
