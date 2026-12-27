"""Validate public navigation evidence, index only project-authored guide prompts."""
import argparse
import base64
import io
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import re
from bs4 import BeautifulSoup
from pypdf import PdfReader
from listings import DATA, ROOT, digest, fetch_html
from weights import MODEL_ID

PAGES = {
    "products": "https://www.bis.gov.in/product-certification/product-certification-faq/?lang=en",
    "registration": "https://www.crsbis.in/BIS/registration-page.do",
    "fmcs": "https://www.bis.gov.in/fmcs/certification-process/how-to-apply/?lang=en",
    "hallmark": "https://www.bis.gov.in/hallmarking-overview/hallmarking-faqs/hallmarking-faq/?lang=en",
    "overview": "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/?lang=en",
    "schemex": "https://www.bis.gov.in/scheme-x-certification/faq-scheme-x-certification/?lang=en",
    "coc": "https://www.bis.gov.in/wp-content/uploads/2021/03/Grant-of-CoC-Guidelines.pdf",
}
MARKERS = {"products": "q ", "schemex": "q"}


def page_text(url):
    if url.endswith(".pdf"):
        # Read for verification only. The text is never stored.
        reader = PdfReader(io.BytesIO(fetch_html(url, "application/pdf")))
        return normalized(" ".join(page.extract_text() for page in reader.pages))
    return normalized(BeautifulSoup(fetch_html(url), "html.parser").get_text(" ", strip=True))


def normalized(value):
    return " ".join(re.findall(r"\w+", value.casefold()))


def check(card, text):
    needle = normalized(card["check"])
    if needle not in text:
        raise ValueError("Evidence anchor missing for " + card["id"])
    if card["locator"].startswith("Q"):
        number = int(card["locator"][1:])
        marker = MARKERS.get(card["source"], "")
        pattern = rf"\b{marker}{number} (.*?)(?=\b{marker}{number+1} |$)"
        regions = re.findall(pattern, text)
        if not any(needle in part for part in regions):
            raise ValueError("Check exact question locator " + card["id"])
    # Store a fingerprint, never the copied text or HTML.
    anchor = text.index(needle)
    return digest(text[max(0, anchor-100):anchor+len(needle)+140])


def compile_guides(build):
    guides = json.loads((DATA/"guides.json").read_text(encoding="utf8"))
    with ThreadPoolExecutor(max_workers=3) as pool:
        pages = dict(zip(PAGES, pool.map(page_text, PAGES.values())))
    proofs = {}
    errors = []
    for card in guides:
        try:
            proofs[card["id"]] = check(card, pages[card["source"]])
        except ValueError as exc:
            errors.append(str(exc))
    if errors or len(proofs) != len(guides):
        raise ValueError(errors or "Duplicate ID")
    if not build:
        current = json.loads((DATA/"guide-index.json").read_text(encoding="utf8"))
        if (current["proofs"] != proofs or current["digest"] != digest(guides)
                or current["urls"] != PAGES):
            raise ValueError("Guide evidence changed. Review sources before rebuilding.")
        print("Verified", len(guides), "anchors on", len(pages), "official pages")
        return
    from encoder import Encoder
    model = Encoder()
    prompts = [c["en"] + ". " + c["hi"] + ". " + " ".join(c["phrases"]) for c in guides]
    vectors = [base64.b64encode(v.tobytes()).decode() for i in range(0,len(prompts),8)
               for v in model.encode(prompts[i:i+8],prefix="passage")]
    release = {"version": build, "model": MODEL_ID, "digest": digest(guides), "urls": PAGES,
               "checked": datetime.now(timezone.utc).date().isoformat(),
               "proofs": proofs, "vectors": dict(zip(proofs.keys(),vectors))}
    path = ROOT/".local"/"guide-candidate.json"
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(release, indent=2)+"\n", encoding="utf8")
    print("Review candidate", path, len(proofs), "verified anchors")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--candidate", type=int)
    compile_guides(cli.parse_args().candidate)
