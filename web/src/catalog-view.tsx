import { useEffect, useRef, useState } from "preact/hooks";
import type { Entry, Title } from "./diary";
import { TitleRow } from "./titles";
import { loadTitles, searchWikidata, type SearchHit } from "./wikidata";

export function CatalogView({
  titles,
  entries,
  open,
  quiz,
}: {
  titles: Title[];
  entries: Map<string, Entry>;
  open: (title: Title) => void;
  quiz: () => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(12);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  function resetSearch(value: string) {
    controller.current?.abort();
    setQuery(value);
    setHits([]);
    setStatus("");
    setBusy(false);
    setLimit(12);
  }

  async function remote(action: (signal: AbortSignal) => Promise<void>) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const timer = setTimeout(() => current.abort("timeout"), 20_000);
    setBusy(true);
    setStatus("");
    try {
      await action(current.signal);
    } catch {
      if (
        controller.current === current &&
        (!current.signal.aborted || current.signal.reason === "timeout")
      ) {
        setStatus(
          "Wikidata is unavailable. The built-in catalog and your diary are still available. Try again later.",
        );
      }
    } finally {
      clearTimeout(timer);
      if (controller.current === current) setBusy(false);
    }
  }

  const matches = titles.filter((t) =>
    t.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <section>
      <div class="section-head">
        <h1>Discover</h1>
        <button class="text-button" onClick={quiz}>
          Quick quiz
        </button>
      </div>
      <form
        class="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!query.trim()) return;
          void remote(async (signal) => {
            const results = await searchWikidata(query, signal);
            if (signal.aborted) return;
            setHits(results);
            setStatus(results.length ? "" : "Wikidata found no films or series for this search.");
          });
        }}
      >
        <label class="field">
          Find a film or series
          <input
            type="search"
            value={query}
            placeholder="Title"
            onInput={(e) => resetSearch(e.currentTarget.value)}
          />
        </label>
        <button class="primary" disabled={!query.trim() || busy}>
          Search Wikidata
        </button>
      </form>
      {busy && <p role="status">Looking up titles on Wikidata…</p>}
      {status && <p role="status">{status}</p>}
      {hits.length > 0 && (
        <section>
          <h2>Wikidata results</h2>
          <ul class="title-list">
            {hits.map((hit) => (
              <li key={hit.id}>
                <button
                  class="title-row"
                  disabled={busy}
                  onClick={() => {
                    const cached = titles.find((t) => t.id === hit.id);
                    if (cached) return open(cached);
                    void remote(async (signal) => {
                      const [title] = await loadTitles([hit.id], signal);
                      if (signal.aborted) return;
                      if (title) open(title);
                      else setStatus("No film or series metadata is available for this item.");
                    });
                  }}
                >
                  <span>
                    <strong>{hit.name}</strong>
                    <small>{hit.description}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h2>{query.trim() ? "Local matches" : "Available on this device"}</h2>
      {matches.length === 0 && <p>No local matches. Search Wikidata for more titles.</p>}
      <ul class="title-list">
        {matches.slice(0, limit).map((title) => (
          <TitleRow
            key={title.id}
            title={title}
            entry={entries.get(title.id)}
            open={() => open(title)}
          />
        ))}
      </ul>
      {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more</button>}
    </section>
  );
}
