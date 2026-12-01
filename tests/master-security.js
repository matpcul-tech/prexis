/* Property tests for the Security+ practice generators in master.js.
 *
 *   node tests/master-security.js
 *
 * Every generated answer must be computed by its generator; here a sample
 * of families is also recomputed independently from the prompt text, and
 * every write example must pass its own checks.
 */
const M = require("../master.js");

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };

const S = M.subjectById("security");
ok(!!S && S.label === "Security+" && S.gens.length >= 12, "security subject exists with " + (S ? S.gens.length : 0) + " generator families");
ok(M.subjectOfCourse("secplus-net") === "security" && M.subjectOfCourse("secplus-exam") === "security" && M.subjectOfCourse("master-security-2") === "security",
  "secplus courses and Master courses map to the security subject");
ok(M.subjectOfCourse("security") === null || M.subjectOfCourse("security") === "security", "no stray prefix collisions");

const dash = /[\u2013\u2014]/;
const checkStep = (st, tag) => {
  if (dash.test(JSON.stringify(st))) { ok(false, tag + " has an en or em dash"); return; }
  if (st.type === "numeric") {
    ok(typeof st.answer === "number" && isFinite(st.answer), tag + " numeric answer is a finite number (" + st.answer + ")");
    ok(st.prompt.length > 20 && st.explain.length > 10, tag + " numeric has prompt and explain");
  } else if (st.type === "mcq") {
    const u = new Set(st.options);
    ok(u.size === st.options.length && st.options.length >= 3, tag + " mcq options are unique (" + st.options.length + ")");
    ok(st.answer >= 0 && st.answer < st.options.length, tag + " mcq answer index in range");
  } else if (st.type === "order") {
    const u = new Set(st.items);
    ok(u.size === st.items.length && st.items.length >= 3, tag + " order items unique and enough");
  } else if (st.type === "write") {
    ok(Array.isArray(st.checks) && st.checks.length >= 3, tag + " write has checks");
    const bad = st.checks.filter((c) => {
      if (c.has) return !new RegExp(c.has, c.flags || "i").test(st.example);
      if (c.not) return new RegExp(c.not, c.flags || "i").test(st.example);
      if (c.words) { const n = String(st.example).trim().split(/\s+/).length; return n < c.words[0] || n > c.words[1]; }
      return false;
    });
    ok(!bad.length, tag + " write example passes its own checks" + (bad.length ? " (fails: " + bad.map((c) => c.label).join("; ") + ")" : ""));
  } else {
    ok(false, tag + " unexpected step type " + st.type);
  }
};

/* quiet mode: only failures and a summary per family */
const quiet = (fn) => { const log = console.log; let n = 0, bad = 0; console.log = (m) => { n++; if (/^FAIL/.test(m)) { bad++; log(m); } }; fn(); console.log = log; return { n, bad }; };

for (const fam of S.gens) {
  const res = quiet(() => {
    for (const t of [1, 3, 5, 8]) for (let i = 0; i < 25; i++) {
      const st = fam.make(M.rng("sec|" + fam.id + "|" + t + "|" + i), t);
      checkStep(st, fam.id + " t" + t + " #" + i);
    }
  });
  ok(res.bad === 0, fam.id + ": " + res.n + " assertions over 100 rolls, " + res.bad + " failures");
}

/* determinism: the same seed gives the same step */
for (const fam of S.gens) {
  const a = JSON.stringify(fam.make(M.rng("same|" + fam.id), 5));
  const b = JSON.stringify(fam.make(M.rng("same|" + fam.id), 5));
  ok(a === b, fam.id + " is deterministic for a fixed seed");
}

/* independent recomputation from the prompt text */
const recompute = quiet(() => {
  for (let i = 0; i < 200; i++) {
    const r = M.rng("rec|" + i);
    const fam = S.gens.find((g) => g.id === "subnet-hosts");
    const st = fam.make(r, 3);
    let m = /a \/(\d+) subnet/.exec(st.prompt);
    if (m) ok(st.answer === Math.pow(2, 32 - Number(m[1])) - 2, "subnet-hosts /" + m[1] + " recomputes");
    m = /needs (\d+) device addresses/.exec(st.prompt);
    if (m) { const need = Number(m[1]); let h = 2; while (Math.pow(2, h) - 2 < need) h++; ok(st.answer === 32 - h, "subnet-hosts fit " + need + " recomputes"); }
    const ks = S.gens.find((g) => g.id === "keys").make(M.rng("rk|" + i), 4);
    m = /team of (\d+) people/.exec(ks.prompt);
    if (m) ok(ks.answer === Number(m[1]) * (Number(m[1]) - 1) / 2, "keys pairwise recomputes");
    m = /The same (\d+) people/.exec(ks.prompt);
    if (m) ok(ks.answer === 2 * Number(m[1]), "keys asymmetric recomputes");
    const up = S.gens.find((g) => g.id === "uptime").make(M.rng("ru|" + i), 4);
    m = /promises ([\d.]+)% uptime/.exec(up.prompt);
    if (m) ok(Math.abs(up.answer - (100 - Number(m[1])) / 100 * 525600) < 0.11, "uptime recomputes");
  }
});
ok(recompute.bad === 0, "independent recomputation: " + recompute.n + " checks, " + recompute.bad + " failures");

/* ports answers come from the table, not prose */
const portsOk = quiet(() => {
  const fam = S.gens.find((g) => g.id === "ports");
  for (let i = 0; i < 150; i++) {
    const st = fam.make(M.rng("p|" + i), 4);
    if (st.type === "numeric") ok([21, 22, 23, 25, 53, 67, 80, 88, 123, 161, 389, 443, 445, 514, 636, 3389].includes(st.answer), "port " + st.answer + " is a real default");
  }
});
ok(portsOk.bad === 0, "ports: every numeric answer is a real default port");

/* Master courses, practice and the project brief */
const c1 = M.makeCourse("security", 1);
ok(!!c1 && c1.id === "master-security-1" && c1.units.length === 3 && c1.units.every((u) => u.lessons.length === 3), "Master 1: Security+ builds 3 units of 3 lessons");
ok(c1.unlock.after === "secplus-exam" && c1.unlock.skill === "Security+", "Master 1 unlocks after the exam week course on the Security+ skill");
ok(JSON.stringify(M.makeCourse("security", 1)) === JSON.stringify(c1), "the same Master course generates identically every time");
const graded = c1.units[0].lessons[0].steps.filter((s) => !["concept", "worked"].includes(s.type));
ok(graded.length >= 5, "a Master lesson carries " + graded.length + " graded steps");
const p = M.practice("security", 3, 8, 12345, new Set());
ok(p.steps.length === 8 && new Set(p.hashes).size === 8, "practice deals 8 distinct questions");
const p2 = M.practice("security", 3, 8, 12345, new Set(p.hashes));
ok(p2.steps.length === 8 && p2.hashes.every((h) => !p.hashes.includes(h)), "practice avoids what was just served");
const proj = M.project("security", 4, 1);
ok(!!proj && proj.steps.length === 2 && proj.steps[1].type === "write", "the security project brief builds");
checkStep(proj.steps[1], "project write");

console.log(fails ? "\n" + fails + " FAILURES" : "\nall security generator checks pass");
process.exit(fails ? 1 : 0);
