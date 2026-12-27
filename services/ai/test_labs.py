"""Offline tests for the LIMS collector and the order notice parser. All laboratories here are invented."""
import json
import unittest

import labs
import listings

LINES = """<table id="assign_audit_list_table"><thead><tr><th>Test</th></tr></thead><tbody>
<tr><td>6.7(Peripheral Vision)</td><td>-</td></tr>
<tr><td>6.8(Drop Test)</td><td>Not above 5 kg</td></tr></table>"""


def page(name="Example Lab", code="9000001", until="31 Dec, 2027"):
    cells = ["1", name, code, "IS 4151 (2015)", "Helmet", "x", "12,500 View"]
    return ("<p>1 Results</p>" + '<tr id="tr_1">' + "".join(f"<td>{c}</td>" for c in cells)
            + '<div class="modal">' + LINES + f"</div></table><td>{until}</td>")


class LabScope(unittest.TestCase):
    def test_scope_row(self):
        [row] = labs.scope_rows(page())
        self.assertEqual((row["name"], row["code"], row["listed"], row["charge"]),
                         ("Example Lab", "9000001", "IS 4151 (2015)", 12500))
        self.assertEqual((row["tests"], row["exclusions"], row["until"]), (2, 1, "2027-12-31"))
        self.assertEqual(row["lines"], [["6.7", "Peripheral Vision"], ["6.8", "Drop Test"]])

    def test_export_drops_stopped_laboratories(self):
        def row(name, code, until="2027-01-01"):
            return {"name": name, "code": code, "listed": "IS 1 (2020)", "charge": None, "tests": 1,
                    "lines": [["1", "Drop Test"], ["2", "General"]], "exclusions": 0, "until": until}
        place = {"town": "ROHTAK", "district": None, "state": "Haryana", "until": "2027-01-01"}
        cache = {
            "directory": {"osl": {"rows": [{"code": "9000001", "name": "Good", **place},
                                           {"code": "9000005", "name": "Lapsed", **place, "until": "2025-01-01"}]},
                          "bis": {"rows": []}, "government": {"rows": []},
                          "suspended": {"rows": [{"code": "9000002", "name": "Paused", **place}]},
                          "derecognized": {"rows": [{"code": "9000003", "name": "Gone", **place}]}},
            "scope": {"1//": {"total": 6, "checked": "2026-12-27", "rows": [
                row("Good", "9000001"), row("Paused", "9000002"), row("Gone", "9000003"),
                row("Old", "9000004", "2026-01-01"), row("Lapsed", "9000005"),
                row("Other (Suspended)", "9000006")]}},
        }
        data, skipped = labs.export(1, cache, "2026-12-27")
        self.assertEqual(skipped, 5)
        self.assertEqual(data["labs"], [{"name": "Good", "code": "9000001", "town": "Rohtak",
                                         "state": "Haryana", "kind": "recognised"}])
        self.assertEqual(data["scope"]["1//"], {"tests": ["Drop Test"], "rows": [[0, "IS 1 (2020)", 1, 0, None, "2027-01-01"]]})

    def test_committed_data_has_no_contact_details(self):
        text = (listings.DATA / "labs.json").read_text(encoding="utf8")
        self.assertNotRegex(text, r"@|https?:|\+91|\b[6-9]\d{9}\b")
        data = json.loads(text)
        for key, found in data["scope"].items():
            number = key.split("/")[0]
            for index, listed, *_ in found["rows"]:
                self.assertLess(index, len(data["labs"]))
                self.assertRegex(listed, rf"\b0*{number}\b")


class Orders(unittest.TestCase):
    def test_notice(self):
        found = listings.notice(
            "Example Goods (Quality Control) Order, 2020 S.O. 100(E) dated 2 March 2020 "
            "Amendment S.O. 200(E) dated 5 May 2021 extension of dates")
        self.assertEqual(found, {
            "title": "Example Goods (Quality Control) Order, 2020",
            "first": {"ref": "S.O. 100(E)", "date": "2020-03-02"},
            "latest": {"ref": "S.O. 200(E)", "date": "2021-05-05"}, "more": 1, "flags": ["extended"]})
        self.assertIsNone(listings.notice("See the ministry website"))

    def test_committed_release(self):
        read = lambda name: json.loads((listings.DATA / name).read_text(encoding="utf8"))
        labels, release, changes = read("labels.json"), read("release.json"), read("changes.json")
        ids = {e["scheme"] + str(e["row"]) for e in labels}
        self.assertEqual(len(ids), len(labels))
        self.assertEqual(set(release["proofs"]), ids)
        self.assertEqual(set(release["notices"]), ids)
        self.assertEqual(release["labelsHash"], listings.digest(labels))
        self.assertEqual({e["category"] for e in labels}, set(read("categories.json")))
        self.assertTrue({c["listing"] for c in changes["upcoming"] if "listing" in c} <= ids)


if __name__ == "__main__":
    unittest.main()
