// GeoNames AU postal codes, CC BY 4.0. See README for source and attribution.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const path = process.argv[2];
if (!path) throw Error("Usage: node generate-localities.mjs /path/to/AU.zip [--check]");
const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
if (sha !== "274650d95f52d5cd5ee71f8816ed9f02b4a326e2b91e9b8f10b3d09fd86ba617")
  throw Error("Unexpected GeoNames release. Verify source, licence and date before updating digest.");
const rows = execFileSync("unzip", ["-p", path, "AU.txt"], { encoding: "utf8", maxBuffer: 8 << 20 });
const names = {},
  cells = {};
for (const line of rows.trimEnd().split(/\r?\n/)) {
  const [country, code, name, , state, , , , , latitude, longitude, accuracy] = line.split("\t");
  if (country !== "AU" || !/^\d{4}$/.test(code) || !state || !name) throw Error("Invalid locality");
  const key = state + ":" + name.toUpperCase();
  if (!names[key]?.split(",").includes(code)) names[key] = names[key] ? names[key] + "," + code : code;
  // Exclude low-accuracy estimates from coordinate searches. Store integer millidegrees.
  if (+accuracy < 4) continue;
  const lat = Math.round(+latitude * 1000),
    lng = Math.round(+longitude * 1000);
  const cell = Math.floor(lat / 125) + ":" + Math.floor(lng / 125);
  cells[cell] = (cells[cell] || "") + [state, code, lat, lng].join(",") + ";";
}
const output = new URL("./src/job-localities.json", import.meta.url);
const json = JSON.stringify({ names, cells }) + "\n";
if (!process.argv.includes("--check")) writeFileSync(output, json);
else if (readFileSync(output, "utf8") !== json) throw Error("Stale locality index");
console.log(Object.keys(names).length, "localities,", Object.keys(cells).length, "cells");
