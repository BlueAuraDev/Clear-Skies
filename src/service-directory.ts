import sectors from "../shared/sectors.json";
import companies from "../shared/company-watchlists.json";
import type { Place } from "./types";

const companyById = new Map(companies.companies.map((c) => ["WW:" + c.id, c]));
const banks = new Set([
  "hsbc",
  "barclays",
  "lloyds",
  "monzo",
  "natwest",
  "GB:bank-of-scotland",
  "GB:chase-uk",
  "GB:co-op-bank",
  "GB:first-direct",
  "GB:halifax",
  "GB:metro-bank",
  "GB:nationwide",
  "GB:revolut",
  "GB:rbs",
  "GB:santander-uk",
  "GB:starling",
  "GB:tsb",
  "GB:tesco-bank",
  "GB:virgin-money",
  "ZA:absa",
  "ZA:african-bank",
  "ZA:capitec",
  "ZA:discovery-bank",
  "ZA:fnb",
  "ZA:investec-za",
  "ZA:nedbank",
  "ZA:postbank",
  "ZA:standard-bank",
  "ZA:tymebank",
  "AU:anz-au",
  "AU:boq",
  "AU:bankwest",
  "AU:bendigo",
  "AU:commbank",
  "AU:ing-au",
  "AU:macquarie-bank",
  "AU:nab",
  "AU:st-george",
  "AU:suncorp-bank",
  "AU:up-bank",
  "AU:westpac",
  "AU:ubank",
]);
const sectorNames: Record<string, string> = Object.fromEntries(
  sectors.map((s) => [s.id, s.name]),
);
Object.assign(sectorNames, {
  banking: "Banking",
  finance: "Banking & payments",
  retail: "Shopping",
  ai: "AI tools",
  delivery: "Post & delivery",
});
export function displayCategory(category: string) { return category === "Finance" ? "Banking" : category; }
export function searchKey(s: string) {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
// Compare each label independently so a match cannot bridge two aliases.
// A blank filter means all providers. Punctuation by itself is not a name.
export function matchesProvider(query: string, ...labels: string[]) {
  if (!query.trim()) return true;
  const term = searchKey(query);
  return !!term && labels.some((label) => searchKey(label).includes(term));
}
export function serviceInfo(p: Place) {
  const company = companyById.get(p.id);
  const ai = company?.ai;
  const group = company?.sectorWatch?.group;
  let sector = p.sector;
  let name = p.name;
  if (banks.has(p.id)) sector = "banking";
  if (["GB:royal-mail", "ZA:sapo", "AU:auspost"].includes(p.id))
    sector = "delivery";
  if (p.id === "amazon") name = "Amazon UK shopping";
  if (ai) {
    sector = "ai";
    name = ai.products.split(",")[0].trim() + " (" + ai.provider + ")";
  } else if (group) {
    sector =
      group === "payments"
        ? "finance"
        : group === "telecom"
          ? "communications"
          : "health";
  }
  const category = sectorNames[sector] || displayCategory(p.category);
  return {
    name,
    sector,
    category,
    keywords: [
      name,
      p.name,
      category,
      p.category,
      sector === "banking" ? "bank banks banking" : "",
      p.id === "amazon" ? "Amazon shopping" : "",
      ...p.news_aliases,
      ai?.products || "",
      ai?.provider || "",
    ],
  };
}
export function isServiceListing(p: Place) {
  if (p.sector !== "companies") return true;
  const company = companyById.get(p.id);
  return Boolean(company?.ai || company?.sectorWatch);
}
