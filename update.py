#!/usr/bin/env python3
"""Daily discovery. Standard library only, no API keys."""
import json, os, time, datetime as dt, urllib.parse, urllib.request

UA = "CineverseBot/1.0 (https://github.com/%s)" % os.getenv("GITHUB_REPOSITORY", "local/cineverse")
NOW = dt.datetime.now(dt.timezone.utc)
TODAY, STAMP = NOW.date(), NOW.isoformat(timespec="seconds")
LOG = []

def load(path, default):
    try:
        with open(path, encoding="utf-8") as f: return json.load(f)
    except (OSError, ValueError): return default

def save(path, data):
    with open(path, "w", encoding="utf-8") as f: json.dump(data, f, ensure_ascii=False, indent=1)

def get(url):
    for attempt in range(3):
        try:
            time.sleep(2)  # be polite to free services
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=90) as r: return json.load(r)
        except Exception:
            if attempt == 2: raise
            time.sleep(15)

def sparql(q):
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"})
    return [{k: v["value"] for k, v in row.items()} for row in get(url)["results"]["bindings"]]

def qid(uri): return uri.rsplit("/", 1)[-1]

def find(extra):
    start, end = TODAY - dt.timedelta(days=150), TODAY + dt.timedelta(days=365)
    rows = sparql(f'''SELECT ?f (MIN(?d) AS ?date) WHERE {{
      ?f wdt:P31 wd:Q11424; p:P577/psv:P577 ?v. {extra}
      ?v wikibase:timeValue ?d; wikibase:timePrecision 11.
      FILTER(?d >= "{start}T00:00:00Z"^^xsd:dateTime && ?d <= "{end}T00:00:00Z"^^xsd:dateTime)
      FILTER NOT EXISTS {{ ?f wdt:P577 ?old. FILTER(?old < "{start}T00:00:00Z"^^xsd:dateTime) }}
    }} GROUP BY ?f ORDER BY DESC(?date) LIMIT 250''')
    return {qid(r["f"]): r["date"][:10] for r in rows}

def details(ids):
    fields = {"genre": "P136", "director": "P57", "cast": "P161", "country": "P495", "language": "P364"}
    opts = "".join(f'OPTIONAL{{?f wdt:{p}/rdfs:label ?{n}0 FILTER(LANG(?{n}0)="en")}}' for n, p in fields.items())
    cols = " ".join(f'(GROUP_CONCAT(DISTINCT ?{n}0;separator="|") AS ?{n})' for n in fields)
    values = " ".join("wd:" + i for i in ids)
    return sparql(f'''SELECT ?f ?title (SAMPLE(?d0) AS ?description) (SAMPLE(?p0) AS ?poster)
      (SAMPLE(?a0) AS ?article) {cols} WHERE {{ VALUES ?f {{{values}}}
      ?f rdfs:label ?title FILTER(LANG(?title)="en")
      OPTIONAL{{?f schema:description ?d0 FILTER(LANG(?d0)="en")}}
      OPTIONAL{{?f wdt:P3383 ?p0}}
      OPTIONAL{{?a0 schema:about ?f; schema:isPartOf <https://en.wikipedia.org/>}}
      {opts} }} GROUP BY ?f ?title''')

def discover(cfg, old):
    movies = {m["id"]: m for m in old}
    queries = {"hollywood": "?f wdt:P495 wd:Q30.",
               "bollywood": "?f wdt:P495 wd:Q668; wdt:P364 wd:Q1568.",
               "pakistani": "?f wdt:P495 wd:Q843.",
               "international": "FILTER NOT EXISTS{?f wdt:P495 wd:Q30} FILTER NOT EXISTS{?f wdt:P495 wd:Q843}"}
    for cat, extra in queries.items():
        if not cfg["categories"].get(cat): continue
        try:
            found = find(extra)
            ids = list(found)
            for i in range(0, len(ids), 60):
                for r in details(ids[i:i+60]):
                    key = qid(r.pop("f"))  # Wikidata ID = duplicate detection
                    m = movies.get(key, {"id": key, "category": cat, "added": STAMP})
                    if cat != "international": m["category"] = cat
                    for f in ("genre", "director", "cast", "country", "language"):
                        r[f] = [x for x in r.get(f, "").split("|") if x]
                    m.update({k: v for k, v in r.items() if v})  # never overwrite with empty
                    m.update(date=found[key], year=int(found[key][:4]), lastUpdated=STAMP,
                             sourceUrl=r.get("article") or "https://www.wikidata.org/wiki/" + key)
                    movies[key] = m
            LOG.append({"source": "Wikidata " + cat, "ok": True, "count": len(found)})
        except Exception as e:
            LOG.append({"source": "Wikidata " + cat, "ok": False, "error": str(e)[:200]})
    return sorted(movies.values(), key=lambda m: m["date"], reverse=True)[:3000]

