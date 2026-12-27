"""Collect laboratory scope from the public BIS LIMS search. No contact people, phones or emails are kept.

One request at a time with a pause. Progress is cached so an interrupted run can continue.
"""
import argparse
import html
import json
import re
import time
from datetime import date, datetime
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode

from listings import ROOT, DATA, digest, read_once

BASE = "https://lims.bis.gov.in/home/"
CACHE = ROOT / ".local" / "labs-cache.json"
PAUSE = 1.5
STATES = """Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|Karnataka|Kerala|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal|Andaman and Nicobar Islands|Chandigarh|Dadra and Nagar Haveli and Daman and Diu|Delhi|Jammu and Kashmir|Ladakh|Lakshadweep|Puducherry""".split("|")


def clean(fragment):
    text = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<!--.*?-->", " ", fragment, flags=re.S)))
    return " ".join(text.replace("\u00a0", " ").replace("\ufffd", "-").split())


def segments(page):
    """LIMS markup is not well formed, so split on row identifiers instead of building a tree."""
    page = re.sub(r"<!--.*?-->", " ", page, flags=re.S)
    parts = re.split(r'<tr id="tr_\d+"\s*>', page)[1:]
    return parts


def total(page):
    found = re.search(r"(\d+)\s+Results?\b", page)
    if not found:
        raise ValueError("Unexpected LIMS page")
    return int(found.group(1))


def day(text):
    try:
        return datetime.strptime(text.strip(), "%d %b, %Y").date().isoformat()
    except ValueError:
        return None


def designation(text):
    """Return number, part, section and edition as LIMS prints them, or nothing when unclear."""
    match = re.match(r"IS\s*(?:/\s*(?:IEC|ISO)(?:\s*/\s*(?:IEC|ISO))?)?\s*[:-]?\s*(\d{2,6})\b(.*)$", text, flags=re.I)
    if not match:
        return None
    rest = match.group(2)
    part = re.search(r"part\s*[-:]?\s*(\d+)", rest, flags=re.I)
    section = re.search(r"sec(?:tion)?\s*[-:.]?\s*(\d+)", rest, flags=re.I)
    year = re.search(r"\(\s*((?:19|20)\d{2})(?:\.0)?\s*\)\s*$", rest)
    return (match.group(1), part and part.group(1), section and section.group(1), year and year.group(1))


def test_name(text):
    """Split a LIMS line such as "6.7(Peripheral Vision)" and drop anything longer than a short label."""
    match = re.match(r"((?:Annex\s+)?[A-Z]?[\d.]*\d(?:\s*\([a-z0-9]{1,3}\))?)\s*[-,:]?\s*\((.{3,60})\)$", text)
    if not match:
        return None
    return [match.group(1).replace(" ", ""), match.group(2).strip()]


def scope_rows(page):
    rows = []
    for part in segments(page):
        cells = [clean(c) for c in re.split(r"<td\b[^>]*>", part.split('<div class="modal')[0])[1:]]
        if len(cells) < 7:
            raise ValueError("Unexpected LIMS row")
        tail = [clean(c) for c in re.split(r"<td\b[^>]*>", part.rsplit("</table>", 1)[-1])[1:]]
        tests = re.search(r'<table id="assign_audit_list_table".*?<tbody>(.*)</table>', part, flags=re.S)
        lines = [[clean(c) for c in re.split(r"<td\b[^>]*>", tr)[1:]]
                 for tr in re.split(r"<tr\b[^>]*>", tests.group(1))[1:]] if tests else []
        charge = re.match(r"\s*([\d,]+)", cells[6])
        code = cells[2] if re.fullmatch(r"\d{5,9}", cells[2]) else None
        rows.append({"name": cells[1], "code": code, "listed": cells[3],
                     "charge": int(charge.group(1).replace(",", "")) if charge else None,
                     "tests": len(lines),
                     "lines": [n for n in (test_name(x[0]) for x in lines if x) if n][:80],
                     "exclusions": sum(1 for x in lines if len(x) > 1 and x[1] not in {"", "-", "--", "NA", "Nil"}),
                     "until": day(tail[0]) if tail else None})
    return rows


