import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import solar from "../assets/sunset.js";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const html = read("../sunset.html");
const cards = [...html.matchAll(/<article id="([^"]+)" data-lat="([^"]+)" data-lon="([^"]+)">([\s\S]*?)<\/article>/g)];
const references = JSON.parse(read("sunset-usno.json"));

test("WA locations, unique official links and inbound navigation", () => {
  assert.equal(cards.length, 13);
  assert.equal(new Set(cards.map(m => m[1])).size, cards.length);
  const links = new Set();
  for (const [, id, lat, lon, content] of cards) {
    assert.ok(lat < -17 && lat > -35 && lon > 113 && lon < 123, id);
    const name = content.match(/<h3>(.*?)<\/h3>/)[1];
    assert.equal(name.toLowerCase().replaceAll(" ", "-"), id);
    const url = content.match(/href="(https:\/\/(?:www\.westernaustralia\.com\/en\/attraction|exploreparks\.dbca\.wa\.gov\.au\/site)\/[^"]+)"/)[1];
    assert.equal(new URL(url).pathname.split("/").at(id === "conto-beach" ? -1 : -2), id);
    links.add(url);
    const { start, sunset, end, twilight } = solar.evening("2027-06-21", +lat, +lon);
    assert.ok(start < sunset && sunset < end && end < twilight);
  }
  assert.equal(links.size, cards.length);
  for (const page of ["index", "wa-live"]) {
    const source = read("../" + page + ".html");
    assert.match(source, /href="sunset.html"/);
    assert.doesNotMatch(source.match(/<nav[\s\S]*?<\/nav>/)[0], /sunset.html/);
  }
});

test("Perth midnight and invalid dates", () => {
  assert.equal(solar.perthDate(Date.parse("2027-01-01T16:00Z")), "2027-01-02");
  for (const date of ["", "bad", "2027-02-29", "2100-01-01"]) {
    assert.equal(solar.evening(date, -32, 116), null);
  }
});

test("USNO one-day sundata Set, AWST, unrounded estimate vs minute reference", () => {
  assert.equal(references.length, 5);
  const errors = references.map(({ spot, date, url, sunset }) => {
    const [, , lat, lon] = cards.find(m => m[1] === spot);
    assert.equal(url, `https://aa.usno.navy.mil/api/rstt/oneday?date=${date}&coords=${lat},${lon}&tz=8`);
    const [h, m] = sunset.split(":").map(Number);
    const error = Math.abs(solar.evening(date, +lat, +lon).sunset - h * 60 - m);
    console.log(spot, date, sunset, error.toFixed(4), "min");
    return error;
  });
  console.log("Maximum error", Math.max(...errors).toFixed(4), "min");
  assert.ok(Math.max(...errors) < 2);
});
