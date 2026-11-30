import type { Title } from "./diary.ts";

const movies = ["Q11424", "Q24869", "Q506240", "Q202866", "Q20650540"];
const series = ["Q5398426", "Q1259759", "Q581714", "Q117467246"];
const mediaFilter = "haswbstatement:" + [...movies, ...series].map((id) => "P31=" + id).join("|");
const endpoint = "https://www.wikidata.org/w/api.php";

interface Claim {
  rank: string;
  mainsnak: { datavalue?: { value: { id?: string; time?: string } | string } };
}

interface Entity {
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  aliases?: Record<string, { value: string }[]>;
  claims?: Record<string, Claim[]>;
}

async function request<T>(
  params: Record<string, string>,
  signal?: AbortSignal,
  fetcher = fetch,
): Promise<T> {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    ...params,
    format: "json",
    formatversion: "2",
    origin: "*",
  }).toString();
  const response = await fetcher(url, {
    credentials: "omit",
    signal,
    headers: { "Api-User-Agent": "Moviathorium/0.1 (https://github.com/dormyu/moviathorium)" },
  });
  if (!response.ok) throw new Error(`Wikidata returned HTTP ${response.status}.`);
  const data = await response.json();
  if (data.error) throw new Error("Wikidata could not complete this request.");
  return data as T;
}

function entities(ids: string[], props: string, signal?: AbortSignal, fetcher = fetch) {
  return request<{ entities: Record<string, Entity> }>(
    {
      action: "wbgetentities",
      ids: ids.join("|"),
      props,
      languages: "en|mul",
    },
    signal,
    fetcher,
  ).then((data) => data.entities);
}

function label(item?: Entity): string {
  return item?.labels?.en?.value ?? item?.labels?.mul?.value ?? "";
}

function values(item: Entity, prop: string) {
  return (item.claims?.[prop] ?? [])
    .filter((c) => c.rank !== "deprecated")
    .map((c) => c.mainsnak.datavalue?.value)
    .filter((v) => v !== undefined && typeof v === "object");
}

function idsFor(item: Entity, prop: string): string[] {
  return [...new Set(values(item, prop).flatMap((value) => (value.id ? [value.id] : [])))];
}

export interface SearchHit {
  id: string;
  name: string;
  description: string;
}

export async function searchWikidata(query: string, signal: AbortSignal): Promise<SearchHit[]> {
  const term = query.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim();
  if (!term) return [];
  const data = await request<{ query?: { search: { title: string }[] } }>(
    {
      action: "query",
      list: "search",
      srsearch: term + " " + mediaFilter,
      srnamespace: "0",
      srlimit: "16",
      srprop: "",
    },
    signal,
  );
  const ids = data.query?.search.map((match) => match.title) ?? [];
  if (!ids.length) return [];
  const items = await entities(ids, "labels|descriptions|aliases", signal);
  const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const key = normalize(term);
  const rank = (name: string) =>
    name === key ? 0 : name.startsWith(key) ? 1 : name.includes(key) ? 2 : 3;
  const matches = ids
    .flatMap((id) => {
      const item = items[id];
      const name = label(item);
      if (!name) return [];
      const aliases = Object.values(item.aliases ?? {})
        .flat()
        .map((alias) => alias.value);
      const relevance = Math.min(...[name, ...aliases].map((text) => rank(normalize(text))));
      return [{ id, name, description: item.descriptions?.en?.value ?? "", relevance }];
    })
    .sort((a, b) => a.relevance - b.relevance);
  const titleMatches = matches.filter((hit) => hit.relevance < 3);
  return titleMatches.length ? titleMatches : matches;
}

export async function loadTitles(
  ids: string[],
  signal?: AbortSignal,
  fetcher = fetch,
): Promise<Title[]> {
  const items = await entities(ids, "labels|claims", signal, fetcher);
  const rows = ids.flatMap((id) => {
    const item = items[id];
    if (!item || !label(item)) return [];
    const classes = idsFor(item, "P31");
    const kind = classes.some((c) => series.includes(c)) ? "series" : "movie";
    if (kind === "movie" && !classes.some((c) => movies.includes(c))) return [];
    const years = [kind === "series" ? "P580" : "P577", "P577", "P580"]
      .map((prop) =>
        values(item, prop).flatMap((v) => {
          const match = v.time?.match(/^\+(\d{4})-/);
          return match ? [Number(match[1])] : [];
        }),
      )
      .find((group) => group.length);
    return [
      {
        id,
        name: label(item),
        kind: kind as Title["kind"],
        year: years ? Math.min(...years) : null,
        credits: idsFor(item, kind === "series" ? "P170" : "P57").slice(0, 3),
        genres: idsFor(item, "P136"),
        subjects: idsFor(item, "P921"),
      },
    ];
  });
  const references = [
    ...new Set(rows.flatMap((row) => [...row.credits, ...row.genres, ...row.subjects])),
  ];
  const names = new Map<string, string>();
  for (let start = 0; start < references.length; start += 50) {
    const batch = await entities(references.slice(start, start + 50), "labels", signal, fetcher);
    for (const [id, item] of Object.entries(batch)) names.set(id, label(item));
  }
  const resolve = (keys: string[]) => keys.flatMap((id) => (names.get(id) ? [names.get(id)!] : []));
  return rows.map(({ credits, genres, subjects, ...title }) => ({
    ...title,
    credit: resolve(credits).join(", "),
    genres: resolve(genres),
    subjects: resolve(subjects),
  }));
}
