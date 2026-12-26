import type { Evidence, LabLead } from "@bis/contracts";
// Factual identifiers and scope indicators checked against the LIMS charges table.
// Only the selected test rows were checked. Omit rows with unknown validity.
const entries = [
  [
    "TÜV Rheinland India · Softlines and Electrical Safety",
    "Gurgaon",
    "8167106",
    "2019",
    "2027-01-19",
  ],
  ["Bharat Test House", "Haryana", "9135626", "2019", "2029-03-19"],
  ["Eko Pro Engineers", "Ghaziabad", "9179706", "2025", "2027-08-26"],
  ["Bureau Veritas Consumer Products Services India", "Noida", "8127706", "2025", "2029-12-31"],
  ["Intertek India", "Gurugram", "8166336", "2025", "2029-11-05"],
] as const;
export function labLeads(
  source: Evidence | undefined,
  edition: string,
  now = new Date(),
): LabLead[] {
  const today = new Date(now.getTime() + 19800000).toISOString().slice(0, 10);
  if (
    !source ||
    source.version !== 1 ||
    source.checked > today ||
    Date.parse(today) - Date.parse(source.checked) > 30 * 86400000
  )
    return [];
  return entries
    .filter((row) => row[3] === edition && row[4] >= today)
    .map(([name, location, code, version, until]) => ({
      name,
      location,
      code,
      edition: version,
      until,
      tests: ["5.2", "5.21"],
      source: { ...source, locator: "OSL " + code + " · IS 9873 (Part 1):" + version },
    }));
}
