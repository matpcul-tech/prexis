/* GLB checks for the asset track, in Node (no browser, no build).
 *
 *   node tests/glb-checks.js
 *
 * tests/fixtures/asset-*.glb are real files from the documented learner
 * flow, produced by driving a local build of Sovereign Draft and
 * Sovereign Asset the way each lesson's how-to describes:
 *   asset-sedan.glb        editor ASSET space, SEDAN, GLB download
 *   asset-sedan-clean.glb  the sedan through Clean up with WebP textures
 *   asset-sedan-mobile.glb the sedan through Mobile, mid phones
 *   asset-shop.glb         editor ASSET space, SHOP, GLB download
 *   asset-shop-unity.glb   the shop through Unity building, Height 6 m
 *   asset-tiny.glb         a 12 triangle stub (Sovereign Draft fixture)
 */
const fs = require("fs");
const path = require("path");
global.window = {};
require("../content.js");
require("../content_extra.js");
const D = require("../drafting.js");

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };
const fx = (n) => fs.readFileSync(path.join(__dirname, "fixtures", n));
const sub = (n) => D.readGlbSubmission(fx(n));

/* ---------- a tiny GLB writer for synthetic cases ---------- */
function packGlb(gltf, bin) {
  const json = Buffer.from(JSON.stringify(gltf), "utf8");
  const jpad = (4 - (json.length % 4)) % 4;
  const chunks = [json, Buffer.alloc(jpad, 0x20)];
  let total = 12 + 8 + json.length + jpad;
  if (bin) { const bpad = (4 - (bin.length % 4)) % 4; total += 8 + bin.length + bpad; }
  const head = Buffer.alloc(12 + 8);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  head.writeUInt32LE(json.length + jpad, 12); head.writeUInt32LE(0x4E4F534A, 16);
  const parts = [head, ...chunks];
  if (bin) {
    const bpad = (4 - (bin.length % 4)) % 4;
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(bin.length + bpad, 0); bh.writeUInt32LE(0x004E4942, 4);
    parts.push(bh, bin, Buffer.alloc(bpad));
  }
  return Buffer.concat(parts);
}
/* a one-triangle mesh with POSITION bounds set by hand */
function toyGltf(extra) {
  const g = {
    asset: { version: "2.0", generator: "toy" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "thing", mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ name: "m" }],
    accessors: [{ count: 3, type: "VEC3", componentType: 5126, min: [0, 0, 0], max: [1, 2, 3] }],
  };
  return Object.assign(g, extra || {});
}
const run = (gltf, checks, self) => D.runGlbChecks({ gltf, bin: null }, { checks }, self);

