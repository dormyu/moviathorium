"""Refresh the reviewed film snapshot. Regular training uses the checked-in snapshot."""

import argparse
import json
import time
from itertools import batched
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from dataset import ROOT, WEB, popular_films, snapshot

QUERY = """
SELECT ?imdb ?item ?name (MIN(YEAR(?date)) AS ?year)
 (GROUP_CONCAT(DISTINCT ?directorName;separator="|") AS ?directors)
 (GROUP_CONCAT(DISTINCT ?genreName;separator="|") AS ?genres)
 (GROUP_CONCAT(DISTINCT ?subjectName;separator="|") AS ?subjects)
WHERE {
 VALUES ?imdb { %s }
 ?item wdt:P345 ?imdb; wdt:P577 ?date .
 OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en)="en") }
 OPTIONAL { ?item rdfs:label ?mul . FILTER(LANG(?mul)="mul") }
 BIND(COALESCE(?en, ?mul) AS ?name)
 ?item wdt:P57/rdfs:label ?directorName . FILTER(LANG(?directorName) IN ("en","mul"))
 OPTIONAL { ?item wdt:P136/rdfs:label ?genreName . FILTER(LANG(?genreName)="en") }
 OPTIONAL { ?item wdt:P921/rdfs:label ?subjectName . FILTER(LANG(?subjectName)="en") }
} GROUP BY ?imdb ?item ?name
"""


def lookup(batch):
    query = QUERY % " ".join(json.dumps(key) for key in batch)
    request = Request(
        "https://query.wikidata.org/sparql?" + urlencode({"query": query, "format": "json"}),
        headers={"User-Agent": "Moviathorium/0.2 (https://github.com/dormyu/moviathorium)"},
    )
    for attempt in range(4):
        try:
            time.sleep(2)
            with urlopen(request, timeout=70) as response:
                return json.load(response)["results"]["bindings"]
        except (URLError, TimeoutError):
            if attempt == 3:
                raise
            time.sleep(30 * (attempt + 1))


def labels(field: str) -> list[str]:
    return sorted(set(field.split("|")) - {""})


def write_json(path: Path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def refresh(imdb_ids: list[str]):
    existing = json.loads((WEB / "catalog.json").read_text(encoding="utf-8"))
    known = {title["id"] for title in existing["titles"]}
    movies = {}
    for batch in batched(imdb_ids, 24):
        for result in lookup(batch):
            row = {key: value["value"] for key, value in result.items()}
            qid = row["item"].split("/")[-1]
            # The original and the 2001 Redux cut both carry the original IMDb ID.
            if row["imdb"] == "tt0078788" and qid == "Q3620669":
                continue
            if row["imdb"] in movies:
                raise ValueError(f"Ambiguous match for {row['imdb']}")
            movies[row["imdb"]] = {
                "id": qid,
                "name": row["name"],
                "kind": "movie",
                "year": int(row["year"]),
                "credit": ", ".join(labels(row["directors"])),
                "genres": labels(row["genres"]),
                "subjects": labels(row["subjects"]),
            }
        print(f"Matched {len(movies)} of {len(imdb_ids)} films", flush=True)
    links = {movies[key]["id"]: key for key in imdb_ids if key in movies}
    if len(links) != len(imdb_ids):
        raise ValueError(
            f"Review missing or duplicate matches: {set(imdb_ids) - set(links.values())}"
        )
    extra = [movies[key] for qid, key in links.items() if qid not in known]
    write_json(ROOT / "ml" / "imdb.json", links)
    write_json(WEB / "films.json", extra)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    with snapshot(parser.parse_args().archive) as source:
        selected = popular_films(*source)
    refresh(selected)
