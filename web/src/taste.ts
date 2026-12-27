import type { Entry, Title } from "./diary";

// The 32 coordinates use English Wikidata genre and main-subject labels.
// A film can contribute to several coordinates at once.
const themes: [string, RegExp][] = [
  [
    "Space",
    /\b(space|astronaut|cosmonaut|mars|martian|moon|interstellar|nasa|extraterrestrial)\b/i,
  ],
  ["Survival", /survival|castaway|shipwreck|stranded|wilderness/i],
  ["Science fiction", /science fiction|sci-fi|cyberpunk|dystopia|time travel/i],
  ["Adventure", /adventure|expedition|treasure hunt/i],
  ["Fantasy", /fantasy|magic|fairy tale|sorcery/i],
  ["Animation", /animat|anime|stop.motion/i],
  ["Family", /family film|children's|family television|parenthood|parenting/i],
  ["Friendship", /friendship|buddy|companionship/i],
  ["Romance", /roman(tic|ce)|love story|falling in love/i],
  ["Comedy", /comedy|comic|sitcom|humou?r|slapstick/i],
  ["Satire", /satir|parody|mockumentary/i],
  ["Drama", /drama|tragedy|tragic/i],
  ["Coming of age", /coming.of.age|adolescen|teen film|high school/i],
  ["Mystery", /myster|whodunit|detective/i],
  ["Crime", /crime|criminal|heist|gangster|mafia|organised crime|organized crime/i],
  ["Thrillers", /thriller|suspense/i],
  ["Horror", /horror|slasher|zombie|haunting/i],
  ["Psychology", /psycholog|mental health|mental disorder|memory loss/i],
  ["Action", /action film|action cinema|action television|martial arts/i],
  ["Superheroes", /superhero|superpower/i],
  ["History", /historic|period drama|history of/i],
  ["Biography", /biograph|biopic/i],
  ["War", /\bwar\b|military|battlefield|soldier/i],
  ["Politics", /politic|government|espionage|cold war/i],
  ["Music", /music|musical|jazz|singing|dance film/i],
  ["Sport", /sport|boxing|athlet|football|baseball|chess|racing/i],
  ["Nature", /nature|wildlife|environment|ecolog|animal|natural world/i],
  ["Technology", /technolog|computer|artificial intelligence|robot|engineering|hackers?/i],
  ["Investigation", /investigat|police procedural|forensic|journalis/i],
  ["Disaster", /disaster|catastrophe|earthquake|pandemic|apocalyp/i],
  ["Work and ambition", /workplace|business|career|ambition|corporat|competition/i],
  ["The supernatural", /supernatural|paranormal|ghost|vampire|witchcraft/i],
];

export const themeNames = themes.map(([name]) => name);

export function features(title: Title): [string, number][] {
  const result: [string, number][] = [];
  for (const [name, pattern] of themes) {
    const genre = title.genres.some((label) => pattern.test(label));
    const subject = title.subjects.some((label) => pattern.test(label));
    if (genre || subject) result.push([name, subject ? 1 : 0.8]);
  }
  return result;
}

export function tasteProfile(entries: Entry[]) {
  const totals = new Map<string, { sum: number; weight: number; count: number }>();
  for (const entry of entries) {
    if (entry.rating === null) continue;
    const reaction = (entry.rating - 3) / 2;
    for (const [theme, weight] of features(entry)) {
      const total = totals.get(theme) ?? { sum: 0, weight: 0, count: 0 };
      total.sum += weight * reaction;
      total.weight += weight;
      total.count++;
      totals.set(theme, total);
    }
  }
  return new Map(
    [...totals].map(([theme, t]) => [theme, { value: t.sum / t.weight, count: t.count }]),
  );
}

export function recommendations(entries: Entry[], candidates: Title[]) {
  const profile = tasteProfile(entries);
  const rated = new Set(entries.filter((entry) => entry.rating !== null).map((entry) => entry.id));
  return candidates
    .flatMap((title) => {
      if (rated.has(title.id)) return [];
      const known = features(title).flatMap(([theme, weight]) => {
        const coordinate = profile.get(theme);
        return coordinate ? [{ theme, weight, value: coordinate.value }] : [];
      });
      if (!known.length) return [];
      const score =
        known.reduce((sum, t) => sum + t.weight * t.value, 0) /
        known.reduce((sum, t) => sum + t.weight, 0);
      const reasons = known
        .filter((t) => t.value > 0)
        .sort((a, b) => b.value * b.weight - a.value * a.weight);
      return score > 0 ? [{ title, score, reasons: reasons.slice(0, 2).map((t) => t.theme) }] : [];
    })
    .sort((a, b) => b.score - a.score || a.title.name.localeCompare(b.title.name, "en"));
}
