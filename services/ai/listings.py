"""Read only the four public BIS product indexes. Never crawl linked documents."""
import argparse
import base64
import re
from datetime import datetime, timezone
import hashlib
import json
import ssl
import time
from urllib.error import HTTPError, URLError
from pathlib import Path
from urllib.request import build_opener, HTTPRedirectHandler, HTTPSHandler

import truststore
from bs4 import BeautifulSoup
from weights import MODEL_ID

BASE = "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/"
URLS = {"I": BASE + "scheme-1/?lang=en",
        "II": BASE + "scheme-ii-registration-scheme/?lang=en",
        "IV": BASE + "scheme-4/?lang=en",
        "X": "https://www.bis.gov.in/products-under-compulsory-certification-scheme-x/?lang=en"}
# Cells that identify a product, before the order text. The order itself is recorded separately.
WIDTHS = {"I": 3, "II": 4, "IV": 3, "X": 5}
ROOT = Path(__file__).resolve().parents[2]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def parse(page):
    return [cells for cells, _ in parse_orders(page, 99)]


def parse_orders(page, column, first=False):
    """Pair each row with its order text. BIS spans one order cell across several products."""
    rows = []
    for table in BeautifulSoup(page, "html.parser").select("table")[:1 if first else None]:
        order, left = None, 0
        for tr in table.select("tr"):
            tags = tr.find_all(["th", "td"], recursive=False)
            cells = [" ".join(td.get_text(" ", strip=True).split()) for td in tags]
            if not cells:
                continue
            if len(cells) == 1:
                left = 0
            elif len(cells) > column:
                order = cells[column]
                span = str(tags[column].get("rowspan") or 1)
                left = int(span) if span.isdigit() else 1
            rows.append((cells, order if left > 0 else None))
            left -= 1
    return rows


MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
REFERENCE = re.compile(r"\b(S\.?\s?O\.?|G\.?\s?S\.?\s?R\.?|(?<=\s)No\.)\s*(?:No\.?\s*)?(\d{1,5})\s*\(?\s*E\s*\)", re.I)
DATED = re.compile(r"(\d{1,2})\s*(?:st|nd|rd|th)?\s*[-./ ]\s*(\d{1,2}|[A-Za-z]{3,9})\.?\s*[-./, ]\s*(\d{4})")


def notice(text):
    """Reduce an order cell to its title, gazette references and warnings. No order text is kept."""
    text = " ".join((text or "").replace("\u2013", "-").replace("\u2014", "-").split())
    found = []
    marks = list(REFERENCE.finditer(text))
    for index, mark in enumerate(marks):
        end = marks[index+1].start() if index+1 < len(marks) else len(text)
        when = DATED.search(text[mark.end():min(end, mark.end()+45)])
        issued = None
        if when:
            month = when.group(2)
            number = int(month) if month.isdigit() else next(
                (i+1 for i, m in enumerate(MONTHS) if month.lower().startswith(m)), 0)
            try:
                issued = datetime(int(when.group(3)), number, int(when.group(1))).date().isoformat()
            except ValueError:
                pass
        kind = {"G": "G.S.R.", "N": "No."}.get(mark.group(1)[0].upper(), "S.O.")
        item = {"ref": f"{kind} {mark.group(2)}(E)", "date": issued}
        if item["ref"] not in [f["ref"] for f in found]:
            found.append(item)
    if not found:
        return None
    lead = re.sub(r"^\s*\d{1,3}\s*\.\s*", "", text[:marks[0].start()]).strip(" .,")
    title = re.match(r"([A-Z0-9].{8,170}?\border\s*,?\s*(?:19|20)\d{2})", lead, flags=re.I)
    name = re.sub(r"\s+([,)])", r"\1", title.group(1)).replace(")Order", ") Order") if title else None
    if name and re.search("dated|^amendment", name, flags=re.I):
        name = None
    later = [f for f in found[1:] if f["date"]]
    latest = max(later, key=lambda f: f["date"]) if later else None
    if latest and found[0]["date"] and latest["date"] <= found[0]["date"]:
        latest = None
    flags = [name for name, pattern in (("superseded", "supersed"), ("rescinded", "rescind"),
             ("extended", "exten[st]ion|defer"), ("exempted", "exemption")) if re.search(pattern, text, re.I)]
    return {"title": name, "first": found[0], "latest": latest, "more": len(found) - 1, "flags": flags}


