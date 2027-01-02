import { readFileSync, writeFileSync } from "node:fs";
const input = readFileSync(new URL("../assets/postcodes.js", import.meta.url), "utf8");
const {
  retrieved,
  regional,
  northern_remote_tourism: tourism,
} = JSON.parse(input.split("window.WHV_POSTCODES = ")[1].trim().replace(/;$/, ""));
function regions(table) {
  return Object.fromEntries(Object.entries(table).filter(([key]) => !key.startsWith("_")));
}
const lists = {
  retrieved,
  regional: regions(regional),
  tourism: [tourism.remote_very_remote, tourism.northern_australia, tourism.extra_postcodes].map(
    regions,
  ),
};
const output = new URL("src/job-postcodes.json", import.meta.url);
const data = JSON.stringify(lists, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8") !== data) throw Error("Run node generate-postcodes.mjs");
} else writeFileSync(output, data);
