"""Read only the two public BIS indexes. Never crawl linked documents."""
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
URLS = {"I": BASE + "scheme-i-mark-scheme/?lang=en",
        "II": BASE + "scheme-ii-registration-scheme/?lang=en"}
ROOT = Path(__file__).resolve().parents[2]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def parse(page):
    rows = []
    for tr in BeautifulSoup(page, "html.parser").select("tr"):
        cells = [" ".join(td.get_text(" ", strip=True).split())
                 for td in tr.find_all(["th", "td"], recursive=False)]
        if cells:
            rows.append(cells)
    return rows


def fetch_html(url):
    """One retry for a transient failure. Never retry drift or follow a redirect."""
    for attempt in range(2):
        try:
            return read_once(url)
        except HTTPError as exc:
            if exc.code not in {502, 503, 504} or attempt:
                raise
        except (TimeoutError, ConnectionError, URLError) as exc:
            if attempt or isinstance(getattr(exc, "reason", None), ssl.SSLError):
                raise
        time.sleep(2)


def read_once(url):
    context = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    client = build_opener(NoRedirect(), HTTPSHandler(context=context))
    with client.open(url, timeout=30) as response:
        page = response.read(5_000_001)
        if len(page) > 5_000_000 or response.headers.get_content_type() != "text/html":
            raise ValueError("Unexpected listing format")
    return page


def fetch(scheme):
    page = fetch_html(URLS[scheme])
    rows = parse(page)
    if len(rows) < 30:
        raise ValueError("Incomplete BIS table")
    return {"sha256": hashlib.sha256(page).hexdigest(), "rows": rows}


DATA = ROOT / "apps" / "api" / "data"


def key(code):
    return re.findall(r"\d+", code), "IEC" in code, "Part" in code, "Sec" in code


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def check_row(entry, rows):
    scheme = entry["scheme"]
    width = 3 if scheme == "I" else 4
    matches = {tuple(re.sub("[–—]", "-", cell) for cell in row[:width]) for row in rows
               if len(row) >= width and row[0].rstrip(".") == str(entry["row"])
               and key(row[1]) == key(entry["designation"])}
    if len(matches) != 1:
        raise ValueError(f"Missing or conflicting listing: {scheme} {entry['row']} {entry['designation']}")
    row = matches.pop()
    if re.search("withdrawn|de.notified|rescinded", " ".join(row), flags=re.I):
        raise ValueError("Review withdrawn entry")
    return digest(row)


def compile_release(args):
    labels = json.loads((DATA / "labels.json").read_text(encoding="utf8"))
    tables = {k: fetch(k) for k in URLS}
    proofs = {r["scheme"] + str(r["row"]): check_row(r, tables[r["scheme"]]["rows"]) for r in labels}
    if len(proofs) != len(labels):
        raise ValueError("Duplicate row")
    old_file = DATA / "release.json"
    previous = json.loads(old_file.read_text(encoding="utf8")) if old_file.is_file() else {}
    changes = sorted(k for k in proofs.keys() | previous.get("proofs", {}).keys()
                     if proofs.get(k) != previous.get("proofs", {}).get(k))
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
            "proofs": proofs, "vectors": vectors}
    target = ROOT / ".local" / "candidate.json"
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print("Review before release:", target, len(vectors), "rows", len(changes), "changed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", type=int)

    compile_release(parser.parse_args())
