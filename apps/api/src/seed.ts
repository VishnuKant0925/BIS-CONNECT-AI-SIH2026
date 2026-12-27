import { seedProducts } from "./release.js";
import { changesRelease } from "./changes.js";
import { labData } from "./scope.js";
import { seedGuides } from "./guide-release.js";
import type { Database, Sql } from "./db.js";

export const references: Record<string, string[]> = {
  limsToys: [
    "BIS LIMS · IS 9873",
    "https://lims.bis.gov.in/home/search_is_number/?is_number__doc_no=9873&page=1",
    "Part 1 · search by lab code",
  ],
  cookerOrder: [
    "Domestic pressure cooker order, 2020",
    "https://www.bis.gov.in/wp-content/uploads/2020/01/Pressure_cooker_QCO.pdf#page=2",
    "S.O. 294(E), p. 2",
  ],
  cookerChange: [
    "Pressure cooker amendment, 2020",
    "https://www.bis.gov.in/wp-content/uploads/2020/07/Extension-Order-Pressure-Cooker.pdf#page=2",
    "S.O. 2019(E), paragraph 2",
  ],
  riderOrder: [
    "Two-wheeler helmet order, 2020",
    "https://www.bis.gov.in/wp-content/uploads/2020/12/Helmet-for-riders-of-Two-Wheeler-Motor-Vehicles-Quality-Control-Order-2020.pdf#page=2",
    "S.O. 4252(E), p. 2",
  ],
  catalogue: [
    "Know Your Standard",
    "https://www.bis.gov.in/know-your-standard/?lang=en",
    "Search by IS number",
  ],
  care: ["BIS Care App", "https://www.bis.gov.in/bis-apps/?lang=en", "BIS Care tools"],
  complaints: [
    "BIS consumer protection",
    "https://www.bis.gov.in/consumer-overview/consumer-protection/?lang=en",
    "Consumer protection",
  ],
  gold: [
    "BIS hallmarking FAQ",
    "https://www.bis.gov.in/hallmarking-overview/hallmarking-faqs/hallmarking-faq/?lang=en",
    "Gold hallmarking FAQ",
  ],
  labs: [
    "BIS laboratory FAQ",
    "https://www.bis.gov.in/laboratorys/laboratory-services-overview/laboratory-faq/?lang=en",
    "Question 5",
  ],
  orders: [
    "BIS compulsory certification index",
    "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/?lang=en",
    "Schemes and orders",
  ],
  apply: [
    "BIS application guide",
    "https://www.bis.gov.in/apply-for-a-license/?lang=en",
    "Application process",
  ],
  scheme2: [
    "BIS Scheme II list",
    "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/?lang=en",
    "Portable power banks",
  ],
  crs: ["BIS CRS registration", "https://www.crsbis.in/BIS/registration-page.do", "Registration"],
  faq: [
    "MeitY electronics FAQ",
    "https://www.crsbis.in/BIS/app_srv/tdc/gl/docs/FAQsbyMeitY_19102026.pdf",
    "Question 49",
  ],
  training: ["BIS training", "https://www.bis.gov.in/training-2/?lang=en", "Training programmes"],
  clubs: [
    "BIS Standards Clubs guidelines",
    "https://www.bis.gov.in/wp-content/uploads/2022/08/std_club_guidelines-converted.pdf",
    "Standards Clubs",
  ],
  manual: [
    "BIS toy product manual",
    "https://www.bis.gov.in/wp-content/uploads/2023/11/PM-9873-Nov-2023.pdf#page=3",
    "Annex A, page 3",
  ],
  toyOrder: [
    "Toys (Quality Control) Order, 2020",
    "https://www.bis.gov.in/wp-content/uploads/2020/03/Toy_QC_order.pdf#page=2",
    "Paragraphs 1–2",
  ],
  research: [
    "Toys amendment, 2024",
    "https://www.bis.gov.in/wp-content/uploads/2024/10/Toys-QCO-2024.pdf#page=2",
    "Amendment, page 2",
  ],
  overlap: [
    "BIS toy transition circular",
    "https://www.bis.gov.in/wp-content/uploads/2026/01/CIRCULAR-EXTENSION-of-IS-9873-Part-1.pdf#page=2",
    "30 Jan 2026, page 2",
  ],
  electric: [
    "BIS toy certification FAQ",
    "https://www.bis.gov.in/wp-content/uploads/2020/09/toys-faqs.pdf#page=1",
    "Question 1",
  ],
};
// Bundled data files. A new version waits for a reviewer, like product and guide releases.
const bundles: Record<string, { ref: [string, string, string]; version: number; checked: string }> =
  {
    limsScope: {
      ref: [
        "BIS LIMS laboratory scope",
        "https://lims.bis.gov.in/home/search_is_number/",
        "Search by IS number",
      ],
      version: labData.version,
      checked: labData.checked,
    },
    upcomingOrders: {
      ref: [
        "BIS upcoming quality control orders",
        "https://www.bis.gov.in/upcoming-qcos-notified-and-due-for-implementation/?lang=en",
        "Enforcement dates",
      ],
      ...changesRelease,
    },
    endedOrders: {
      ref: [
        "BIS Scheme I list, ended orders",
        "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-1/?lang=en",
        "Rescinded and withdrawn orders",
      ],
      ...changesRelease,
    },
    endedMachinery: {
      ref: [
        "BIS Scheme X list, machinery",
        "https://www.bis.gov.in/products-under-compulsory-certification-scheme-x/?lang=en",
        "Machinery and electrical equipment table",
      ],
      ...changesRelease,
    },
  };
