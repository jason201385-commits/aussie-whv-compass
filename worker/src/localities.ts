import data from "./job-localities.json";

const names: Record<string, string> = data.names;
const cells: Record<string, string> = data.cells;

// 0.125° cells span at least 9 km across mainland Australia and Tasmania.
// Require every locality within 8 km to agree, including across state borders.
export function infer(state: string, locality: string, lat?: number, lng?: number) {
  const exact = names[state + ":" + locality];
  // Coordinates cannot disambiguate an indexed name or an unrecognised phrase.
  if (exact) return exact.includes(",") ? "" : exact;
  if (!/^[A-Z]+$/.test(locality)) return "";
  if (lat == null || lng == null || lat < -44 || lat > -10 || lng < 112 || lng > 154) return "";
  const y = Math.floor(lat * 8),
    x = Math.floor(lng * 8);
  const scale = 111.32 * Math.cos((lat * Math.PI) / 180);
  let found = "";
  for (let i = y - 1; i <= y + 1; i++) {
    for (let j = x - 1; j <= x + 1; j++) {
      const cell = cells[i + ":" + j];
      if (!cell) continue;
      for (const row of cell.split(";")) {
        if (!row) continue;
        const [region, code, a, b] = row.split(",");
        if (((Number(a) / 1000 - lat) * 111) ** 2 + ((Number(b) / 1000 - lng) * scale) ** 2 > 64) continue;
        if (region !== state || (found && found !== code))
          return "";
        found = code!;
      }
    }
  }
  return found;
}

export function hasLocality(state: string, locality: string) {
  return !!names[state + ":" + locality];
}