def scheme_x(rows):
    """Number the switchgear groups 1 to 8. Several ratings share one group."""
    return [([match.group(1), *cells[1:]], order) for cells, order in rows
            if (match := re.match(r"(\d)\.", cells[0]))]


def fetch_html(url, kind="text/html"):
    """One retry for a transient failure. Never retry drift or follow a redirect."""
    for attempt in range(2):
        try:
            return read_once(url, kind=kind)
        except HTTPError as exc:
            if exc.code not in {502, 503, 504} or attempt:
                raise
        except (TimeoutError, ConnectionError, URLError) as exc:
            if attempt or isinstance(getattr(exc, "reason", None), ssl.SSLError):
                raise
        time.sleep(2)


def read_once(url, limit=5_000_000, timeout=30, kind="text/html"):
    context = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    client = build_opener(NoRedirect(), HTTPSHandler(context=context))
    with client.open(url, timeout=timeout) as response:
        page = response.read(limit + 1)
        if len(page) > limit or response.headers.get_content_type() != kind:
            raise ValueError("Unexpected listing format")
    return page


def fetch(scheme):
    page = fetch_html(URLS[scheme])
    # Later tables on these pages repeat the list, and for Scheme X hold a rescinded regulation.
    pairs = parse_orders(page, WIDTHS[scheme], first=scheme != "II")
    if scheme == "X":
        pairs = scheme_x(pairs)
    if len(pairs) < {"I": 600, "II": 60, "IV": 3, "X": 28}[scheme]:
        raise ValueError("Incomplete BIS table")
    return {"sha256": hashlib.sha256(page).hexdigest(), "rows": [row for row, _ in pairs], "pairs": pairs,
            "text": BeautifulSoup(page, "html.parser").get_text(" ")}


DATA = ROOT / "apps" / "api" / "data"


def key(code):
    code = re.sub(r"\s*/\s*ISO\s*\d.*$|\(ISO.*$|\s+I(?:SO|EC)\s\d.*$", "", code)
    return re.findall(r"\d+", code), "IEC" in code, bool(re.search(r"IS\s*/\s*ISO", code)), "Part" in code, "Sec" in code


# Rows whose IS number is printed irregularly. Each was compared by hand with the BIS page.
REVIEWED = {
    "I22": "IS 15111 (Part 1 & 2)",
    "I178": "IS 8510 (Part II): 1977",
    "I179": "IS 8510 (PartIII): 1977",
    "I518": "IS 2141:20005",
    "I627": "IS 12933 (Part 1): 2003 IS 12933 (Part 2): 2003",
    "I630": "IS 302-2-76:1999",
    "II5": "IS 302-2-25",
    "II13": "IS 302-2:26",
    "II62": "IS 60669-2-1: 2008",
}


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def check_row(entry, rows):
    scheme = entry["scheme"]
    width = WIDTHS[scheme]
    listed = REVIEWED.get(scheme + str(entry["row"]))
    def named(row):
        if scheme == "IV":
            return entry["designation"].replace(" ", "") in row[2].replace(" ", "")
        return row[1] == listed if listed else key(row[1]) == key(entry["designation"])
    matches = {tuple(re.sub("[–—]", "-", cell) for cell in row[:width]) for row in rows
               if len(row) >= min(width, 3) and row[0].rstrip(".") == str(entry["row"]) and named(row)}
    # Scheme X splits one standard into several ratings. The proof covers all of them.
    if not matches or (len(matches) != 1 and scheme != "X"):
        raise ValueError(f"Missing or conflicting listing: {scheme} {entry['row']} {entry['designation']}")
    if any(re.search("withdrawn|de.notified|rescinded", " ".join(row), flags=re.I) for row in matches):
        raise ValueError("Review withdrawn entry")
    return digest(matches.pop() if len(matches) == 1 else sorted(matches))