def directory_rows(page):
    rows = []
    for part in segments(page):
        cells = [clean(c) for c in re.split(r"<td\b[^>]*>", part)[1:]]
        if len(cells) < 7:
            raise ValueError("Unexpected directory row")
        # Address layout ends with town, district, state, country. Keep the area only.
        place = [p.strip() for p in cells[3].split(",") if p.strip()]
        state = next((s for p in reversed(place) for s in STATES if p.lower() == s.lower()), None)
        index = max((i for i, p in enumerate(place) if state and p.lower() == state.lower()), default=0)
        district = place[index - 1] if index > 0 else None
        town = place[index - 2] if index > 1 else None
        rows.append({"code": cells[1] if re.fullmatch(r"\d{5,9}", cells[1]) else None, "name": cells[2],
                     "town": town, "district": district, "state": state,
                     "until": next((d for d in (day(c) for c in cells[6:9]) if d), None)})
    return rows


def get(path, query):
    failures = 0
    while True:
        try:
            page = read_once(BASE + path + "?" + urlencode(query), limit=40_000_000, timeout=60).decode("utf-8", "replace")
            time.sleep(PAUSE)
            # An overloaded LIMS can send its error page with a 200 status.
            total(page)
            return page
        except (HTTPError, URLError, TimeoutError, ConnectionError, ValueError):
            failures += 1
            if failures == 6:
                raise
            time.sleep(10 * failures)


def paged(path, query, parse, cap=12):
    page = get(path, query)
    expected, rows, number = total(page), parse(page), 1
    while len(rows) < expected and number < cap:
        number += 1
        more = parse(get(path, {**query, "page": number}))
        if not more:
            break
        rows += more
    return {"total": expected, "rows": rows}


def save(cache, target=CACHE):
    target.parent.mkdir(exist_ok=True)
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf8")
    temporary.replace(target)


def load():
    """Merge the files written by separate workers."""
    merged = {"directory": {}, "scope": {}}
    for path in sorted(CACHE.parent.glob("labs-cache*.json")):
        data = json.loads(path.read_text(encoding="utf8"))
        merged["directory"].update(data["directory"])
        # Entries saved before test names were kept are collected again.
        merged["scope"].update({key: found for key, found in data["scope"].items()
                                if all("lines" in row for row in found["rows"])})
    return merged


def split(code):
    number = re.search(r"\d+", code).group()
    part = re.search(r"Part (\d+)", code)
    section = re.search(r"Sec (\d+)", code)
    return number, part.group(1) if part else "", section.group(1) if section else ""


def collect(codes, worker=0, workers=1):
    """At most two workers. LIMS is a shared public service."""
    if not 0 <= worker < workers <= 2:
        raise ValueError("Use one or two workers")
    target = CACHE.with_name(f"labs-cache-{worker}.json") if workers > 1 else CACHE
    cache = load()
    lists = {"osl": ("search_labs/", {"lab_type": "osl"}), "bis": ("search_labs/", {"lab_type": "bis"}),
             "government": ("search_labs/", {"lab_type": "government"}),
             "suspended": ("suspended_labs/", {}), "derecognized": ("derecognized_labs/", {})}
    for name, (path, query) in lists.items():
        if name not in cache["directory"]:
            cache["directory"][name] = {**paged(path, query, directory_rows), "checked": date.today().isoformat()}
            save(cache, target)
            print(name, len(cache["directory"][name]["rows"]), "of", cache["directory"][name]["total"], flush=True)
    keys = sorted({split(code) for code in codes}, key=lambda k: (int(k[0]), k[1], k[2]))
    for index, (number, part, section) in enumerate(keys):
        if index % workers != worker:
            continue
        key = "/".join((number, part, section))
        if key in cache["scope"]:
            continue
        query = {"is_number__doc_no": number}
        if part:
            query["is_number__part"] = part
        if section:
            query["is_number__section"] = section
        cache["scope"][key] = {**paged("search_is_number/", query, scope_rows), "checked": date.today().isoformat()}
        save(cache, target)
        print(index + 1, "/", len(keys), key, len(cache["scope"][key]["rows"]), "of", cache["scope"][key]["total"], flush=True)


