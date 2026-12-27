import base from "./catalog.json" with { type: "json" };
import films from "./films.json" with { type: "json" };
import type { Title } from "./diary";

export const titles = [...base.titles, ...films] as Title[];
export const quizFilms = base.quiz.map((id) => titles.find((title) => title.id === id)!);
