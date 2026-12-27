import { titles } from "../src/library.ts";
import { features, themeNames } from "../src/taste.ts";

// Evaluation uses the same feature extractor and original sort order as the diary.
const rows = [...titles]
  .sort((a, b) => a.name.localeCompare(b.name, "en"))
  .map((title) => {
    const weights = new Map(features(title));
    return { id: title.id, weights: themeNames.map((name) => weights.get(name) ?? 0) };
  });
console.log(JSON.stringify({ themes: themeNames, rows }));