def usable_test(name):
    """Keep plain test names. LIMS entries often carry IS numbers or notes."""
    return bool(re.fullmatch(r"[A-Za-z][A-Za-z ,()'&/-]{3,48}", name)) and not re.search(
        r"\bIS\b|\bpart\b|general|clause|annex|marking|sampling|note|table|requirement|^tests?$|^scope$", name, flags=re.I)


def export(version, cache, today=None):
    """Join scope rows with the directory. Drop expired, suspended and derecognised laboratories."""
    today = today or date.today().isoformat()
    blocked, places = set(), {}
    fold = lambda name: re.sub(r"[^a-z0-9]", "", re.sub(r"\(.*?\)", "", name.lower()))
    for kind in ("suspended", "derecognized"):
        blocked |= {row["code"] for row in cache["directory"][kind]["rows"] if row["code"]}
    for kind, label in (("government", "government"), ("bis", "bis"), ("osl", "recognised")):
        for row in cache["directory"][kind]["rows"]:
            for name in filter(None, (row["code"], fold(row["name"]))):
                places[name] = (label, row)
    labs, index, scope, skipped = [], {}, {}, 0
    for key, found in sorted(cache["scope"].items()):
        rows, names = [], {}
        for row in found["rows"]:
            stopped = re.search(r"suspend|derecogni", row["name"], flags=re.I)
            if stopped or row["code"] in blocked or (row["until"] and row["until"] < today):
                skipped += 1
                continue
            kind, place = places.get(row["code"]) or places.get(fold(row["name"])) or ("recognised", {})
            if place.get("until") and place["until"] < today:
                skipped += 1
                continue
            name = " ".join(row["name"].split())[:200]
            identity = row["code"] or fold(name)
            if identity not in index:
                index[identity] = len(labs)
                tidy = lambda value: value.title() if value and (value.isupper() or value.islower()) else value
                labs.append({"name": name, "code": row["code"], "town": tidy(place.get("town")),
                             "state": place.get("state"), "kind": kind})
            for test in {t for _, t in row["lines"] if usable_test(t)}:
                names[test] = names.get(test, 0) + 1
            rows.append([index[identity], row["listed"][:120], row["tests"], row["exclusions"], row["charge"], row["until"]])
        common, seen = [], set()
        for test, _ in sorted(names.items(), key=lambda item: (-item[1], item[0].lower())):
            if test.lower() not in seen:
                seen.add(test.lower())
                common.append(test)
        scope[key] = {"tests": common[:12], "rows": rows}
    dates = [found["checked"] for found in cache["scope"].values()]
    return {"version": version, "checked": min(dates), "labs": labs, "scope": scope}, skipped


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--codes", help="JSON list of designations. Defaults to the product labels.")
    parser.add_argument("--worker", type=int, default=0)
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument("--export", type=int, help="Write the collected data as this release version")
    options = parser.parse_args()
    if options.codes:
        wanted = json.loads(open(options.codes, encoding="utf8").read())
    else:
        wanted = [r["designation"] for r in json.loads((DATA / "labels.json").read_text(encoding="utf8"))]
    if options.export:
        cache = load()
        missing = {"/".join(split(code)) for code in wanted} - cache["scope"].keys()
        data, skipped = export(options.export, cache)
        target = DATA / "labs.json"
        target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
        print("Standards", len(data["scope"]), "labs", len(data["labs"]), "rows",
              sum(len(s["rows"]) for s in data["scope"].values()), "left out", skipped, "not collected", len(missing))
    else:
        collect(wanted, options.worker, options.workers)