def row_notice(entry, pairs):
    texts = [order for row, order in pairs if row[0].rstrip(".") == str(entry["row"]) and order]
    if entry["scheme"] in {"I", "II", "IV"}:
        texts = texts[:1]
    return notice(" ".join(texts))


CHANGES = "https://www.bis.gov.in/upcoming-qcos-notified-and-due-for-implementation/?lang=en"


def check_changes(data, listed, machinery, upcoming):
    """Compare every ended or upcoming order with the BIS pages. Stop on any difference."""
    ended = " ".join(" ".join(row) + " " + (order or "") for row, order in listed if not row[0][:1].isdigit())
    squash = lambda text: re.sub(r"\s+", "", text)
    for entry in data["ended"]:
        page = squash(ended if entry["source"] == "endedOrders" else machinery)
        number = re.search(r"\d+", entry["designation"]).group()
        reference = re.search(r"\d+", entry["ref"]).group()
        if (entry["source"] == "endedOrders" and number not in page) or not re.search(
                r"(?:Rescind|Withdraw).{10,260}S\.O\.\s*" + reference + r"\(E\)", page, flags=re.I):
            raise ValueError("Ended order changed: " + entry["en"])
    rows = {row[0]: row for row in upcoming if row[0].isdigit() and len(row) == 5}
    if set(rows) != {str(u["row"]) for u in data["upcoming"]}:
        raise ValueError("Upcoming orders changed")
    for entry in data["upcoming"]:
        row = rows[str(entry["row"])]
        when = datetime.strptime(row[4].replace(",", ""), "%d %B %Y").date().isoformat()
        if when != entry["date"] or re.findall(r"\d+", row[3])[0] != re.findall(r"\d+", entry["designation"])[0]:
            raise ValueError("Upcoming order changed: " + entry["en"])


def compile_release(args):
    labels = json.loads((DATA / "labels.json").read_text(encoding="utf8"))
    tables = {k: fetch(k) for k in URLS}
    data = json.loads((DATA / "changes.json").read_text(encoding="utf8"))
    check_changes(data, tables["I"]["pairs"], tables["X"]["text"], parse(fetch_html(CHANGES)))
    print("Orders checked", len(data["upcoming"]), "upcoming", len(data["ended"]), "ended")
    proofs = {r["scheme"] + str(r["row"]): check_row(r, tables[r["scheme"]]["rows"]) for r in labels}
    if len(proofs) != len(labels):
        raise ValueError("Duplicate row")
    notices = {r["scheme"] + str(r["row"]): row_notice(r, tables[r["scheme"]]["pairs"]) for r in labels}
    old_file = DATA / "release.json"
    previous = json.loads(old_file.read_text(encoding="utf8")) if old_file.is_file() else {}
    changes = sorted(k for k in proofs.keys() | previous.get("proofs", {}).keys()
                     if proofs.get(k) != previous.get("proofs", {}).get(k)
                     or notices.get(k) != previous.get("notices", {}).get(k))
    if not args.candidate:
        print("Rows checked", len(labels), "changes", changes)
        if changes or digest(labels) != previous.get("labelsHash"):
            raise SystemExit("Listing or labels changed. Review a candidate offline.")
        return
    from encoder import Encoder
    model = Encoder()
    texts = [r["en"] + ". " + r["hi"] + ". " + r["aliases"] for r in labels]
    vectors = [base64.b64encode(v.tobytes()).decode() for i in range(0, len(texts), 8)
               for v in model.encode(texts[i:i+8], prefix="passage")]
    data = {"checked": datetime.now(timezone.utc).date().isoformat(),
            "version": args.candidate, "model": MODEL_ID, "labelsHash": digest(labels),
            "pages": {k: v["sha256"] for k, v in tables.items()},
            "proofs": proofs, "notices": notices, "vectors": vectors}
    target = ROOT / ".local" / "candidate.json"
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print("Review before release:", target, len(vectors), "rows", len(changes), "changed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", type=int)

    compile_release(parser.parse_args())
