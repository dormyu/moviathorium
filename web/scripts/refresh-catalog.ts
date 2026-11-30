import { rename, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { loadTitles } from "../src/wikidata.ts";
import type { Title } from "../src/diary.ts";

const quiz = [
  "The Martian (film)",
  "Titanic (1997 film)",
  "The Matrix",
  "Toy Story",
  "The Dark Knight",
  "Spirited Away",
  "Jurassic Park (film)",
  "The Grand Budapest Hotel",
  "Get Out",
  "Forrest Gump",
];

const candidates = [
  "Gravity (2013 film)",
  "Contact (1997 American film)",
  "Apollo 13 (film)",
  "Interstellar (film)",
  "Arrival (film)",
  "Alien (film)",
  "Blade Runner",
  "Back to the Future",
  "Inception",
  "E.T. the Extra-Terrestrial",
  "WALL-E",
  "The Iron Giant",
  "Finding Nemo",
  "Inside Out (2015 film)",
  "Coco (2017 film)",
  "Ratatouille (film)",
  "The Incredibles",
  "Princess Mononoke",
  "My Neighbor Totoro",
  "The Lord of the Rings: The Fellowship of the Ring",
  "Raiders of the Lost Ark",
  "The Princess Bride (film)",
  "The Truman Show",
  "Groundhog Day (film)",
  "The Intouchables",
  "Little Miss Sunshine",
  "Pride & Prejudice (2005 film)",
  "Before Sunrise",
  "La La Land",
  "Singin' in the Rain",
  "Little Women (2019 film)",
  "The Social Network",
  "Whiplash (2014 film)",
  "Amadeus (film)",
  "The Imitation Game",
  "Dunkirk (2017 film)",
  "The King's Speech",
  "The Prestige (film)",
  "Knives Out",
  "Zodiac (film)",
  "The Silence of the Lambs (film)",
  "Jaws (film)",
  "The Sixth Sense",
  "A Quiet Place",
  "The Lion King (1994 film)",
  "The Godfather",
  "Breaking Bad",
  "Better Call Saul",
  "Severance (TV series)",
  "Stranger Things",
  "The Office (American TV series)",
  "Chernobyl (miniseries)",
  "The Queen's Gambit (miniseries)",
  "Succession (TV series)",
  "Dark (TV series)",
  "Black Mirror",
  "Gravity Falls",
  "Sherlock (TV series)",
  "The Expanse (TV series)",
  "For All Mankind (TV series)",
  "Only Murders in the Building",
];

const fetchCatalog: typeof fetch = async (input, options) => {
  const headers = new Headers(options?.headers);
  headers.set("User-Agent", "Moviathorium/0.1 (https://github.com/dormyu/moviathorium)");
  for (let attempt = 0; ; attempt++) {
    await wait(1500);
    const response = await fetch(input, {
      ...options,
      headers,
      signal: AbortSignal.timeout(45_000),
    });
    if (attempt >= 3 || (response.status !== 429 && response.status !== 503)) return response;
    const after = response.headers.get("Retry-After");
    const seconds = after && /^\d+$/.test(after) ? Number(after) : 60 * (attempt + 1);
    await response.body?.cancel();
    await wait(seconds * 1000);
  }
};

async function resolveIds(titles: string[]) {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    titles: titles.join("|"),
    prop: "pageprops",
    ppprop: "wikibase_item",
    redirects: "1",
  }).toString();
  const response = await fetchCatalog(url);
  if (!response.ok) throw new Error(`Wikipedia returned HTTP ${response.status}`);
  const { query } = await response.json();
  const aliases = [...(query.normalized ?? []), ...(query.redirects ?? [])];
  return titles.map((original) => {
    let name = original;
    for (const alias of aliases) if (alias.from === name) name = alias.to;
    const id = query.pages.find((p: { title: string }) => p.title === name)?.pageprops
      ?.wikibase_item;
    if (!id) throw new Error(`Missing Wikidata ID for ${original}`);
    return id as string;
  });
}

const names = [...quiz, ...candidates];
const ids: string[] = [];
for (let i = 0; i < names.length; i += 40) ids.push(...(await resolveIds(names.slice(i, i + 40))));
const titles: Title[] = [];
for (let i = 0; i < ids.length; i += 6) {
  const batch = ids.slice(i, i + 6);
  const rows = await loadTitles(batch, undefined, fetchCatalog);
  for (const id of batch) {
    const title = rows.find((row) => row.id === id);
    if (!title)
      throw new Error(`Missing film or series metadata for ${names[ids.indexOf(id)]} (${id})`);
    titles.push(title);
  }
}
const path = new URL("../src/catalog.json", import.meta.url);
const temporary = new URL("../src/catalog.json.tmp", import.meta.url);
await writeFile(
  temporary,
  JSON.stringify({ quiz: ids.slice(0, quiz.length), titles }, null, 2) + "\n",
);
await rename(temporary, path);
console.log(`Refreshed ${titles.length} Wikidata titles, including ${quiz.length} quiz films.`);
