export interface Title {
  id: string;
  name: string;
  kind: "movie" | "series";
  year: number | null;
  credit: string;
  genres: string[];
  subjects: string[];
}

export interface Entry extends Title {
  watched: boolean;
  rating: number | null;
  note: string;
}

export type Edit = Partial<Pick<Entry, "watched" | "rating" | "note">>;

export function editEntry(entries: Entry[], title: Title, changes: Edit): Entry[] {
  const previous = entries.find((entry) => entry.id === title.id);
  const next: Entry = { watched: false, rating: null, note: "", ...title, ...previous, ...changes };
  return previous
    ? entries.map((entry) => (entry.id === title.id ? next : entry))
    : [...entries, next];
}

export function mergeEntries(entries: Entry[], incoming: Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const entry of incoming) byId.set(entry.id, entry);
  return [...byId.values()];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function readBackup(text: string): Entry[] {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (!isObject(file) || file.format !== "moviathorium")
    throw new Error("Choose a Moviathorium diary backup.");
  if (file.version !== 1) throw new Error("This version of the diary backup is not supported.");
  return validateEntries(file.entries);
}

export function validateEntries(rows: unknown): Entry[] {
  if (!Array.isArray(rows)) throw new Error("The diary is missing its entries.");
  const ids = new Set<string>();
  return rows.map((row: unknown, index: number) => {
    if (
      !isObject(row) ||
      typeof row.id !== "string" ||
      !row.id.trim() ||
      ids.has(row.id) ||
      typeof row.name !== "string" ||
      !row.name.trim() ||
      (row.kind !== "movie" && row.kind !== "series") ||
      (row.year !== null && (typeof row.year !== "number" || !Number.isInteger(row.year))) ||
      typeof row.credit !== "string" ||
      !isTextList(row.genres) ||
      !isTextList(row.subjects) ||
      typeof row.watched !== "boolean" ||
      typeof row.note !== "string" ||
      (row.rating !== null &&
        (typeof row.rating !== "number" ||
          !Number.isInteger(row.rating) ||
          row.rating < 1 ||
          row.rating > 5))
    ) {
      throw new Error(`Entry ${index + 1} is invalid or has a duplicate ID.`);
    }
    ids.add(row.id);
    const { id, name, kind, year, credit, genres, subjects, watched, rating, note } = row;
    return { id, name, kind, year, credit, genres, subjects, watched, rating, note };
  });
}

export function downloadBackup(entries: Entry[]) {
  const json = JSON.stringify({ format: "moviathorium", version: 1, entries }, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `moviathorium-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