async function seedBundles(s: Sql, publish: boolean) {
  for (const [id, { ref, version, checked }] of Object.entries(bundles)) {
    const [existing] = await s.rows<{ latest: number }>(
      "SELECT max(version)::int AS latest FROM source_versions WHERE source_id=$1 HAVING count(*)>0",
      [id],
    );
    if ((existing?.latest ?? 0) >= version) continue;
    if (!existing)
      await s.rows("INSERT INTO sources VALUES($1,$2,$3,$4)", [
        id,
        ref[0],
        version,
        publish ? "published" : "staged",
      ]);
    await s.rows(
      "INSERT INTO source_versions(source_id,version,url,locator,checked,rights) VALUES($1,$2,$3,$4,$5,'link_only')",
      [id, version, ref[1], ref[2], checked],
    );
  }
}
// Original navigation labels, not a licensed copy of any standard.
const catalogue = [
  [
    "toy19",
    "IS 9873 (Part 1):2019",
    "Toy safety · mechanical and physical properties",
    "खिलौनों की यांत्रिक और भौतिक सुरक्षा",
    "toy toys train wooden खिलौना खिलौने लकड़ी khilona",
    "overlap",
  ],
  [
    "toy25",
    "IS 9873 (Part 1):2025",
    "Toy safety · mechanical and physical properties",
    "खिलौनों की यांत्रिक और भौतिक सुरक्षा",
    "toy toys train wooden खिलौना खिलौने लकड़ी khilona",
    "overlap",
  ],
  [
    "electric",
    "IS 15644",
    "Electrical safety of toys",
    "बिजली से चलने वाले खिलौनों की सुरक्षा",
    "toy toys light battery electric खिलौना बैटरी khilona",
    "manual",
  ],
  [
    "power",
    "IS/IEC 62368 (Part 1):2023",
    "Electronic equipment · portable power bank route",
    "इलेक्ट्रॉनिक उपकरण और पोर्टेबल पावर बैंक",
    "powerbank power bank usb पावर बैंक",
    "scheme2",
  ],
  [
    "legacy",
    "IS 13252 (Part 1)",
    "IT equipment · earlier reference in FAQ 49",
    "आईटी उपकरण · प्रश्न 49 में पुराना संदर्भ",
    "powerbank power bank usb पावर बैंक",
    "faq",
  ],
];
export async function seed(db: Database, publish: boolean) {
  await db.tx(async (s) => {
    await seedProducts(s, publish);
    await seedGuides(s, publish);
    await seedBundles(s, publish);
    for (const [key, ref] of Object.entries(references)) {
      await s.rows("INSERT INTO sources VALUES($1,$2,1,$3) ON CONFLICT DO NOTHING", [
        key,
        ref[0],
        publish ? "published" : "staged",
      ]);
      await s.rows(
        "INSERT INTO source_versions(source_id,version,url,locator,checked,rights) VALUES($1,1,$2,$3,$4,'link_only') ON CONFLICT DO NOTHING",
        [key, ref[1], ref[2], key === "limsToys" ? "2026-12-26" : "2026-12-25"],
      );
    }
    for (const record of catalogue)
      await s.rows(
        "INSERT INTO standards VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
        record,
      );
  });
}