def archive_file(ident):
    meta = get("https://archive.org/metadata/" + urllib.parse.quote(ident))
    if meta.get("is_dark") or meta.get("metadata", {}).get("access-restricted-item"): return None
    mp4 = [f for f in meta.get("files", []) if f["name"].lower().endswith(".mp4") and not f.get("private")]
    if not mp4: return None
    best = max(mp4, key=lambda f: int(f.get("size", 0)))
    return f"https://archive.org/download/{urllib.parse.quote(ident)}/{urllib.parse.quote(best['name'])}"

def free_movies(cfg, old):
    """Verified = Wikidata marks it public domain AND US film from before the 95-year cutoff
    AND it links an Internet Archive file. Or the owner added it to manualApproved."""
    try:
        rows = sparql(f'''SELECT ?f ?title ?ia (MIN(?d) AS ?date) WHERE {{
          ?f wdt:P31/wdt:P279* wd:Q11424; wdt:P724 ?ia; wdt:P6216 wd:Q19652; wdt:P495 wd:Q30; wdt:P577 ?d.
          ?f rdfs:label ?title FILTER(LANG(?title)="en") }}
          GROUP BY ?f ?title ?ia HAVING(YEAR(MIN(?d)) < {TODAY.year - 95}) LIMIT 300''')
        items = [{"id": qid(r["f"]), "title": r["title"], "ia": r["ia"], "year": int(r["date"][:4]),
                  "license": "Public domain (US)",
                  "notes": "Automatic: Wikidata public-domain statement and release before US cutoff"} for r in rows]
        items += cfg.get("manualApproved", [])  # {id,title,year,ia,license,notes}
        cache = {m["ia"]: m for m in old}
        out, checked = {}, 0
        for m in items:
            have = cache.get(m["ia"])
            url = have and have.get("streamingUrl")
            if not url and checked < 40:  # fills in gradually over several days
                checked += 1
                try: url = archive_file(m["ia"])
                except Exception: url = None
            if url:
                page = "https://archive.org/details/" + urllib.parse.quote(m["ia"])
                out[m["id"]] = {**m, "category": "free", "streamingUrl": url, "sourceUrl": page,
                    "poster": "https://archive.org/services/img/" + urllib.parse.quote(m["ia"]),
                    "copyrightStatus": m["license"], "verified": True, "lastUpdated": STAMP}
        LOG.append({"source": "Free legal movies", "ok": True, "count": len(out)})
        return list(out.values())
    except Exception as e:
        LOG.append({"source": "Free legal movies", "ok": False, "error": str(e)[:200]})
        return old

def main():
    cfg = load("sources.json", None)
    if cfg is None: raise SystemExit("sources.json is missing or invalid")
    movies, free = load("data/movies.json", []), load("data/free.json", [])
    if cfg.get("wikidata"): movies = discover(cfg, movies)
    if cfg.get("internetArchive"): free = free_movies(cfg, free)
    block = set(cfg.get("blocklist", []))
    movies = [m for m in movies if m["id"] not in block]
    free = [m for m in free if m["id"] not in block]
    save("data/movies.json", movies); save("data/free.json", free)
    save("data/status.json", {"lastRun": STAMP, "total": len(movies), "free": len(free), "sources": LOG})
    print(json.dumps(LOG, indent=1))
    if LOG and not any(x["ok"] for x in LOG): raise SystemExit("All sources failed")

if __name__ == "__main__": main()
