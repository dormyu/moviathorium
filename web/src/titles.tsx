import { useEffect, useRef } from "preact/hooks";
import type { Edit, Entry, Title } from "./diary";
import { features } from "./taste";

export function credits(title: Title) {
  return [title.kind === "movie" ? "Film" : "Series", title.year, title.credit]
    .filter(Boolean)
    .join(" · ");
}

export function TitleRow({
  title,
  entry,
  detail,
  open,
}: {
  title: Title;
  entry?: Entry;
  detail?: string;
  open: () => void;
}) {
  return (
    <li>
      <button type="button" class="title-row" onClick={open}>
        <span>
          <strong>{title.name}</strong>
          <small>{detail || credits(title)}</small>
        </span>
        <span class="marks">
          {entry?.watched && <span>Watched</span>}
          {entry?.rating && <span>{entry.rating} ★</span>}
        </span>
      </button>
    </li>
  );
}

export function Stars({
  value,
  choose,
  disabled = false,
}: {
  value: number | null;
  choose: (rating: number) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} class="stars">
      <legend>Your rating</legend>
      <div class="choices">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n}>
            <input
              type="radio"
              name="rating"
              aria-label={`${n} out of 5`}
              checked={value === n}
              onChange={() => choose(n)}
            />
            <span>{n} ★</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function TitleEditor({
  title,
  entry,
  save,
  back,
}: {
  title: Title;
  entry?: Entry;
  save: (edit: Edit) => void;
  back: () => void;
}) {
  const note = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (note.current && note.current !== document.activeElement)
      note.current.value = entry?.note ?? "";
  }, [entry?.note]);
  const topics = features(title).map(([name]) => name);
  return (
    <section class="panel">
      <button class="text-button" onClick={back}>
        ← Back to list
      </button>
      <p class="credits">{credits(title)}</p>
      <h1>{title.name}</h1>
      {topics.length > 0 && <p class="topics">{topics.join(" · ")}</p>}
      <div class="editor">
        <label class="watch">
          <input
            type="checkbox"
            checked={entry?.watched ?? false}
            onChange={(e) => save({ watched: e.currentTarget.checked })}
          />{" "}
          Watched
        </label>
        <Stars value={entry?.rating ?? null} choose={(rating) => save({ rating })} />
        {entry?.rating != null && (
          <button class="text-button" onClick={() => save({ rating: null })}>
            Clear rating
          </button>
        )}
        <label class="field">
          Personal note
          <textarea
            ref={note}
            rows={3}
            defaultValue={entry?.note ?? ""}
            onInput={(e) => save({ note: e.currentTarget.value })}
          />
        </label>
        {!entry && <button onClick={() => save({})}>Add to diary</button>}
      </div>
      {/^Q\d+$/.test(title.id) && (
        <a href={`https://www.wikidata.org/wiki/${title.id}`}>Title on Wikidata</a>
      )}
    </section>
  );
}
