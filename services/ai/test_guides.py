"""Offline integrity tests. Network evidence checks run separately."""
import base64
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import guides
import listings
from weights import MODEL_ID


class GuideEvidence(unittest.TestCase):
    def test_question_boundaries(self):
        card = {"source": "products", "id": "sites", "locator": "Q11", "check": "different premises"}
        text = guides.normalized("Q.11 different premises. Q.12 another question")
        self.assertEqual(len(guides.check(card, text)), 64)
        with self.assertRaises(ValueError):
            guides.check(card, "q 11 unrelated q 12 different premises")
        with self.assertRaises(ValueError):
            guides.check(card, "q 11 changed")

    def test_committed_release(self):
        data = json.loads((guides.DATA / "guides.json").read_text(encoding="utf8"))
        manifest = json.loads((guides.DATA / "guide-index.json").read_text(encoding="utf8"))
        self.assertEqual(manifest["digest"], listings.digest(data))
        self.assertEqual(manifest["urls"], guides.PAGES)
        self.assertEqual(manifest["model"], MODEL_ID)
        ids = {c["id"] for c in data}
        self.assertEqual(len(ids), len(data))
        for key in ("proofs", "vectors"):
            self.assertEqual(set(manifest[key]), ids)
        for value in manifest["vectors"].values():
            self.assertEqual(len(base64.b64decode(value, validate=True)), 384 * 4)

    @patch("listings.time.sleep")
    @patch("listings.read_once")
    def test_retry_network_only(self, read, sleep):
        url = listings.URLS["I"]
        read.side_effect = [TimeoutError(), b"page"]
        self.assertEqual(listings.fetch_html(url), b"page")
        sleep.assert_called_once()
        for exc in (ValueError("invalid HTML"), HTTPError(url, 302, "redirect", {}, None)):
            read.reset_mock()
            read.side_effect = exc
            with self.assertRaises(type(exc)):
                listings.fetch_html(url)
            read.assert_called_once_with(url, kind="text/html")
        self.assertIsNone(listings.NoRedirect().redirect_request())
