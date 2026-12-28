/**
 * Builds the sketch map behind Things to Do: public/_site/map.json.
 *
 *   node scripts/build_map.mjs <folder with roads.json, local.json and nature.json>
 *
 * The three inputs are OpenStreetMap extracts from an Overpass server (`out geom;`):
 *   roads.json   highway = motorway, trunk, primary, secondary   in 39.62,-86.32,39.96,-85.98
 *   local.json   highway = tertiary, residential, unclassified   in 39.735,-86.195,39.805,-86.105
 *   nature.json  waterway = river, canal; natural = water, wood; leisure = park   in the first box
 * Ask for one at a time, or the server answers 504. The map only needs building again if
 * the city changes. Map data is © OpenStreetMap contributors (ODbL), credited on the page.
 *
 * Each layer is one SVG path string, in units of UNIT meters from ORIGIN (src/guide_spots.js),
 * so the page draws it with Path2D.
 */
import fs from "node:fs";
import path from "node:path";
import { toMap, UNIT } from "../src/guide_spots.js";

const from = process.argv[2];
if (!from) throw new Error("Give the folder with the OpenStreetMap downloads.");
const read = (name) => JSON.parse(fs.readFileSync(path.join(from, name), "utf8")).elements.filter((e) => e.geometry?.length > 1);
const line = (e) => e.geometry.map((p) => toMap(p.lat, p.lon));

/** Joins lines that meet end to end, so they simplify as one. */
function chain(lines) {
  const key = (p) => p.join(",");
  const ends = new Map();
  const add = (k, l) => ends.set(k, [...(ends.get(k) || []), l]);
  for (const l of lines) { add(key(l[0]), l); add(key(l.at(-1)), l); }
  const used = new Set();
  const out = [];
  for (const start of lines) {
    if (used.has(start)) continue;
    used.add(start);
    let run = [...start];
    for (const flip of [false, true]) {
      if (flip) run.reverse();
      for (;;) {
        const k = key(run.at(-1));
        const near = ends.get(k);
        const next = near.length === 2 && near.find((l) => !used.has(l));
        if (!next) break;
        used.add(next);
        run = run.concat((key(next[0]) === k ? next : [...next].reverse()).slice(1));
      }
    }
    out.push(run);
  }
  return out;
}

/** Drops points closer than `tol` meters to the line without them (Douglas-Peucker). */
function simplify(points, tol) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const dx = points[b][0] - ax, dy = points[b][1] - ay, len = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((points[i][0] - ax) * dx + (points[i][1] - ay) * dy) / len)) : 0;
      const d = Math.hypot(points[i][0] - ax - t * dx, points[i][1] - ay - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far * UNIT > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

const draw = (lines, tol, closed = false) => lines.map((points) => {
  const p = simplify(points, tol).map(([x, y]) => [Math.round(x), Math.round(y)]);
  let out = `M${p[0].join(" ")}l`;
  const steps = [];
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
    if (dx || dy) steps.push(`${dx} ${dy}`);
  }
  out += steps.join(" ").replace(/ -/g, "-");
  return steps.length ? out + (closed ? "z" : "") : "";
}).join("");

const roads = read("roads.json");
const local = read("local.json");
const nature = read("nature.json");
const kind = (list, ...kinds) => list.filter((e) => kinds.includes(e.tags.highway)).map(line);
const area = (l) => Math.abs(l.reduce((sum, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]; return sum + x * v - u * y; }, 0) / 2) * UNIT * UNIT;
const closed = (e) => { const g = e.geometry; return g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon; };
const parks = nature.filter((e) => (e.tags.leisure === "park" || e.tags.natural === "wood") && closed(e)).map(line).filter((l) => area(l) > 15000);
const lakes = nature.filter((e) => e.tags.natural === "water" && closed(e)).map(line).filter((l) => area(l) > 8000);
const named = (...names) => nature.filter((e) => e.tags.waterway && names.some((n) => (e.tags.name || "").includes(n)) && !/Tunnel/.test(e.tags.name)).map(line);

const map = {
  parks: draw(parks, 14, true),
  lakes: draw(lakes, 8, true),
  river: draw(chain(named("White River")), 14),
  creeks: draw(chain(named("Fall Creek", "Eagle Creek", "Pleasant Run")), 16),
  canal: draw(chain(named("Canal")), 5),
  motorway: draw(chain(kind(roads, "motorway", "trunk")), 10),
  primary: draw(chain(kind(roads, "primary")), 8),
  secondary: draw(chain(kind(roads, "secondary")), 8),
  local: draw(chain(kind(local, "tertiary", "unclassified")), 4),
  street: draw(chain(kind(local, "residential")), 4),
};
const out = path.join(import.meta.dirname, "../public/_site/map.json");
fs.writeFileSync(out, `${JSON.stringify(map)}\n`);
for (const [k, v] of Object.entries(map)) console.log(k.padEnd(10), v.length);
console.log("total", fs.statSync(out).size);
