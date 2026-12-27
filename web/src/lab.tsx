import { useState } from "preact/hooks";
import report from "./benchmark.json";
import { titles } from "./library";
import { rank, explain, type ItemModel } from "./ranker";
import { useModel } from "./use-model";
import "./lab.css";

const sample = ["Q18547944", "Q83495", "Q171048", "Q47703"].map(
  (id) => titles.find((title) => title.id === id)!,
);
const initial = [5, 4, 2, 3];
const labels = {
  hybrid: "EASE + themes",
  ease: "EASE",
  popularity: "Popularity",
  themes: "Themes only",
};
const rows = Object.keys(labels) as (keyof typeof labels)[];
const fixed = (value: number) => value.toFixed(4);
const count = (value: number) => value.toLocaleString("en-US");

export function ModelPreview() {
  const { models } = report.test;
  return (
    <section class="preview">
      <div>
        <h2>Behind the picks</h2>
        <p>
          A hybrid model trained on {(report.fitRatings / 1e6).toFixed(1)} million film ratings
          ranks titles in your browser. Try it with a sample diary.
        </p>
        <a href="#lab">Explore the model <span aria-hidden="true">→</span></a>
      </div>
      <figure>
        <figcaption>NDCG@10 · {count(report.test.users)} returning viewers</figcaption>
        {(["hybrid", "popularity"] as const).map((key) => (
          <div key={key}>
            <span>{labels[key]}</span>
            <span class="metric-bar" aria-hidden="true">
              <i style={{ width: `${100 * models[key].ndcg / models.hybrid.ndcg}%` }} />
            </span>
            <strong>{models[key].ndcg.toFixed(3)}</strong>
          </div>
        ))}
      </figure>
    </section>
  );
}

function Experiment({ model }: { model: ItemModel }) {
  const [values, setValues] = useState(initial);
  const [focus, setFocus] = useState(0);
  const history = sample.map((movie, i) => ({
    ...movie, rating: values[i], note: "", watched: false,
  }));
  const picks = rank(history, titles, model).slice(0, 5);
  const pick = picks[focus] ?? picks[0];
  return (
    <div class="experiment">
      <div class="sliders">
        <div class="section-head">
          <h2>Sample ratings</h2>
          <button class="text-button" onClick={() => { setValues(initial); setFocus(0); }}>
            Reset
          </button>
        </div>
        {sample.map((title, index) => (
          <div class="sample-film" key={title.id}>
            <div>
              <strong>{title.name}</strong>
              <small>{title.year}</small>
            </div>
            <div class="star-strip" role="radiogroup" aria-label={title.name}>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} class={n <= values[index] ? "lit" : ""}>
                  <input
                    type="radio"
                    name={title.id}
                    checked={values[index] === n}
                    aria-label={`${n} out of 5`}
                    onChange={() => {
                      setValues(values.map((value, i) => i === index ? n : value));
                      setFocus(0);
                    }}
                  />
                  <span aria-hidden="true">★</span>
                </label>
              ))}
            </div>
          </div>
        ))}
        <p class="lab-note">This sandbox uses a separate profile. Your diary stays private.</p>
      </div>
      <div class="reranked">
        <h2>Live ranking</h2>
        <div aria-live="polite">
          {picks.map(({ title, score }, index) => (
            <button
              key={title.id}
              class="ranking"
              onClick={() => setFocus(index)}
              aria-pressed={pick.title.id === title.id}
            >
              <span>{index + 1}</span>
              <strong>{title.name}</strong>
              <span class="rank-line" aria-hidden="true">
                <i style={{ width: `${100 * score / picks[0].score}%` }} />
              </span>
              <span>{fixed(score)}</span>
            </button>
          ))}
          {pick ? (
            <div class="breakdown">
              <strong>{pick.title.name}</strong>
              <p>{explain(pick)}</p>
              <dl>
                <div><dt>Rating patterns</dt><dd>{fixed(pick.collaborative)}</dd></div>
                <div><dt>Themes</dt><dd>{fixed(pick.content)}</dd></div>
                <div><dt>Score</dt><dd>{fixed(pick.score)}</dd></div>
              </dl>
            </div>
          ) : (
            <p class="lab-note">Give a film four or five stars to create a positive signal.</p>
          )}
        </div>
        {pick && <p class="lab-note">Select a title to inspect its score. Higher scores rank first.</p>}
      </div>
    </div>
  );
}

function Benchmark() {
  const [quiz, setQuiz] = useState(false);
  const results = quiz ? report.quiz : report.test;
  const delta = results.hybridMinusPopularity;
  const best = Math.max(...rows.map((key) => results.models[key].ndcg));
  return (
    <section class="benchmark">
      <div class="section-head">
        <h2>Offline evaluation</h2>
        <div class="switcher" role="group" aria-label="Evaluation cohort">
          <button aria-pressed={!quiz} onClick={() => setQuiz(false)}>Returning viewers</button>
          <button aria-pressed={quiz} onClick={() => setQuiz(true)}>Quiz simulation</button>
        </div>
      </div>
      <p class="intro">
        {quiz
          ? `For ${count(results.users)} viewers new to this film pool, we revealed their ratings on up to nine quiz films and ranked the rest. The median profile had three ratings.`
          : `We used ratings before 2022 to rank films for ${count(results.users)} returning viewers. We then checked which films they rated four or five stars in 2022–23.`}
      </p>
      <table class="scores">
        <thead>
          <tr><th>Model</th><th>NDCG@10</th><th>Recall@10</th><th>Coverage</th></tr>
        </thead>
        <tbody>
          {rows.map((key) => {
            const row = results.models[key];
            return (
              <tr key={key}>
                <th scope="row">{labels[key]}</th>
                <td>
                  <span class="metric-bar" aria-hidden="true"><i style={{ width: `${100 * row.ndcg / best}%` }} /></span>
                  {fixed(row.ndcg)}
                </td>
                <td>{(100 * row.recall).toFixed(2)}%</td>
                <td>{(100 * row.coverage).toFixed(1)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="lab-note">
        NDCG rewards relevant films near the top. Recall measures the share of liked films in the top ten.
        Coverage counts the share of the {report.items} films recommended at least once.
      </p>
      <p>
        The hybrid gained <strong>{fixed(delta.mean)} NDCG@10</strong> over popularity
        {" "}(95% paired bootstrap interval {fixed(delta.low)} to {fixed(delta.high)}).
        {quiz
          ? " This is a masked-profile experiment. Rating order within the test window is ignored."
          : " The difference from EASE alone was inconclusive. Themes also let us rank series and new titles outside the training pool."}
      </p>
    </section>
  );
}

export function Lab() {
  const { model, retry } = useModel();
  return (
    <section class="lab">
      <a href="#" class="back-link">← Back to the diary</a>
      <h1>Model <em>lab</em></h1>
      <p class="intro">
        Change a star rating to see how a hybrid recommender combines patterns from
        MovieLens with 32 themes from Wikidata.
      </p>
      {model ? <Experiment model={model} /> : model === null ? (
        <p role="status">Model unavailable. <button onClick={retry}>Retry</button></p>
      ) : <p role="status">Loading model…</p>}
      <Benchmark />
      <div class="lab-links">
        <a href="https://github.com/dormyu/moviathorium/blob/main/docs/model-card.md">Model card ↗</a>
        <a href="https://github.com/dormyu/moviathorium/tree/main/ml">Training code ↗</a>
        <a href="https://files.grouplens.org/datasets/movielens/ml-32m-README.html">MovieLens data terms ↗</a>
      </div>
    </section>
  );
}