(async () => {
  /* ---------- the course ---------- */
  const course = window.PREXIS_CONTENT.courses.find((c) => c.id === "assets");
  ok(!!course && course.track === "drafting" && course.prereq === "drafting", "Game assets that ship is on the drafting track after Drafting");
  const lessons = [].concat(...course.units.map((u) => u.lessons));
  ok(lessons.length === 4 && (course.soon || []).length === 2, "unit 1 has 4 lessons, two units announced as soon");
  const KINDS = ["tri", "nodesNamed", "nodeMatch", "mats", "kitMask", "images", "sizeM", "grounded", "lods", "skeleton", "anims", "generator", "confirm"];
  for (const [i, L] of lessons.entries()) {
    const n = "A" + (i + 1);
    const st = L.steps[L.steps.length - 1];
    ok(st.type === "draft" && st.kind === "asset" && !st.starter, n + " ends with an asset step (no starter drawing)");
    ok((st.checks || []).every((c) => KINDS.some((k) => c[k] !== undefined) && c.label && c.hint), n + " checks are known kinds with labels and hints");
    ok(!JSON.stringify(L).match(/[–—]/), n + " has no en or em dashes");
  }

  /* each lesson against the real files: the documented flow passes, the
     untreated file fails for the reason the lesson teaches */
  const steps = lessons.map((L) => L.steps[L.steps.length - 1]);
  const cases = [
    ["A1", "asset-sedan.glb", "asset-tiny.glb"],
    ["A2", "asset-sedan-clean.glb", "asset-sedan.glb"],
    ["A3", "asset-sedan-mobile.glb", "asset-sedan-clean.glb"],
    ["A4", "asset-shop-unity.glb", "asset-shop.glb"],
  ];
  for (const [i, [n, good, bad]] of cases.entries()) {
    const g = D.runGlbChecks(sub(good).glb, steps[i]);
    ok(g.length > 0 && g.every((r) => r.pass), n + " " + good + " passes every check" + (g.every((r) => r.pass) ? "" : " [" + g.filter((r) => !r.pass).map((r) => r.label + ": " + r.why).join(" | ") + "]"));
    const b = D.runGlbChecks(sub(bad).glb, steps[i]);
    ok(b.some((r) => !r.pass), n + " " + bad + " does not pass (" + b.filter((r) => !r.pass).map((r) => r.label).join("; ") + ")");
    ok(b.filter((r) => !r.pass).every((r) => r.why && r.why.length > 10), n + " every failure says what it measured");
  }

  /* ---------- stats on real files ---------- */
  const sedan = sub("asset-sedan.glb").glb;
  const st = D.glbStats(sedan);
  ok(st.triangles === 1523 && st.materials === 5 && st.images === 4, "sedan stats match the lesson text: 1,523 triangles, 5 materials, 4 textures (got " + st.triangles + ", " + st.materials + ", " + st.images + ")");
  ok(Math.abs(st.size[2] - 4.54) < 0.02, "sedan is 4.54 m long (got " + st.size[2].toFixed(2) + ")");
  const mob = sub("asset-sedan-mobile.glb").glb;
  ok(mob.gltf.nodes.some((n2) => /_LOD1$/.test(n2.name || "")), "the mobile finish really carries a _LOD1 node");
  const shopU = sub("asset-shop-unity.glb").glb;
  ok(Math.abs(D.glbBounds(shopU).size[1] - 6) < 0.05, "the shop finish really stands 6 m tall");

  /* ---------- check families on synthetic files ---------- */
  let r = run(toyGltf(), [{ label: "t", tri: { min: 1, max: 1 } }]);
  ok(r[0].pass && /1 triangle/.test(r[0].why), "tri counts and names the count");
  r = run(toyGltf(), [{ label: "t", tri: { min: 2 } }]);
  ok(!r[0].pass && /at least 2/.test(r[0].why), "tri failure names the floor");
  r = run(toyGltf({ nodes: [{ name: "wheel_fl", mesh: 0, extras: { kitWheel: true } }] }), [{ label: "t", nodesNamed: { names: ["wheel_fl"], extras: "kitWheel" } }]);
  ok(r[0].pass, "nodesNamed finds a named node with its extras marker");
  r = run(toyGltf({ nodes: [{ name: "wheel_fl", mesh: 0 }] }), [{ label: "t", nodesNamed: { names: ["wheel_fl"], extras: "kitWheel" } }]);
  ok(!r[0].pass && /kitWheel/.test(r[0].why), "nodesNamed fails on a missing extras marker");
  r = run(toyGltf(), [{ label: "t", nodesNamed: { names: ["body"] } }]);
  ok(!r[0].pass && /No node named body/.test(r[0].why), "nodesNamed fails on a missing node and says so");
  r = run(toyGltf({ materials: [{ name: "paint" }] }), [{ label: "t", mats: { max: 1, notName: "^(paint|body)$" } }]);
  ok(!r[0].pass && /reserved/.test(r[0].why), "mats notName catches a reserved material name");
  r = run(toyGltf({ materials: [{ name: "atlas", emissiveTexture: { index: 0 }, emissiveFactor: [0, 0, 0], extras: { kitMask: true } }] }), [{ label: "t", kitMask: true }]);
  ok(r[0].pass, "kitMask passes on emissiveTexture + factor 0,0,0 + extras.kitMask");
  r = run(toyGltf(), [{ label: "t", kitMask: true }]);
  ok(!r[0].pass, "kitMask fails when absent");
  r = run(toyGltf(), [{ label: "t", sizeM: { axis: "z", min: 2.9, max: 3.1 } }]);
  ok(r[0].pass && /3 m/.test(r[0].why), "sizeM reads the Z size through bounds");
  r = run(toyGltf({ nodes: [{ name: "thing", mesh: 0, scale: [2, 2, 2] }] }), [{ label: "t", sizeM: { axis: "z", min: 5.9, max: 6.1 } }]);
  ok(r[0].pass, "sizeM applies node scale");
  r = run(toyGltf(), [{ label: "t", grounded: {} }]);
  ok(r[0].pass, "grounded passes at Y 0");
  r = run(toyGltf({ nodes: [{ name: "thing", mesh: 0, translation: [0, 1, 0] }] }), [{ label: "t", grounded: {} }]);
  ok(!r[0].pass && /Y 1 m/.test(r[0].why), "grounded fails off the ground and names the height");
  r = run(toyGltf({ nodes: [{ name: "a", mesh: 0 }, { name: "a_LOD1", mesh: 0 }], scenes: [{ nodes: [0, 1] }] }), [{ label: "t", lods: { min: 1 } }]);
  ok(r[0].pass, "lods finds a _LOD1 copy");
  r = run(toyGltf({ skins: [{}] }), [{ label: "t", skeleton: true }]);
  ok(r[0].pass, "skeleton true sees a skin");
  r = run(toyGltf(), [{ label: "t", skeleton: true }]);
  ok(!r[0].pass && /character/.test(r[0].why), "skeleton failure explains why it matters");
  r = run(toyGltf({ animations: [{}, {}] }), [{ label: "t", anims: { max: 0 } }]);
  ok(!r[0].pass && /2 animations/.test(r[0].why), "anims counts and caps");
  r = run(toyGltf(), [{ label: "t", generator: "sovereign|toy" }]);
  ok(r[0].pass, "generator matches by pattern");
  r = run(toyGltf(), [{ label: "t", confirm: true }], { t: true });
  ok(r[0].pass && r[0].self, "confirm reads the self tick");

  /* _LOD copies stay out of the base triangle count and bounds */
  const lodG = toyGltf({ nodes: [{ name: "a", mesh: 0 }, { name: "a_LOD1", mesh: 0, scale: [9, 9, 9] }], scenes: [{ nodes: [0, 1] }] });
  ok(D.glbStats({ gltf: lodG, bin: null }).triangles === 1, "base triangle count leaves LOD copies out");
  ok(Math.abs(D.glbBounds({ gltf: lodG, bin: null }).size[2] - 3) < 1e-6, "bounds leave LOD copies out");

  /* image sizes from real bytes: the sedan's PNGs read 256 px */
  const ims = (() => { const g = sub("asset-sedan.glb").glb; return D.runGlbChecks(g, { checks: [{ label: "t", images: { min: 4, maxPx: 256 } }] }); })();
  ok(ims[0].pass && /256 px/.test(ims[0].why), "images reads PNG sizes out of the BIN chunk (" + ims[0].why + ")");
  const webp = D.runGlbChecks(sub("asset-sedan-clean.glb").glb, { checks: [{ label: "t", images: { format: "webp" } }] });
  ok(webp[0].pass, "images format webp passes on the converted file");
  const notWebp = D.runGlbChecks(sub("asset-sedan.glb").glb, { checks: [{ label: "t", images: { format: "webp" } }] });
  ok(!notWebp[0].pass && /Texture format/.test(notWebp[0].why), "images format webp fails on PNG and points at Settings");

  /* ---------- error paths ---------- */
  const throws = (fn, re, msg) => { try { fn(); ok(false, msg + " (did not throw)"); } catch (e) { ok(re.test(e.message), msg + " [" + e.message.slice(0, 60) + "]"); } };
  throws(() => D.readGlbSubmission(Buffer.from("hello there, not a model at all, just text padding here")), /not a \.glb/, "plain text is refused with a plain message");
  throws(() => D.readGlbSubmission(Buffer.from('{"asset":{"version":"2.0"}}                                 ')), /gltf text file/i, "a .gltf JSON body is told apart and redirected");
  throws(() => D.readGlbSubmission(fx("asset-sedan.glb").subarray(0, 16)), /too short/, "a truncated file is refused");
  const v1 = Buffer.from(packGlb(toyGltf())); v1.writeUInt32LE(1, 4);
  throws(() => D.readGlbSubmission(v1), /version 1/, "glTF 1 is refused by version");

  console.log(fails ? "\n" + fails + " FAILURES" : "\nall glb checks pass");
  process.exit(fails ? 1 : 0);
})();
