import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { titles as library, quizFilms } from "./library";
import { CatalogView } from "./catalog-view";
import {
  downloadBackup,
  editEntry,
  mergeEntries,
  readBackup,
  type Edit,
  type Entry,
  type Title,
} from "./diary";
import { DiaryStore } from "./storage";
import { recommendations, tasteProfile } from "./taste";
import { explain, rank } from "./ranker";
import { useModel } from "./use-model";
import { Comparison, Share, useFragment } from "./share";
import { credits, Stars, TitleEditor, TitleRow } from "./titles";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { Lab, ModelPreview } from "./lab";

type View = "welcome" | "discover" | "diary" | "recommendations" | "quiz";

function Quiz({
  entries,
  save,
  finish,
}: {
  entries: Map<string, Entry>;
  save: (title: Title, edit: Edit) => Promise<void>;
  finish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const film = quizFilms[index];
  const next = () => (index + 1 === quizFilms.length ? finish() : setIndex(index + 1));
  async function rate(rating: number) {
    setBusy(true);
    await save(film, { rating });
    next();
    setBusy(false);
  }
  return (
    <section>
      <div class="section-head">
        <h1>Quick quiz</h1>
        <button class="text-button" onClick={finish}>
          Finish early
        </button>
      </div>
      <p class="muted">
        Film {index + 1} of {quizFilms.length}
      </p>
      <progress value={index + 1} max={quizFilms.length} aria-label="Quiz progress" />
      <article class="panel quiz-card" key={film.id}>
        <p class="credits">{credits(film)}</p>
        <h2>{film.name}</h2>
        <Stars
          value={null}
          disabled={busy}
          choose={(rating) => {
            void rate(rating);
          }}
        />
        {entries.get(film.id)?.rating != null && (
          <p class="muted">
            You previously rated this film {entries.get(film.id)!.rating} out of 5.
          </p>
        )}
        <button disabled={busy} onClick={next}>
          Haven't seen it
        </button>
      </article>
    </section>
  );
}

function ForYou({
  entries,
  candidates,
  open,
  browse,
}: {
  entries: Entry[];
  candidates: Title[];
  open: (title: Title) => void;
  browse: () => void;
}) {
  const rated = entries.filter((entry) => entry.rating !== null);
  const profile = [...tasteProfile(rated)].sort(
    (a, b) => b[1].value - a[1].value || b[1].count - a[1].count || a[0].localeCompare(b[0], "en"),
  );
  const { model, retry } = useModel();
  if (model === undefined && rated.length > 0) {
    return <section><h1>For you</h1><p role="status">Ranking titles…</p></section>;
  }
  const picks = model
    ? rank(rated, candidates, model).slice(0, 10).map((pick) => ({
        title: pick.title,
        detail: explain(pick),
      }))
    : recommendations(rated, candidates).slice(0, 10).map(({ title, reasons }) => ({
        title,
        detail: `Matches ${reasons.join(" and ")}`,
      }));
  return (
    <section>
      <h1>For you</h1>
      <p class="intro">
        {rated.length
          ? `Based on ${rated.length} star rating${rated.length === 1 ? "" : "s"}.`
          : "Rate a film or series to start your recommendations."}
      </p>
      {model === null && (
        <p role="status" class="notice">
          Showing theme matches while the model is unavailable.{" "}
          <button class="text-button" onClick={retry}>Retry</button>
        </p>
      )}
      <div class="personal">
        {picks.length ? (
          <ul class="title-list">
            {picks.map(({ title, detail }) => (
              <TitleRow
                key={title.id}
                title={title}
                entry={entries.find((e) => e.id === title.id)}
                detail={`${title.kind === "movie" ? "Film" : "Series"} · ${detail}`}
                open={() => open(title)}
              />
            ))}
          </ul>
        ) : (
          <div class="empty">
            {rated.length > 0 && <p>Rate a film you liked to find more titles like it.</p>}
            <button onClick={browse}>Browse catalog</button>
          </div>
        )}
        {profile.length > 0 && (
          <aside class="profile">
            <h2>Taste profile</h2>
            <p class="muted">Each theme runs from −1 to +1. The count shows how many ratings shaped it.</p>
            <table>
              <thead>
                <tr><th>Theme</th><th>Preference</th><th>Count</th></tr>
              </thead>
              <tbody>
                {profile.map(([name, point]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>
                      {point.value > 0 ? "+" : ""}{point.value.toFixed(2)}
                      <div class="axis" aria-hidden="true">
                        <i style={{
                          width: `${Math.abs(point.value) * 50}%`,
                          left: `${50 + Math.min(point.value, 0) * 50}%`,
                          background: point.value < 0 ? "var(--accent)" : "var(--green)",
                        }} />
                      </div>
                    </td>
                    <td>{point.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <a href="#lab">How recommendations work ↗</a>
          </aside>
        )}
      </div>
    </section>
  );
}

function App({ store }: { store: DiaryStore }) {
  const fragment = useFragment();
  const [state, setState] = useState({ entries: store.entries, onDevice: store.onDevice });
  const [view, setView] = useState<View>(store.entries.length ? "diary" : "welcome");
  const [selected, setSelected] = useState<Title | null>(null);
  const [discovered, setDiscovered] = useState<Title[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Entry[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importSequence = useRef(0);
  useEffect(() => {
    const update = () => {
      setState({ entries: store.entries, onDevice: store.onDevice });
      if (store.entries.length) setView((current) => (current === "welcome" ? "diary" : current));
    };
    store.addEventListener("change", update);
    update();
    return () => store.removeEventListener("change", update);
  }, [store]);
  const entries = useMemo(() => new Map(state.entries.map((e) => [e.id, e])), [state.entries]);
  const titles = useMemo(
    () => [
      ...new Map(
        [...library, ...discovered, ...state.entries].map((t) => [t.id, t]),
      ).values(),
    ],
    [discovered, state.entries],
  );

  function navigate(next: View) {
    setView(next);
    setSelected(null);
    setMessage("");
  }
  function open(title: Title) {
    if (!titles.some((t) => t.id === title.id)) setDiscovered((list) => [...list, title]);
    setSelected(title);
  }
  function save(title: Title, edit: Edit) {
    setMessage("");
    return store.change((previous) => editEntry(previous, title, edit));
  }
  async function importEntries(incoming: Entry[], allowReplace = false) {
    let conflict = false;
    await store.change((previous) => {
      const existing = new Set(previous.map((entry) => entry.id));
      conflict = !allowReplace && incoming.some((entry) => existing.has(entry.id));
      return conflict ? previous : mergeEntries(previous, incoming);
    });
    if (conflict) {
      setPending(incoming);
      return;
    }
    setPending(null);
    navigate("diary");
    setMessage(`Imported ${incoming.length} ${incoming.length === 1 ? "entry" : "entries"}.`);
  }
  async function readFile(file: File) {
    const sequence = ++importSequence.current;
    setError("");
    setMessage("");
    setPending(null);
    try {
      const incoming = readBackup(await file.text());
      if (sequence === importSequence.current) await importEntries(incoming);
    } catch (reason) {
      if (sequence === importSequence.current)
        setError(reason instanceof Error ? reason.message : "Could not open this backup.");
    }
  }
  const chooseFile = () => fileInput.current?.click();
  const nav: [View, string][] = [
    ["discover", "Discover"],
    ["diary", "My diary"],
    ["recommendations", "For you"],
  ];
  if (fragment === "#lab") return <Lab />;
  return (
    <>
      <input
        hidden
        ref={fileInput}
        type="file"
        aria-label="Diary backup file"
        accept=".json,application/json"
        onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          input.value = "";
          if (file) void readFile(file);
        }}
      />
      {!state.onDevice && (
        <p class="storage-warning" role="status">
          Device storage is unavailable. Export JSON before leaving to keep this session.
        </p>
      )}
      {error && (
        <p class="notice" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <section class="notice" aria-label="Confirm import">
          <h2>Merge this backup?</h2>
          <p>
            Imported entries will replace matching titles, including their notes and ratings. Other
            diary entries will be kept.
          </p>
          <div class="actions">
            <button
              class="primary"
              onClick={() => {
                void importEntries(pending, true);
              }}
            >
              Merge backup
            </button>
            <button onClick={() => setPending(null)}>Cancel</button>
          </div>
        </section>
      )}
      {fragment.startsWith("#p=") && (
        <Comparison entries={state.entries} snapshot={fragment.slice(3)} />
      )}
      {view === "welcome" ? (
        <>
          <section class="welcome">
            <h1>Find your next<br /><em>favorite film.</em></h1>
            <p>Keep a private film diary and get recommendations based on your ratings.</p>
            <div class="start-options">
              <button class="begin" onClick={() => navigate("quiz")}>
                Start quick quiz <span aria-hidden="true">→</span>
              </button>
              <button onClick={() => navigate("discover")}>Browse catalog</button>
            </div>
            <button class="restore" onClick={chooseFile}>Import diary from JSON</button>
          </section>
          <ModelPreview />
        </>
      ) : (
        <>
          <div class="toolbar">
            <nav aria-label="Diary sections">
              {nav.map(([key, text]) => (
                <button
                  key={key}
                  aria-current={key === view ? "page" : undefined}
                  onClick={() => navigate(key)}
                >
                  {text}
                </button>
              ))}
            </nav>
            <div class="actions">
              {state.entries.some((entry) => entry.rating !== null) && <Share entries={state.entries} />}
              <button onClick={chooseFile}>Import JSON</button>
              <button
                onClick={async () => {
                  await store.settled;
                  downloadBackup(store.entries);
                }}
              >
                Export JSON
              </button>
            </div>
          </div>
          {message && <p role="status">{message}</p>}
          {view === "discover" && (
            <div hidden={Boolean(selected)}>
              <CatalogView
                titles={titles}
                entries={entries}
                open={open}
                quiz={() => navigate("quiz")}
              />
            </div>
          )}
          {selected && (
            <TitleEditor
              key={selected.id}
              title={selected}
              entry={entries.get(selected.id)}
              save={(edit) => {
                void save(selected, edit);
              }}
              back={() => setSelected(null)}
            />
          )}
          {!selected && view === "diary" && (
            <section>
              <h1>My diary</h1>
              <p class="intro">
                {entries.size} {entries.size === 1 ? "title" : "titles"} ·{" "}
                {state.entries.filter((e) => e.watched).length} watched
              </p>
              {entries.size ? (
                <ul class="title-list">
                  {state.entries.map((title) => (
                    <TitleRow key={title.id} title={title} entry={title} open={() => open(title)} />
                  ))}
                </ul>
              ) : (
                <div class="empty">
                  <p>Your diary is empty.</p>
                  <button onClick={() => navigate("discover")}>Browse catalog</button>
                </div>
              )}
            </section>
          )}
          {!selected && view === "quiz" && (
            <Quiz entries={entries} save={save} finish={() => navigate("recommendations")} />
          )}
          {!selected && view === "recommendations" && (
            <ForYou
              entries={state.entries}
              candidates={titles}
              open={open}
              browse={() => navigate("discover")}
            />
          )}
        </>
      )}
    </>
  );
}

const store = new DiaryStore();
const root = document.getElementById("app")!;
void store.open(quizFilms[0]).then(() => {
  root.replaceChildren();
  render(<App store={store} />, root);
});
