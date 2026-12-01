
const { useState, useEffect, useRef, useMemo } = React;

const LEARNER_KEY = "prexis-learner-v1";
const LIB_KEY = "prexis-library-v1";
const PREFS_KEY = "prexis-prefs-v1";
const PROJECT_KEY = "prexis-project-v1";
const SKILLS_KEY = "prexis-skills-v1";
const DECK_KEY = "prexis-deck-v1";
const SCHED_KEY = "prexis-sched-v1"; // spaced review schedule per finished lesson (SM-2)
const PSEEN_KEY = "prexis-practice-seen-v1"; // hashes of generated practice already served
const DRAFTS_KEY = "prexis-drafts-v1"; // drawings that passed a draft step, keyed course:unit:lesson:step
const DRAFT = window.PREXIS_DRAFT || null; // drafting.js: Sovereign Draft links, drawing checks, previews
const KEY_KEY = "prexis-xai-key";
const MODEL_KEY = "prexis-xai-model";
const PROVIDER_KEY = "prexis-provider";
const CLAUDE_KEY_KEY = "prexis-claude-key";
const CLAUDE_MODEL_KEY = "prexis-claude-model";
const XAI_URL = "https://api.x.ai/v1/chat/completions";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const MODELS = [
  { id: "grok-code-fast-1", label: "GROK CODE" },
  { id: "grok-4.6", label: "GROK 4.6" },
  { id: "grok-4.1-fast", label: "GROK FAST" },
];
const DEFAULT_MODEL = "grok-code-fast-1";
const CLAUDE_MODELS = [
  { id: "claude-opus-5", label: "OPUS 5" },
  { id: "claude-sonnet-5", label: "SONNET 5" },
  { id: "claude-haiku-4-5", label: "HAIKU 4.5" },
];
const DEFAULT_CLAUDE_MODEL = "claude-opus-5";
const TRY_TOPICS = [];
const TRACKS = [
  { id: "code", label: "Code" },
  { id: "web", label: "Web" },
  { id: "quant", label: "Numbers" },
  { id: "thinking", label: "Thinking" },
  { id: "writing", label: "Writing" },
  { id: "money", label: "Money" },
  { id: "drafting", label: "Drafting" },
  { id: "security", label: "Security+" },
];
const LEVEL_RANK = { Beginner: 1, Intermediate: 2, Advanced: 3, Expert: 4, Master: 5 };
const LEVELS = ["Beginner", "Intermediate", "Advanced", "Expert"];

const SKINS = [
  { id: "notebook", name: "Notebook", note: "Ruled paper, red margin", dots: ["#F7F3EA", "#1A1914", "#FFE24A"] },
  { id: "chalk", name: "Chalkboard", note: "Dark board, soft chalk", dots: ["#22332E", "#F1EEE2", "#F5D76E"] },
  { id: "terminal", name: "Terminal", note: "Phosphor on black", dots: ["#0D1117", "#E2E8E2", "#2EA043"] },
  { id: "gallery", name: "Gallery", note: "Clean white, indigo", dots: ["#FFFFFF", "#17181C", "#4F46E5"] },
];
const DEFAULT_PREFS = { skin: null, size: "m", wide: false, heads: "serif", goal: 60, onboarded: false, sound: true, haptics: true };

/* Tiny synth for feedback sounds. No assets, created lazily on first tap. */
let _audioCtx = null;
const playNotes = (notes, type, gain) => {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = _audioCtx;
    let t = ctx.currentTime;
    notes.forEach(([freq, dur]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
      t += dur * 0.85;
    });
  } catch (e) {}
};
const SFX = {
  right: () => playNotes([[660, 0.09], [880, 0.12]], "sine", 0.05),
  wrong: () => playNotes([[220, 0.16]], "square", 0.03),
  done: () => playNotes([[523, 0.1], [659, 0.1], [784, 0.18]], "sine", 0.05),
};
const HAPTIC = { right: [20], wrong: [60], done: [30, 40, 30] };

const lessonSchema = `Allowed step types:
concept: {"type":"concept","heading":"3 to 6 words","body":"2 or 3 short plain sentences teaching one idea","code":"optional short JavaScript snippet"}
worked: {"type":"worked","heading":"3 to 6 words","problem":"one concrete problem stated in a sentence","steps":["first move and the reasoning behind it","second move","final move giving the answer"],"takeaway":"one memorable sentence stating the rule used","code":"optional snippet the problem refers to"}, a worked example the learner reveals one step at a time. steps is 3 to 5 short strings that SOLVE the problem completely. Not graded.
mcq: {"type":"mcq","prompt":"one clear question","options":["a","b","c","d"],"answer":0,"explain":"1 or 2 sentences on why","code":"optional snippet the question refers to"}
numeric: {"type":"numeric","prompt":"...","answer":12.5,"tolerance":0.5,"explain":"..."} where a numeric step SHOULD also carry "gen":{"vars":{"n":[4,12,2]},"answer":"n*3","round":0} whenever the question is formulaic: vars are named [min,max,step] ranges, gen.answer is a mathjs expression over them, plus "prompt" and "explain" INSIDE gen: copies of the step prompt and explain with every rolled number written as {n}. The step-level prompt and explain stay concrete. This lets the app re-roll the question with fresh numbers forever.
order: {"type":"order","prompt":"instruction to arrange the items","items":["first","second","third","fourth"],"explain":"...","codeItems":false} where items MUST already be listed in the correct order. Set codeItems to true only when the items are lines of code.
output: {"type":"output","code":"const a = [1, 2];\\nconsole.log(a.length);","prompt":"What does this print?","expect":"2","explain":"..."} where code is valid JavaScript that runs without errors and prints via console.log, and expect is the exact printed output.
code: {"type":"code","prompt":"one small clear coding task","starter":"function add(a, b) {\\n  \\n}","tests":[{"call":"add(2, 3)","expect":5},{"call":"add(0, 0)","expect":0}],"solution":"function add(a, b) {\\n  return a + b;\\n}","explain":"1 or 2 sentences"} where tests are expressions calling the learner's JavaScript, expect is the exact return value as JSON, and solution MUST pass every test.
explore: {"type":"explore","heading":"...","body":"tell the learner what to notice as they drag","expr":"1000*(1+r)^10","variable":"r","min":0,"max":0.2,"stepSize":0.005,"label":"rate","valueLabel":"balance"} where expr is a plain math expression using only numbers and the single variable, evaluable by mathjs.
Rules: 7 or 8 steps total. Step 1 is a concept. Step 2 is a worked example ("worked") that solves one problem of the same kind the graded steps will ask, so the learner is taught the method before being tested on it. Include exactly 4 graded steps (mcq, numeric, order, output or code). If the topic is programming: use JavaScript only, include exactly one code step and at least one output step, and keep every snippet under 8 short lines. If the topic is not programming: do not use code, output or codeItems, and include one explore step only if the topic is quantitative. Every question must be solvable from the concept steps plus light reasoning. Difficulty rises gently. No trick questions. "answer" for mcq is a 0-based index. Voice: direct, specific, no cheerleading. Never use em dashes or en dashes in any text; use commas, colons, or periods instead.`;

const parseJsonLoose = (text) => {
  if (text == null) throw new Error("empty model response");
  let clean = String(text).replace(/```json|```/g, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start >= 0 && end > start) clean = clean.slice(start, end + 1);
  return JSON.parse(clean);
};

async function askGrok(prompt, { key, model, maxTokens, signal } = {}) {
  if (!key) throw new Error("NO_KEY");
  const res = await fetch(XAI_URL, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({
      model: model || DEFAULT_MODEL,
      temperature: 0.2,
      max_tokens: maxTokens || 2200,
      messages: [
        {
          role: "system",
          content: "You are Grok Code building Prexis lessons. Reply with ONLY valid JSON. No markdown fences, no preamble, no trailing commentary.",
        },
        { role: "user", content: prompt },
      ],
    }),
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch (e) { throw new Error("Bad response from xAI"); }
  if (!res.ok) {
    const msg = (data.error && (data.error.message || data.error)) || ("HTTP " + res.status);
    throw new Error(String(msg));
  }
  const text =
    (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
    data.output_text ||
    "";
  return parseJsonLoose(text);
}

async function askClaude(prompt, { key, model, maxTokens, signal } = {}) {
  if (!key) throw new Error("NO_KEY");
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: model || DEFAULT_CLAUDE_MODEL,
      // generous cap: on Opus/Sonnet 5, adaptive thinking tokens count toward max_tokens
      max_tokens: Math.max(maxTokens || 3000, 8192),
      system: "You are Claude building Prexis lessons. Reply with ONLY valid JSON. No markdown fences, no preamble, no trailing commentary.",
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch (e) { throw new Error("Bad response from Anthropic"); }
  if (!res.ok) {
    const msg = (data.error && (data.error.message || data.error)) || ("HTTP " + res.status);
    throw new Error(String(msg));
  }
  if (data.stop_reason === "refusal") throw new Error("Claude declined this request.");
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return parseJsonLoose(text);
}

const deep = (x) => JSON.parse(JSON.stringify(x));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Parameterized questions, Brilliant-style: a numeric step may carry
   gen = { vars, answer, round?, tolerance?, show? }. vars are named
   [min, max, step] ranges; answer is a mathjs expression over them;
   show holds derived values for the explain text. The step is re-rolled
   at every launch, so replays and practice runs never repeat numbers.
   Any error falls back to the authored step unchanged. */
const genFmt = (v) => {
  if (typeof v !== "number" || !isFinite(v)) return String(v);
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) && Math.abs(r) >= 1000 ? r.toLocaleString("en-US") : String(r);
};
/* Pools remember the member they served last time (per step, in plain
   localStorage) so a replay NEVER repeats the same question twice in a
   row. Storage failures fall back to a plain random pick. */
let SERVED_CACHE = null;
const pickFromPool = (s, poolLen) => {
  let idx = Math.floor(Math.random() * poolLen);
  if (poolLen < 2) return idx;
  try {
    if (!SERVED_CACHE) SERVED_CACHE = JSON.parse(localStorage.getItem("prexis-served-v1") || "{}") || {};
    const key = (s.type + ":" + String(s.prompt || "").slice(0, 60)).toLowerCase();
    if (idx === SERVED_CACHE[key]) idx = (idx + 1) % poolLen;
    SERVED_CACHE[key] = idx;
    const keys = Object.keys(SERVED_CACHE);
    if (keys.length > 400) keys.slice(0, 100).forEach((k) => delete SERVED_CACHE[k]);
    localStorage.setItem("prexis-served-v1", JSON.stringify(SERVED_CACHE));
  } catch (e) {}
  return idx;
};

const rollStep = (s) => {
  if (!s || !s.gen) return s;
  try {
    // variant pools (mcq, code, order): rotate through authored alternates
    if (Array.isArray(s.gen.variants) && s.gen.variants.length && ["mcq", "code", "order"].includes(s.type)) {
      const pool = [null, ...s.gen.variants];
      const v = pool[pickFromPool(s, pool.length)];
      if (!v) return s;
      if (s.type === "mcq") {
        if (!v.prompt || !Array.isArray(v.options) || v.options.length < 3 || typeof v.answer !== "number" || v.answer < 0 || v.answer >= v.options.length) return s;
        return { ...s, prompt: v.prompt, options: v.options, answer: v.answer, explain: v.explain || s.explain, code: v.code !== undefined ? v.code : s.code, rolled: true };
      }
      if (s.type === "code") {
        if (!v.prompt || !v.starter || !v.solution || !Array.isArray(v.tests) || !v.tests.length) return s;
        return { ...s, prompt: v.prompt, starter: v.starter, tests: v.tests, solution: v.solution, explain: v.explain || s.explain, rolled: true };
      }
      if (!v.prompt || !Array.isArray(v.items) || v.items.length < 3) return s;
      return { ...s, prompt: v.prompt, items: v.items, explain: v.explain || s.explain, codeItems: v.codeItems !== undefined ? v.codeItems : s.codeItems, rolled: true };
    }
    if ((s.type !== "numeric" && s.type !== "output") || (!s.gen.vars && !s.gen.pick)) return s;
    const vals = {};
    for (const [k, spec] of Object.entries(s.gen.vars || {})) {
      const [min, max, st] = spec.map(Number);
      const count = Math.floor((max - min) / st + 1e-9) + 1;
      vals[k] = Math.round((min + st * Math.floor(Math.random() * count)) * 1e6) / 1e6;
    }
    const shown = { ...vals };
    for (const [k, list] of Object.entries(s.gen.pick || {})) {
      shown[k] = list[Math.floor(Math.random() * list.length)];
    }
    for (const [k, expr] of Object.entries(s.gen.show || {})) {
      const v = math.evaluate(expr, { ...vals });
      shown[k] = Math.round(v * 100) / 100;
    }
    const sub = (t) => (typeof t === "string" ? t.replace(/\{(\w+)\}/g, (m, k) => (k in shown ? genFmt(shown[k]) : m)) : t);
    // templates live inside gen so the authored concrete text is the fallback
    if (s.type === "output") {
      return {
        ...s,
        prompt: sub(s.gen.prompt || s.prompt),
        code: sub(s.gen.code || s.code),
        expect: sub(s.gen.expect != null ? s.gen.expect : s.expect),
        explain: sub(s.gen.explain || s.explain),
        rolled: true,
      };
    }
    const ans = math.evaluate(s.gen.answer, { ...vals });
    if (typeof ans !== "number" || !isFinite(ans)) return s;
    const digits = s.gen.round != null ? s.gen.round : 2;
    const answer = Math.round(ans * Math.pow(10, digits)) / Math.pow(10, digits);
    shown.A = answer;
    const out = { ...s, prompt: sub(s.gen.prompt || s.prompt), explain: sub(s.gen.explain || s.explain), answer, rolled: true };
    if (s.gen.tolerance != null) out.tolerance = s.gen.tolerance;
    return out;
  } catch (e) {
    return s;
  }
};

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const fmt = (n) => {
  if (n === null || n === undefined) return "…";
  const a = Math.abs(n);
  if (a >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (a >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return Number(n.toPrecision(3)).toString();
};
/* Build-along project: a real page the learner grows lesson by lesson.
   Rendered in a sandboxed iframe (same-origin for measuring, scripts
   never run). Checks are measured from the RENDERED page, not matched
   as strings, except cssContains which reads the stylesheet text. */
const DEFAULT_PROJECT = {
  html: "<h1>My site</h1>\n<p>Built one lesson at a time.</p>",
  css: "/* Your styles grow here, lesson by lesson. */\nbody {\n  font-family: system-ui, sans-serif;\n  margin: 24px;\n}",
};
const buildDoc = (p) =>
  '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + (p.css || "") + "</style></head><body>" + (p.html || "") + "</body></html>";
/* The page as the browser parses it, without rendering or running
   anything (DOMParser documents never fetch, paint or execute). Selector
   checks read this, so a script tag counts even though the preview
   strips it. */
const sourceDoc = (p) => {
  try { return new DOMParser().parseFromString(buildDoc(p), "text/html"); } catch (e) { return null; }
};
/* Remote means the browser can fetch it from anywhere. Anything else
   (hero.jpg, /src/main.js) is a file the one-page Workshop cannot hold. */
const isRemoteRef = (u) => /^\s*(https?:|data:|blob:|\/\/)/i.test(String(u || ""));
const isLocalRef = (u) => { const v = String(u || "").trim(); return !!v && !isRemoteRef(v) && !/^(#|mailto:|tel:|javascript:)/i.test(v); };
const placeholderImg = (name) => {
  const n = String(name || "image").split(/[\s,]/)[0].split("/").pop().slice(0, 40).replace(/[<>&"']/g, "");
  return "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#ecebe6"/>' +
    '<text x="160" y="84" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#666">' + n + '</text>' +
    '<text x="160" y="106" font-family="sans-serif" font-size="11" text-anchor="middle" fill="#888">file not in the Workshop</text></svg>');
};
const cssLocalUrls = (css) => String(css || "")
  .replace(/@import\s+(url\()?\s*['"]?(?!https?:|data:|\/\/)[^'");]+['"]?\s*\)?[^;]*;/gi, "")
  .replace(/url\(\s*(['"]?)(?!data:|https?:|blob:|\/\/|#)([^'")]*)\1\s*\)/gi, 'url("data:,")');
/* What the live preview shows. It is the learner's page with everything
   that cannot work in a one-page, script-free sandbox taken out, so the
   app console stays clean and nothing in the frame can reach Prexis:
   scripts, inline handlers and javascript: URLs are removed (the sandbox
   blocks them anyway), link/base/CSP meta tags are dropped, links stop
   navigating the frame, and local image files show a labeled placeholder. */
const previewDoc = (p) => {
  const d = sourceDoc({ html: p.html, css: cssLocalUrls(p.css) });
  if (!d) return buildDoc({ html: "", css: "" });
  d.querySelectorAll("script, link, base, meta[http-equiv], object, embed, noscript").forEach((el) => el.remove());
  d.querySelectorAll("*").forEach((el) => {
    Array.from(el.attributes).forEach((a) => {
      const n = a.name.toLowerCase();
      if (n.startsWith("on") || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
    });
    const tag = el.tagName;
    if ((tag === "A" || tag === "AREA") && el.hasAttribute("href")) {
      const h = el.getAttribute("href");
      if (!/^#/.test(h)) { el.setAttribute("data-href", h); el.setAttribute("href", "#"); }
      el.removeAttribute("target");
    }
    if (tag === "FORM") { el.removeAttribute("action"); el.setAttribute("method", "get"); }
    if (tag === "IMG" && isLocalRef(el.getAttribute("src"))) el.setAttribute("src", placeholderImg(el.getAttribute("src")));
    if ((tag === "IMG" || tag === "SOURCE") && el.hasAttribute("srcset")) {
      const ss = el.getAttribute("srcset");
      if (ss.split(",").some((c) => isLocalRef(c.trim().split(/\s+/)[0]))) {
        if (tag === "SOURCE") el.setAttribute("srcset", placeholderImg(ss)); else el.removeAttribute("srcset");
      }
    }
    if (tag === "IFRAME" || tag === "VIDEO" || tag === "AUDIO" || tag === "SOURCE" || tag === "TRACK") {
      if (isLocalRef(el.getAttribute("src"))) el.removeAttribute("src");
    }
    if (el.hasAttribute("poster") && isLocalRef(el.getAttribute("poster"))) el.removeAttribute("poster");
    if (el.hasAttribute("style")) el.setAttribute("style", cssLocalUrls(el.getAttribute("style")));
  });
  return "<!DOCTYPE html>" + d.documentElement.outerHTML;
};
/* Learner HTML minus comments, so a word inside <!-- --> or a JS comment
   never passes (or fails) a code check. */
const stripComments = (html) => String(html || "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, a, body, b) =>
    a + body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1") + b);

/* Content-Security-Policy review. Export puts a CSP meta tag in the head,
   where browsers enforce it, so a policy that forgets the page's own
   inline style or scripts silently breaks the exported site. This lists
   what the policy would block, in plain words. */
const cspPolicyOf = (html) => {
  const m = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*?http-equiv\s*=\s*["']?content-security-policy["']?(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(stripComments(html));
  if (!m) return null;
  const cm = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[0]);
  const dirs = {};
  String(cm ? (cm[1] != null ? cm[1] : cm[2]) : "").split(";").forEach((part) => {
    const t = part.trim().split(/\s+/).filter(Boolean);
    if (t.length) dirs[t[0].toLowerCase()] = t.slice(1).map((s) => s.toLowerCase());
  });
  return dirs;
};
const cspAllows = (list, what) => {
  if (!list) return true; // no directive and no default-src: not restricted
  if (list.includes("'none'") && list.length === 1) return false;
  if (what.inline) {
    const nonceOrHash = list.some((s) => /^'(nonce-|sha256-|sha384-|sha512-)/.test(s));
    return list.includes("'unsafe-inline'") && !nonceOrHash;
  }
  if (what.self) return list.includes("'self'") || list.includes("*");
  if (what.host) {
    const h = what.host;
    return list.some((s) => s === "*" || s === "https:" ||
      s.replace(/^https?:\/\//, "").replace(/\/.*$/, "") === h ||
      (s.replace(/^https?:\/\//, "").startsWith("*.") && h.endsWith(s.replace(/^https?:\/\//, "").slice(1))));
  }
  return true;
};
const cspIssues = (p) => {
  const html = String((p && p.html) || "");
  const dirs = cspPolicyOf(html);
  if (!dirs) return [];
  const src = (name) => dirs[name] || dirs["default-src"] || null;
  const out = [];
  const clean = stripComments(html);
  const scripts = [...clean.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const isJs = (attrs) => { const t = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs); return !t || /^(module|text\/javascript|application\/javascript)$/i.test(t[1]); };
  const hostOf = (u) => { try { return new URL(u, "https://x.invalid/").host; } catch (e) { return ""; } };
  if ((String(p.css || "").trim() || /\sstyle\s*=/i.test(clean)) && !cspAllows(src("style-src"), { inline: true }))
    out.push("style-src blocks your inline styles, so the exported page loses all its CSS. Add 'unsafe-inline' to style-src.");
  if (scripts.some((s) => isJs(s[1]) && !/\bsrc\s*=/i.test(s[1]) && s[2].trim()) && !cspAllows(src("script-src"), { inline: true }))
    out.push("script-src blocks your inline scripts, so buttons and toggles stop working. Add 'unsafe-inline' to script-src.");
  const scriptHosts = new Set();
  scripts.forEach((s) => {
    const sm = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(s[1]);
    if (sm && /^https?:|^\/\//i.test(sm[1])) scriptHosts.add(hostOf(sm[1]));
    if (sm && !isRemoteRef(sm[1]) && !cspAllows(src("script-src"), { self: true })) scriptHosts.add("'self'");
    [...s[2].matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)["'](https?:\/\/[^"']+)["']/g)].forEach((m) => scriptHosts.add(hostOf(m[1])));
  });
  scriptHosts.forEach((h) => {
    if (h === "'self'") out.push("script-src does not include 'self', so your own script files are blocked.");
    else if (h && !cspAllows(src("script-src"), { host: h })) out.push("script-src does not allow https://" + h + ", so scripts you import from it are blocked.");
  });
  const imgHosts = new Set();
  let localImg = false, dataImg = false;
  [...clean.matchAll(/<(?:img|source)\b[^>]*>/gi)].forEach((m) => {
    const tag = m[0];
    const urls = [];
    const s1 = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(tag); if (s1) urls.push(s1[1]);
    const s2 = /\bsrcset\s*=\s*["']([^"']+)["']/i.exec(tag); if (s2) s2[1].split(",").forEach((c) => urls.push(c.trim().split(/\s+/)[0]));
    urls.forEach((u) => { if (/^data:/i.test(u)) dataImg = true; else if (/^https?:|^\/\//i.test(u)) imgHosts.add(hostOf(u)); else if (u) localImg = true; });
  });
  const iconData = /<link\b[^>]*rel\s*=\s*["']?[^"'>]*icon[^>]*href\s*=\s*["']?data:/i.test(clean);
  const imgList = src("img-src");
  const blockedImg = [...imgHosts].filter((h) => h && !cspAllows(imgList, { host: h }));
  if (blockedImg.length) out.push("img-src does not allow " + blockedImg.map((h) => "https://" + h).join(", ") + ", so those images will not load. Add https: or the host to img-src.");
  if ((dataImg || iconData) && imgList && !imgList.includes("data:")) out.push("img-src does not allow data:, so your inline icon or images are blocked. Add data: to img-src.");
  if (localImg && !cspAllows(imgList, { self: true })) out.push("img-src does not include 'self', so your own image files are blocked.");
  const fetches = [...clean.matchAll(/\bfetch\s*\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
  const conn = src("connect-src");
  fetches.forEach((u) => {
    if (/^https?:\/\//i.test(u)) { const h = hostOf(u); if (!cspAllows(conn, { host: h })) out.push("connect-src does not allow https://" + h + ", so fetch to it is blocked."); }
    else if (!cspAllows(conn, { self: true })) out.push("connect-src does not include 'self', so fetch(\"" + u + "\") is blocked.");
  });
  return [...new Set(out)];
};
/* Files the page asks for that a one-file export cannot include. */
const localFilesOf = (p) => {
  const d = sourceDoc(p);
  if (!d) return [];
  const out = new Set();
  d.querySelectorAll("img[src], script[src], source[src], video[src], audio[src], iframe[src]").forEach((el) => { const v = el.getAttribute("src"); if (isLocalRef(v)) out.add(v.trim()); });
  d.querySelectorAll("img[srcset], source[srcset]").forEach((el) => el.getAttribute("srcset").split(",").forEach((c) => { const v = c.trim().split(/\s+/)[0]; if (isLocalRef(v)) out.add(v); }));
  d.querySelectorAll("link[href]").forEach((el) => { const rel = (el.getAttribute("rel") || "").toLowerCase(); const v = el.getAttribute("href"); if (/icon|preload|stylesheet|manifest/.test(rel) && isLocalRef(v)) out.add(v.trim()); });
  return [...out];
};

/* Link fields. Prexis cannot visit the address, so it checks the shape:
   an https URL, and for some fields the kind of host it should be. */
const URL_RE = /^https:\/\/[^\s/]+\.[^\s]+$/i;
const DEPLOY_HOSTS = /(^|\.)(netlify\.app|vercel\.app|github\.io|pages\.dev|onrender\.com|surge\.sh|web\.app|firebaseapp\.com|gitlab\.io|fly\.dev)$/i;
const urlProblem = (v, kind) => {
  const s = String(v || "").trim();
  if (!s) return "Paste the address.";
  if (!URL_RE.test(s)) return "It needs to start with https:// and be a full address.";
  let u;
  try { u = new URL(s); } catch (e) { return "That is not a valid address."; }
  const host = u.hostname.toLowerCase();
  if (/^(localhost|127\.|10\.|192\.168\.)/.test(host) || /(^|\.)(example\.(com|org|net)|test|invalid|local)$/.test(host)) return "Use your real public address, not a local or example one.";
  if (!/\.[a-z]{2,}$/i.test(host)) return "The address needs a real domain ending, like .com or .app.";
  const segs = u.pathname.split("/").filter(Boolean);
  if (kind === "repo") {
    if (host !== "github.com" || segs.length < 2) return "Use your repository address, like https://github.com/you/my-site.";
  } else if (kind === "ci") {
    const run = segs[2] === "actions" && segs[3] === "runs" && /^\d+$/.test(segs[4] || "");
    const checks = (segs[2] === "pull" || segs[2] === "commit") && segs[4] === "checks";
    if (host !== "github.com" || !(run || checks))
      return "Use the link to a GitHub Actions run, like https://github.com/you/my-site/actions/runs/123456.";
  } else if (kind === "site") {
    if (host === "github.com" || host === "www.github.com") return "That is your code on GitHub. Paste the address where the site itself is live.";
    if (/(^|\.)app\.netlify\.com$|(^|\.)vercel\.com$/.test(host)) return "That is the host dashboard. Paste the public address of your site.";
  } else if (kind === "domain") {
    if (DEPLOY_HOSTS.test(host) || host === "github.com") return "That is the free host address. Paste your own custom domain, like https://casaverde.com.";
  }
  return null;
};
/* Export the Workshop site as one self-contained index.html. Title, meta,
   link and base tags the learner wrote at the top of the page move into
   the head so the file is ready for any static host. */
const exportDoc = (p) => {
  let body = String((p && p.html) || "");
  const head = [];
  // attribute values may contain ">" (an inline SVG icon does), so match quoted values whole
  body = body.replace(/<title\b[^>]*>[\s\S]*?<\/title>|<(?:meta|link|base)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (m) => { head.push(m); return ""; });
  const hasCharset = head.some((t) => /charset/i.test(t));
  const hasViewport = head.some((t) => /name=["']?viewport/i.test(t));
  const hasTitle = head.some((t) => /^<title/i.test(t));
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(body);
  const title = h1 ? h1[1].replace(/<[^>]+>/g, "").trim() : "My site";
  const lines = [];
  if (!hasCharset) lines.push('<meta charset="utf-8">');
  if (!hasViewport) lines.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  if (!hasTitle) lines.push("<title>" + (title || "My site") + "</title>");
  return "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" + lines.concat(head.map((t) => t.trim())).join("\n") +
    "\n<style>\n" + String((p && p.css) || "") + "\n</style>\n</head>\n<body>\n" + body.trim() + "\n</body>\n</html>\n";
};
const downloadSite = (p) => {
  const blob = new Blob([exportDoc(p)], { type: "text/html" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "index.html";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
/* Is an element hidden from people (but still in the page)? */
const visuallyHidden = (el, win) => {
  if (!el || !win) return false;
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.hidden) return true;
    const cs = win.getComputedStyle(n);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return true;
  }
  const r = el.getBoundingClientRect();
  const cs = win.getComputedStyle(el);
  if (r.width <= 1 && r.height <= 1) return true;
  if (r.right <= 0 || r.bottom <= 0) return true;
  if (/rect\(0/.test(cs.clip || "") || /inset\(50%|inset\(100%/.test(cs.clipPath || "")) return true;
  return false;
};
/* doc/win: the rendered preview (for computed styles and visibility).
   extra.src: the parsed source page (for selectors), so tags the preview
   strips, like script and link, still count. */
/* WCAG contrast of an element's text against the first solid background
   behind it (white when none is set). Semi-transparent colors are blended. */
const parseRgb = (v) => {
  const m = /rgba?\(([^)]+)\)/.exec(String(v || ""));
  if (!m) return null;
  const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
};
const lumOf = ({ r, g, b }) => {
  const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
const contrastOf = (el, win) => {
  const layers = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const bg = parseRgb(win.getComputedStyle(n).backgroundColor);
    if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 1) break; }
  }
  let under = { r: 255, g: 255, b: 255, a: 1 };
  for (let i = layers.length - 1; i >= 0; i--) under = blend(layers[i], under);
  let fg = parseRgb(win.getComputedStyle(el).color) || { r: 0, g: 0, b: 0, a: 1 };
  if (fg.a < 1) fg = blend(fg, under);
  const a = lumOf(fg), b = lumOf(under);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

/* Write steps: free text graded by plain checks (word range, patterns
   that must or must not appear, sentence length, line count, a real
   rewrite of the draft) plus self checks the learner ticks. */
const wordsIn = (t) => String(t || "").trim().split(/\s+/).filter(Boolean).length;
const normText = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
const runWriteChecks = (text, checks, starter, self) =>
  (checks || []).map((c, i) => {
    try {
      const t = String(text || "");
      if (c.confirm) return { label: c.label, pass: !!(self && self[i]) };
      // generated content adds chars (length), dom (parsed HTML) and json checks
      if (MASTER && (c.chars || c.dom || c.json)) return { label: c.label, pass: !!MASTER.extraCheck(t, c) };
      if (c.words) { const n = wordsIn(t); return { label: c.label, pass: n >= c.words[0] && n <= c.words[1] }; }
      if (c.has) return { label: c.label, pass: new RegExp(c.has, c.flags || "").test(t) };
      if (c.not) return { label: c.label, pass: t.trim().length > 0 && !new RegExp(c.not, c.flags || "").test(t) };
      if (c.maxSentence) {
        const parts = t.split(/[.!?]+(?=\s|$)|\n+/).map((x) => x.trim()).filter(Boolean);
        return { label: c.label, pass: parts.length > 0 && parts.every((x) => wordsIn(x) <= c.maxSentence) };
      }
      if (c.lines) return { label: c.label, pass: t.split("\n").filter((x) => x.trim()).length >= c.lines };
      if (c.changed) return { label: c.label, pass: t.trim().length > 0 && normText(t) !== normText(starter) };
      return { label: c.label, pass: false };
    } catch (e) {
      return { label: c.label, pass: false };
    }
  });

const runBuildChecks = (doc, win, checks, cssText, extra) =>
  (checks || []).map((c, i) => {
    try {
      const x = extra || {};
      // self check: the learner ticks it after doing the work outside Prexis
      if (c.confirm) return { label: c.label, pass: !!(x.self && x.self[i]) };
      // paste a link: an https URL of the right kind (optional ones may stay empty)
      if (c.url) {
        const v = String((x.links && x.links[c.url]) || "").trim();
        return { label: c.label, pass: v ? !urlProblem(v, c.kind) : !!c.optional };
      }
      if (c.cssContains) {
        const hit = String(cssText || "").includes(c.cssContains);
        return { label: c.label, pass: c.negate ? !hit : hit };
      }
      if (c.htmlContains) {
        const hit = (c.raw ? String(x.html || "") : stripComments(x.html)).includes(c.htmlContains);
        return { label: c.label, pass: c.negate ? !hit : hit };
      }
      if (c.htmlMatch) {
        const hit = new RegExp(c.htmlMatch, c.flags || "").test(stripComments(x.html));
        return { label: c.label, pass: c.negate ? !hit : hit };
      }
      if (c.cspOk) {
        const has = !!cspPolicyOf(x.html);
        return { label: c.label, pass: has && cspIssues({ html: x.html, css: cssText }).length === 0 };
      }
      const rendered = c.style || c.invisible || c.contrastMin;
      const root = rendered || !x.src ? doc : x.src;
      const els = Array.from(root.body.querySelectorAll(c.sel));
      let pass = false;
      if (c.invisible) pass = els.length > 0 && els.every((el) => visuallyHidden(el, win));
      else if (c.none) pass = els.length === 0;
      else if (c.exists) pass = els.length > 0;
      else if (c.count) pass = els.length >= c.count;
      else if (c.attr && c.every) pass = els.length > 0 && els.every((el) => { const v = (el.getAttribute(c.attr) || "").trim(); return c.match ? new RegExp(c.match, "i").test(v) : v.length > 0; });
      else if (c.attr) pass = els.some((el) => { const v = el.getAttribute(c.attr) || ""; if (c.match) return new RegExp(c.match, "i").test(v.trim()); return c.contains ? v.includes(c.contains) : v.trim().length > 0; });
      else if (c.style) pass = els.length > 0 && els[c.every ? "every" : "some"]((el) => {
        const v = win.getComputedStyle(el)[c.style];
        if (c.equals) return v === c.equals;
        if (c.minPx != null && c.maxPx != null) return parseFloat(v) >= c.minPx && parseFloat(v) <= c.maxPx;
        if (c.minPx != null) return parseFloat(v) >= c.minPx;
        if (c.maxPx != null) return parseFloat(v) <= c.maxPx;
        if (c.not) return v !== c.not;
        return false;
      });
      else if (c.textMin) pass = els.some((el) => (el.textContent || "").trim().length >= c.textMin);
      else if (c.textMax) pass = els.length > 0 && els.every((el) => { const n = (el.textContent || "").trim().length; return n > 0 && n <= c.textMax; });
      else if (c.max != null) pass = els.length >= (c.min || 0) && els.length <= c.max;
      else if (c.wordsMin) pass = els.length > 0 && els.every((el) => wordsIn(el.textContent) >= c.wordsMin);
      else if (c.textNot) pass = els.length > 0 && els.every((el) => !new RegExp(c.textNot, "i").test((el.textContent || "").trim()));
      else if (c.jsonKeys) pass = els.length > 0 && els.every((el) => {
        // JSON-LD: every block parses and carries the keys (and @type) asked for
        const o = JSON.parse(el.textContent || "");
        return !!o && typeof o === "object" && c.jsonKeys.every((k) => k in o) && (!c.jsonType || String(o["@type"]) === c.jsonType);
      });
      else if (c.contrastMin) pass = els.length > 0 && els.every((el) => contrastOf(el, win) >= c.contrastMin);
      return { label: c.label, pass };
    } catch (e) {
      return { label: c.label, pass: false };
    }
  });

const dayStr = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + (offset || 0));
  return d.toISOString().slice(0, 10);
};
const topicKey = (t) => String(t || "").trim().toLowerCase().slice(0, 40);

/* Profile-scoped storage: every key is prefixed by the active profile.
   The default profile keeps the empty prefix so existing data survives. */
let STORE_PREFIX = "";
const PROFILES_KEY = "prexis-profiles-v1";
const rawStorage = {
  async get(key) {
    try {
      if (window.storage && window.storage.get) return window.storage.get(key);
    } catch (e) {}
    try {
      const v = localStorage.getItem(key);
      return v ? { value: v } : null;
    } catch (e) { return null; }
  },
  async set(key, value) {
    try {
      if (window.storage && window.storage.set) return window.storage.set(key, value);
    } catch (e) {}
    try { localStorage.setItem(key, value); } catch (e) {}
  },
};
const storage = {
  get: (key) => rawStorage.get(STORE_PREFIX + key),
  set: (key, value) => rawStorage.set(STORE_PREFIX + key, value),
};

const runJS = async (code) => {
  const logs = [];
  const fake = {
    log: (...a) => logs.push(a.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(" ")),
  };
  try {
    const fn = new Function("console", code);
    const ret = fn(fake);
    if (ret && typeof ret.then === "function") await ret;
    await Promise.resolve();
    await Promise.resolve();
    return { ok: true, logs, error: null };
  } catch (e) {
    return { ok: false, logs, error: String(e) };
  }
};

const runOneTest = async (userCode, t) => {
  try {
    const fn = new Function("console", userCode + "\n;return (" + t.call + ");");
    let got = fn({ log: () => {} });
    if (got && typeof got.then === "function") got = await got;
    const pass = JSON.stringify(got) === JSON.stringify(t.expect);
    return { call: t.call, expect: t.expect, got, pass, error: null };
  } catch (e) {
    return { call: t.call, expect: t.expect, got: undefined, pass: false, error: String(e) };
  }
};

const runTests = async (userCode, tests) => {
  const out = [];
  for (const t of tests || []) out.push(await runOneTest(userCode, t));
  return out;
};

/* ---------------- built-in curriculum (content.js) ---------------- */
const CONTENT = (window.PREXIS_CONTENT && Array.isArray(window.PREXIS_CONTENT.courses))
  ? window.PREXIS_CONTENT
  : { courses: [], quickPicks: [] };

/* Order steps whose items partly commute carry groups (index lists that may
   appear in any order). Saved copies of built-in lessons predate the field,
   so look it up from the curriculum by prompt. */
const ORDER_META = (() => {
  const m = {};
  CONTENT.courses.forEach((c) => c.units.forEach((u) => u.lessons.forEach((l) => (l.steps || []).forEach((st) => {
    if (st && st.type === "order" && (st.groups || st.orderNote)) m[st.prompt] = { groups: st.groups || null, orderNote: st.orderNote || "" };
  }))));
  return m;
})();
const orderMetaOf = (st) => {
  const m = ORDER_META[st.prompt] || {};
  return { groups: st.groups || m.groups || null, orderNote: st.orderNote || m.orderNote || "" };
};
const orderOk = (st, seq) => {
  if (!Array.isArray(st.items) || seq.length !== st.items.length) return false;
  const { groups } = orderMetaOf(st);
  const slot = st.items.map((_, i) => i);
  (groups || []).forEach((g) => g.forEach((i) => { slot[i] = "g" + g[0]; }));
  return seq.every((it, i) => {
    if (it === st.items[i]) return true;
    const j = st.items.indexOf(it);
    return j >= 0 && slot[j] === slot[i];
  });
};

const STOP_WORDS = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "my", "me", "how", "do", "i", "want", "learn", "learning", "about", "with", "what", "is"]);
const tokensOf = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));

const LESSON_INDEX = (() => {
  const out = [];
  CONTENT.courses.forEach((c) =>
    c.units.forEach((u, ui) =>
      u.lessons.forEach((l, li) => {
        const words = new Set([...tokensOf(l.title), ...(l.keywords || []).map((k) => String(k).toLowerCase()), ...tokensOf(c.subject)]);
        out.push({ courseId: c.id, u: ui, l: li, title: l.title, level: c.level || "Beginner", words });
      })
    )
  );
  return out;
})();

/* Score a typed topic against the built-in library. 1 = every word matched. */
function findLocalLesson(topic, preferredLevel, skipCourse) {
  const tw = tokensOf(topic);
  if (!tw.length) return null;
  const raw = String(topic || "").toLowerCase();
  const want = LEVEL_RANK[preferredLevel] || 0;
  let best = null, bestScore = 0;
  LESSON_INDEX.forEach((e) => {
    if (skipCourse && skipCourse(e.courseId)) return;
    let hit = 0;
    tw.forEach((w) => { if (e.words.has(w)) hit += 1; });
    let score = tw.length ? hit / tw.length : 0;
    if (e.title.toLowerCase() === raw) score = 1;
    else if (e.title.toLowerCase().includes(raw) || raw.includes(e.title.toLowerCase())) score = Math.max(score, 0.86);
    if (want) {
      const have = LEVEL_RANK[e.level] || 1;
      if (have === want) score += 0.06;
      else score -= Math.min(0.12, Math.abs(have - want) * 0.04);
    }
    if (score > bestScore) { bestScore = score; best = e; }
  });
  return best ? { ...best, score: bestScore } : null;
}

/* Greedy reorder so two cards of the same topic never sit adjacent. */
const interleaveByTopic = (cards) => {
  const pool = [...cards];
  const out = [];
  while (pool.length) {
    let i = pool.findIndex((c) => !out.length || topicKey(c.topic) !== topicKey(out[out.length - 1].topic));
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
};

/* An AI-written review variant must match the original's type and pass
   the same mechanical checks curated content does, or it is discarded. */
const validVariant = async (orig, v) => {
  if (!v || v.type !== orig.type) return false;
  if (v.type === "mcq") return !!v.prompt && Array.isArray(v.options) && v.options.length >= 3 && typeof v.answer === "number" && v.answer >= 0 && v.answer < v.options.length;
  if (v.type === "numeric") return !!v.prompt && typeof v.answer === "number" && isFinite(v.answer);
  if (v.type === "order") return !!v.prompt && Array.isArray(v.items) && v.items.length >= 3;
  if (v.type === "output") {
    if (!v.code || v.expect === undefined) return false;
    const r = await runJS(v.code);
    return r.ok && r.logs.join("\n").trim() === String(v.expect).trim();
  }
  if (v.type === "code") {
    if (!v.solution || !v.starter || !Array.isArray(v.tests) || !v.tests.length) return false;
    const res = await runTests(v.solution, v.tests);
    return res.length > 0 && res.every((r) => r.pass);
  }
  return false;
};

/* Master levels (master.js): endless generated levels after Expert. They
   are rebuilt from a seed on every load, never stored in the library, so
   saved progress ("master-web-2:0:3") always maps to the same lessons. */
const MASTER = window.PREXIS_MASTER || null;
const isMaster = (c) => !!(c && (c.master || /^master-[a-z]+-\d+$/.test(String(c.id || ""))));
const stripMaster = (lib) => ({ ...lib, courses: (lib.courses || []).filter((c) => !isMaster(c)) });
const masterCache = {};
const masterCourse = (sid, n) => {
  const k = sid + ":" + n;
  if (!masterCache[k]) masterCache[k] = MASTER.makeCourse(sid, n);
  return masterCache[k];
};
const masterById = (id) => {
  const m = /^master-([a-z]+)-(\d+)$/.exec(String(id || ""));
  return m && MASTER && MASTER.subjectById(m[1]) ? masterCourse(m[1], Number(m[2])) : null;
};
// highest Master number per subject that has any saved progress
const masterReach = (progress) => {
  const out = {};
  Object.keys(progress || {}).forEach((k) => {
    const m = /^master-([a-z]+)-(\d+):/.exec(k);
    if (m) out[m[1]] = Math.max(out[m[1]] || 0, Number(m[2]));
  });
  return out;
};
// library view: stored courses plus Master 1 .. (highest reached + 1) per subject
const withMaster = (lib, progress) => {
  if (!MASTER) return lib;
  const reach = masterReach(progress);
  const add = [];
  MASTER.SUBJECTS.forEach((S) => {
    const top = (reach[S.id] || 0) + 1;
    for (let n = 1; n <= top; n++) add.push(masterCourse(S.id, n));
  });
  return { ...lib, courses: [...(lib.courses || []).filter((c) => !isMaster(c)), ...add] };
};

const contentLessonAt = (courseId, u, l) => {
  const c = CONTENT.courses.find((x) => x.id === courseId) || masterById(courseId);
  return c && c.units[u] && c.units[u].lessons[l] ? c.units[u].lessons[l] : null;
};

const contentCourses = () =>
  CONTENT.courses.map((c) => ({
    id: c.id,
    subject: c.subject,
    level: c.level,
    title: c.title,
    track: c.track || null,
    prereq: c.prereq || null,
    unlock: c.unlock || null,
    blurb: c.blurb || "",
    soon: c.soon || null,
    complete: !!c.complete,
    skills: c.skills || [],
    rev: c.rev || null,
    builtin: true,
    units: c.units.map((u) => ({
      title: u.title,
      lessons: u.lessons.map((l) => ({
        title: l.title,
        status: "ready",
        steps: deep(l.steps),
        flagged: 0,
        skills: l.skills || [],
        difficulty: l.difficulty || 1,
      })),
    })),
  }));

/* Merge built-in courses into a stored library, honoring deletions. */
const withBuiltins = (lib) => {
  const hidden = lib.hiddenBuiltins || [];
  const courses = (lib.courses || []).filter((c) => c.id !== "seed-js" && !isMaster(c));
  contentCourses().forEach((cc) => {
    const have = courses.find((c) => c.id === cc.id);
    // saved copies of built-in courses pick up new level/track/gating metadata
    if (have) ["level", "track", "prereq", "unlock", "blurb", "soon"].forEach((k) => { if (cc[k] != null) have[k] = cc[k]; });
    else if (!hidden.includes(cc.id)) courses.push(cc);
    // a revised built-in course refreshes the steps of its authored lessons
    // (matched by title, so moved lessons still match). Progress is keyed by
    // position and untouched; lessons the learner added keep their steps.
    if (have && cc.rev && have.rev !== cc.rev) {
      const byTitle = {};
      cc.units.forEach((u) => u.lessons.forEach((l) => { byTitle[l.title] = l; }));
      have.units.forEach((u) => u.lessons.forEach((l) => {
        const src = byTitle[l.title];
        if (src) { l.steps = deep(src.steps); l.status = "ready"; l.flagged = 0; }
      }));
      have.rev = cc.rev;
    }
  });
  // retro-tidy prose in previously generated lessons (whitespace only, never code)
  courses.forEach((c) => {
    c.title = tidyStr(c.title);
    c.subject = tidyStr(c.subject);
    c.units.forEach((u) =>
      u.lessons.forEach((l) => {
        l.title = tidyStr(l.title);
        if (Array.isArray(l.steps)) tidyLesson({ title: l.title, steps: l.steps });
        // migrate lessons written by the retired keyless shell: it glued the
        // lesson title onto the subject ("The one idea CSS animations is
        // easier when..."), so rebuild them with the per-title generator
        const first = Array.isArray(l.steps) && l.steps.length ? l.steps[0] : null;
        if (l.status === "ready" && first && first.type === "concept" &&
            (first.heading === "Start from one rule" || first.heading === "Name the moving part")) {
          const rebuilt = localCourseLesson(c.subject || c.title, l.title, c.level || "Beginner");
          const differs = rebuilt.steps[0] && rebuilt.steps[0].heading !== first.heading;
          const retired = / is easier when you can state one rule/.test(first.body || "");
          if (differs || retired) { l.steps = rebuilt.steps; l.flagged = 0; }
        }
      })
    );
  });
  return { ...lib, courses };
};

/* ---------------- local teacher (no API required) ---------------- */
function localLesson(topic, level) {
  const t = topic.trim();
  const lower = t.toLowerCase();
  const slug = t.replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim().slice(0, 42) || "This idea";
  const isCode = /code|script|function|array|async|react|html|css|debug|program|loop|object|promise|json|api/.test(lower);
  const isMath = /math|percent|interest|algebra|ratio|rate|compound|probability|stat/.test(lower);

  if (isCode) {
    return {
      title: slug,
      steps: [
        {
          type: "concept",
          heading: "Start from one rule",
          body: `Learning ${slug} gets easier once you can state one rule at a time. The steps below each ask you to predict or build something tiny. That tight loop is the fastest way in.`,
          code: "const idea = \"" + slug.replace(/"/g, "") + "\";\nconsole.log(idea.length);",
        },
        {
          type: "output",
          prompt: "What does this print?",
          code: "const words = \"" + slug.split(" ")[0].replace(/"/g, "") + "\";\nconsole.log(words.length);",
          expect: String(slug.split(" ")[0].replace(/"/g, "").length),
          explain: "length counts characters in the string, including none of the spaces we stripped away.",
        },
        {
          type: "mcq",
          prompt: "Which habit will teach " + slug + " fastest?",
          options: [
            "Change one thing, run it, read the result",
            "Memorize every API before writing a line",
            "Copy a whole file and hope",
            "Avoid errors by never running code",
          ],
          answer: 0,
          explain: "A tight loop of change → run → read is how fluency forms. Prexis is that loop.",
        },
        {
          type: "code",
          prompt: "Write label so it returns the topic string in brackets.",
          starter: "function label(s) {\n  \n}",
          tests: [
            { call: "label(\"x\")", expect: "[x]" },
            { call: "label(\"Prexis\")", expect: "[Prexis]" },
          ],
          solution: "function label(s) {\n  return \"[\" + s + \"]\";\n}",
          explain: "Build a new string. Do not log it, return it.",
        },
        {
          type: "order",
          prompt: "Order a useful practice loop.",
          items: ["Write the smallest version", "Run it", "Read the failure", "Change one line"],
          explain: "Small surface area makes the error message point at the right line.",
          codeItems: false,
        },
        {
          type: "concept",
          heading: "Then add friction",
          body: "Once the tiny version works, add one constraint: a second case, an empty list, a bad input. That is how a topic becomes a tool.",
        },
      ],
    };
  }

  const steps = [
    {
      type: "concept",
      heading: "Name the moving part",
      body: `To learn ${slug}, isolate one quantity you can change and one result you can watch. Each step below asks you to predict or compute one small thing. Everything else waits.`,
    },
    {
      type: "mcq",
      prompt: "What should a first lesson on " + slug + " optimize for?",
      options: [
        "One idea you can use immediately",
        "A complete historical survey",
        "Every exception first",
        "A tool list with no examples",
      ],
      answer: 0,
      explain: "Unused vocabulary decays. A single used idea stays.",
    },
    {
      type: "numeric",
      prompt: "You practice 4 short sessions. Each is 12 minutes. How many minutes is that?",
      answer: 48,
      tolerance: 0,
      explain: "4 × 12 = 48. Short sessions beat one heroic sitting.",
    },
    {
      type: "order",
      prompt: "Order a clean study pass.",
      items: ["Read one idea", "Try it from memory", "Check the gap", "Try a new example"],
      explain: "Retrieval first, then correction. Re-reading alone feels like knowledge and is not.",
      codeItems: false,
    },
    {
      type: "concept",
      heading: "Keep a residue",
      body: "End a session with one sentence you could teach tomorrow. If you cannot write that sentence, the session was a tour, not practice.",
    },
  ];
  if (isMath) {
    steps.splice(2, 0, {
      type: "explore",
      heading: "Watch the compound",
      body: "Drag the rate. Ten steps of growth on 1,000. Notice it is not linear. Each increment rides on a larger base.",
      expr: "1000*(1+r)^10",
      variable: "r",
      min: 0,
      max: 0.2,
      stepSize: 0.005,
      label: "rate",
      valueLabel: "balance",
    });
  }
  return { title: slug, steps };
}

/* Keyless course lessons: one distinct lesson per outline slot, written
   around the subject with clean grammar. Code slots teach real JavaScript
   (runnable, so verification actually checks them); other slots teach the
   study method applied to the subject. Unknown titles fall back to the
   generic quick lesson. */
function localCourseLesson(subject, lessonTitle, level) {
  const S = subject.trim() || "this subject";
  const T = (lessonTitle || "").trim().toLowerCase();
  const c = (heading, body, code) => (code ? { type: "concept", heading, body, code } : { type: "concept", heading, body });
  const BY_TITLE = {
    "names and values": [
      c("A name points at a value", "Every program is names pointing at values. const fixes the pointer. let allows it to move. Read any confusing line by asking two questions: what value, and which name holds it."),
      { type: "output", prompt: "What does this print?", code: "const a = 3;\nlet b = a;\nb = b + 1;\nconsole.log(b);", expect: "4", explain: "b copied the value 3, then moved to 4. a still holds 3, untouched." },
      { type: "mcq", prompt: "const list = [1, 2]; list.push(3); Does this run?", options: ["No, const forbids all change", "Yes, const fixes the name, not the contents", "Only in older browsers", "Only if list is empty"], answer: 1, explain: "const stops rebinding the name. The array it points at can still change inside." },
      { type: "code", prompt: "Write a function double(n) that returns n times 2.", starter: "function double(n) {\n  \n}", tests: [{ call: "double(4)", expect: 8 }, { call: "double(0)", expect: 0 }, { call: "double(-3)", expect: -6 }], solution: "function double(n) {\n  return n * 2;\n}", explain: "Return the result. Printing it is not the same as returning it." },
      c("Keep this", "When code surprises you, trace the names. Ninety percent of beginner bugs are a name holding a different value than you assumed."),
    ],
    "control flow": [
      c("Programs choose and repeat", "Two moves cover most logic: if chooses a branch, loops repeat one. Every branch should be one you can say out loud as a sentence."),
      { type: "output", prompt: "What does this print?", code: "const n = 7;\nif (n > 5) {\n  console.log(\"big\");\n} else {\n  console.log(\"small\");\n}", expect: "big", explain: "7 > 5 is true, so only the first branch runs." },
      { type: "mcq", prompt: "A loop that never ends is usually caused by…", options: ["Too many iterations requested", "A condition that never becomes false", "Using let instead of const", "A missing semicolon"], answer: 1, explain: "The loop keeps going while its condition holds. If nothing inside moves the condition toward false, it never stops." },
      { type: "code", prompt: "Write sign(n): return 1 for positive, -1 for negative, 0 for zero.", starter: "function sign(n) {\n  \n}", tests: [{ call: "sign(9)", expect: 1 }, { call: "sign(-2)", expect: -1 }, { call: "sign(0)", expect: 0 }], solution: "function sign(n) {\n  if (n > 0) return 1;\n  if (n < 0) return -1;\n  return 0;\n}", explain: "Early returns keep each branch flat and readable." },
      c("Keep this", "Before writing a condition, say the rule in plain words. If you cannot say it, you cannot code it."),
    ],
    "small functions": [
      c("One job per function", "A function should do one thing you can name with a verb. If naming it takes an \"and\", split it. Small functions are how big programs stay readable."),
      { type: "output", prompt: "What does this print?", code: "function shout(w) {\n  return w.toUpperCase() + \"!\";\n}\nconsole.log(shout(\"go\"));", expect: "GO!", explain: "The call passes \"go\" in, the return hands \"GO!\" back, and console.log prints it." },
      { type: "mcq", prompt: "What does a function without a return statement give back?", options: ["0", "An empty string", "undefined", "The last variable used"], answer: 2, explain: "No return means undefined. Forgetting this is a classic source of silent bugs." },
      { type: "code", prompt: "Write greet(name) that returns \"Hi, \" followed by the name.", starter: "function greet(name) {\n  \n}", tests: [{ call: "greet(\"Sam\")", expect: "Hi, Sam" }, { call: "greet(\"\")", expect: "Hi, " }], solution: "function greet(name) {\n  return \"Hi, \" + name;\n}", explain: "Build the new string and return it. The caller decides what to do with it." },
      c("Keep this", "Write the call you wish existed, then write the function that makes it true."),
    ],
    structures: [
      c("Arrays hold order, objects hold names", "An array is a numbered shelf: first, second, third. An object is a labeled drawer: name, price, done. Pick by asking whether order or labels matter more."),
      { type: "output", prompt: "What does this print?", code: "const items = [\"pen\", \"ink\", \"pad\"];\nconsole.log(items.length);", expect: "3", explain: "length counts the entries. Indexes run 0, 1, 2." },
      { type: "mcq", prompt: "You need each product's name and price together. Reach for…", options: ["Two separate arrays kept in sync", "An array of objects", "One long string", "Numbered variables like price1, price2"], answer: 1, explain: "An array of objects keeps each record whole and the collection ordered. Parallel arrays drift out of sync." },
      { type: "code", prompt: "Write first(arr) that returns the first element of an array.", starter: "function first(arr) {\n  \n}", tests: [{ call: "first([5, 6, 7])", expect: 5 }, { call: "first([\"a\"])", expect: "a" }], solution: "function first(arr) {\n  return arr[0];\n}", explain: "Index 0 is the front. Off-by-one errors start with forgetting this." },
      c("Keep this", "Model the data first. Code that fights its own data shape stays buggy no matter how careful you are."),
    ],
    "errors you can read": [
      c("Errors are messages, not verdicts", "An error names the problem, the file, and the line. Read it top to bottom before touching code. The message is usually right and usually literal."),
      { type: "mcq", prompt: "\"TypeError: cannot read properties of undefined (reading 'name')\" means…", options: ["The variable name is misspelled", "Something before .name is undefined", "The name property is empty", "JavaScript is out of memory"], answer: 1, explain: "The thing you wrote .name on does not exist yet. Find why it is undefined; the property is innocent." },
      { type: "output", prompt: "What does this print?", code: "const user = { name: \"Ada\" };\nconsole.log(user.age === undefined);", expect: "true", explain: "Missing properties read as undefined rather than crashing. The crash comes when you read a property OF undefined." },
      { type: "order", prompt: "Order a calm debugging pass.", items: ["Read the full error message", "Find the named line", "Check what each value actually is", "Change one thing and rerun"], explain: "One change per rerun. Shotgun edits destroy the information each test gives you.", codeItems: false },
      c("Keep this", "The bug is always real and always literal. The error message is your first witness, not your enemy."),
    ],
    "a tiny project": [
      c("Ship something whole", "A ten-line program you finished teaches more than a tutorial you watched. Small scope, real output, no framework. This lesson builds one: a scorekeeper."),
      { type: "code", prompt: "Write total(scores) that returns the sum of an array of numbers.", starter: "function total(scores) {\n  \n}", tests: [{ call: "total([2, 3, 5])", expect: 10 }, { call: "total([])", expect: 0 }, { call: "total([7])", expect: 7 }], solution: "function total(scores) {\n  let sum = 0;\n  for (const s of scores) sum += s;\n  return sum;\n}", explain: "Start at zero, add each entry. reduce does the same in one line once this feels boring." },
      { type: "output", prompt: "What does this print?", code: "function best(scores) {\n  return Math.max(...scores);\n}\nconsole.log(best([4, 9, 2]));", expect: "9", explain: "The spread hands each entry to Math.max as its own argument." },
      { type: "mcq", prompt: "The fastest way to grow after a tiny project is…", options: ["Start a much bigger project", "Add one small feature to this one", "Rewrite it in a framework", "Read more tutorials first"], answer: 1, explain: "Extending working code teaches integration, the skill tutorials cannot give you." },
      c("Keep this", "Done and small beats ambitious and abandoned. Every real programmer's history is a pile of tiny finished things."),
    ],
    "the one idea": [
      c("Find the load-bearing idea", `Every subject has one idea holding up the rest. For ${S}, your first job is to find it: the sentence an expert would rescue if they could keep only one. Everything after this lesson hangs off that sentence.`),
      { type: "mcq", prompt: `You have 20 minutes for a first pass at ${S}. Spend it on…`, options: ["Collecting every term you will eventually need", "One core idea, used on one real example", "The history of the field", "Choosing the best tools first"], answer: 1, explain: "An idea you used once is yours. Twenty collected terms decay by tomorrow." },
      { type: "numeric", prompt: "You retain about 20% of what you read once and about 80% of what you use. You study 10 concepts by reading and 2 by using them. Roughly how many stick? (whole number)", answer: 4, tolerance: 1, explain: "10 × 0.2 + 2 × 0.8 is 3.6, call it 4. Using beats covering, by a wide margin." },
      { type: "order", prompt: "Order a first session that sticks.", items: ["State the core idea in one sentence", "Apply it to one concrete example", "Explain what surprised you", "Pick the next smallest question"], explain: "Statement, use, reflection, next step. That loop compounds; passive coverage does not.", codeItems: false },
      c("Keep this", `Write the one sentence for ${S} now, in your own words. Wrong is fine. You will sharpen it every lesson from here.`),
    ],
    "a worked example": [
      c("Watch one problem solved", `The fastest way into ${S} is watching one real problem worked start to finish, then redoing it from memory. This lesson walks that method.`),
      { type: "worked", heading: "The redo method", problem: `You found a solid worked example for ${S}. How do you turn it into skill instead of a nice read?`, steps: ["Read it once, start to finish, without notes. You are mapping the shape, not memorizing.", "Cover the solution and redo it from the problem statement alone. Struggle is the point.", "Compare your attempt line by line. Each difference is a gap with a name.", "Redo just the gap tomorrow. A named gap closed beats a full rereading."], takeaway: "A worked example is a workout you copy, not an article you read." },
      { type: "mcq", prompt: "Halfway through redoing an example you get stuck. Best move?", options: ["Peek at the whole solution and continue reading", "Peek at only the next line, then cover it again", "Abandon it for an easier example", "Start over from the top"], answer: 1, explain: "The smallest peek that unblocks you keeps the retrieval work yours." },
      { type: "numeric", prompt: "Reading an example takes 5 minutes. Redoing it takes 15. You have one hour. How many examples can you fully read and redo?", answer: 3, tolerance: 0, explain: "20 minutes each, so 3. Three redone beats twelve skimmed.", gen: { vars: { a: [4, 6, 1], b: [12, 18, 3], H: [60, 120, 30] }, answer: "floor(H/(a+b))", round: 0, show: { e: "a+b" }, prompt: "Reading an example takes {a} minutes. Redoing it takes {b}. You have {H} minutes. How many examples can you fully read and redo?", explain: "{e} minutes each, so {A}. A few redone beats a dozen skimmed." } },
      c("Keep this", `Collect two good worked examples for ${S} and run the redo method on both this week.`),
    ],
    "common mistakes": [
      c("Mistakes are the syllabus", `Beginners in ${S} mostly make the same handful of errors. Learning them by name is cheaper than making each one slowly yourself.`),
      { type: "mcq", prompt: "The most expensive beginner mistake in any field is…", options: ["Practicing fundamentals too long", "Skipping fundamentals to imitate expert output", "Asking basic questions", "Using beginner-grade tools"], answer: 1, explain: "Copying expert results without the base skips the layer everything else stands on. It reads as progress and compounds as debt." },
      { type: "order", prompt: "Order these habits from most to least damaging.", items: ["Never checking your work against a source of truth", "Practicing only what already feels easy", "Studying in rare long marathons", "Keeping messy notes"], explain: "No feedback loop is fatal. Comfort practice stalls you. Cramming fades. Messy notes are survivable.", codeItems: false },
      { type: "numeric", prompt: "A mistake caught in review costs 2 minutes. Uncaught, it costs 30 at the end. Reviewing catches 5 mistakes. Minutes saved?", answer: 140, tolerance: 0, explain: "5 × 30 is 150 lost, versus 5 × 2 spent. 150 minus 10 is 140. Early checks are cheap insurance.", gen: { vars: { u: [20, 40, 5], n: [4, 8, 1] }, answer: "n*u - n*2", round: 0, show: { lost: "n*u", spent: "n*2" }, prompt: "A mistake caught in review costs 2 minutes. Uncaught, it costs {u} at the end. Reviewing catches {n} mistakes. Minutes saved?", explain: "{n} × {u} is {lost} lost, versus {n} × 2 spent. {lost} minus {spent} is {A}. Early checks are cheap insurance." } },
      c("Keep this", `Keep a mistake log for ${S}: date, error, one-line rule that prevents it. Ten entries in, patterns appear.`),
    ],
    "a short drill": [
      c("Drills isolate one motion", `A drill takes one small piece of ${S} and repeats it until it is automatic. Short, focused, scored. Ten minutes of drill beats an hour of general review.`),
      { type: "numeric", prompt: "You drill 10 minutes a day for 6 days a week. Minutes of focused practice in 4 weeks?", answer: 240, tolerance: 0, explain: "10 × 6 × 4 is 240. Four hours of pure reps, gathered in slices you will actually do.", gen: { vars: { m: [8, 15, 1], d: [4, 6, 1], w: [3, 5, 1] }, answer: "m*d*w", round: 0, prompt: "You drill {m} minutes a day for {d} days a week. Minutes of focused practice in {w} weeks?", explain: "{m} × {d} × {w} is {A}. Hours of pure reps, gathered in slices you will actually do." } },
      { type: "order", prompt: "Order one clean drill cycle.", items: ["Pick one narrow sub-skill", "Set a 10 minute timer", "Do reps and count your misses", "Log the score for next time"], explain: "Narrow, timed, scored, logged. The score is what turns repetition into progress you can see.", codeItems: false },
      { type: "mcq", prompt: "Your drill scores stop improving for a week. You should…", options: ["Double the drill time", "Make the drill slightly harder or faster", "Switch subjects entirely", "Keep going unchanged for a month"], answer: 1, explain: "A plateau means the drill stopped challenging you. Raise the difficulty a notch; do not just add volume." },
      c("Keep this", `Design one 10 minute drill for ${S} tonight. If you cannot score it, narrow it until you can.`),
    ],
    "transfer problem": [
      c("Use it somewhere new", `Real knowledge of ${S} shows up when the problem does not look like the practice. Transfer is the test that matters, and it can be practiced deliberately.`),
      { type: "mcq", prompt: "The best sign you have actually learned an idea is…", options: ["You can recite its definition", "You recognized it inside an unfamiliar problem", "You highlighted it twice", "You can name who invented it"], answer: 1, explain: "Recognition in the wild is the whole game. Definitions are the entry ticket, not the skill." },
      { type: "numeric", prompt: "Solving familiar problems, you succeed 9 times in 10. On novel ones, 6 in 10. Out of 20 novel problems, how many do you expect to solve?", answer: 12, tolerance: 0, explain: "20 × 0.6 is 12. The gap between 9 in 10 and 6 in 10 is exactly the transfer gap this lesson attacks.", gen: { vars: { r: [4, 8, 1], N: [10, 30, 10] }, answer: "N*r/10", round: 0, show: { rd: "r/10" }, prompt: "Solving familiar problems, you succeed 9 times in 10. On novel ones, {r} in 10. Out of {N} novel problems, how many do you expect to solve?", explain: "{N} × {rd} is {A}. The gap between 9 in 10 and {r} in 10 is exactly the transfer gap this lesson attacks." } },
      { type: "order", prompt: "Order an attack on an unfamiliar problem.", items: ["Restate the problem in your own words", "Ask which known idea has this shape", "Try the mapping on a small piece", "Solve fully, then check the fit"], explain: "Match the shape before the method. Forcing a favorite tool onto every problem is transfer's biggest enemy.", codeItems: false },
      c("Keep this", `Once a week, hunt one problem that uses ${S} in a setting you have never practiced. That hunt is the curriculum.`),
    ],
    "teach it back": [
      c("Teaching is the final exam", `If you can explain a piece of ${S} to a beginner without hiding behind jargon, you own it. Where your explanation stalls is exactly where your understanding does.`),
      { type: "order", prompt: "Order the teach-back method.", items: ["Write the idea as if for a smart 12 year old", "Mark every spot where you reached for jargon", "Relearn just those spots", "Rewrite the explanation simpler"], explain: "Jargon is where understanding hides. Each marked word is a gap with an address.", codeItems: false },
      { type: "mcq", prompt: "While explaining, you catch yourself saying \"it just works that way\". That phrase is…", options: ["A fine simplification for beginners", "The exact location of your own gap", "Proof the topic is too advanced", "A sign to change examples"], answer: 1, explain: "\"It just works\" marks the edge of your map. That is where to study next, and finding it is the method working." },
      { type: "numeric", prompt: "Your first explanation used 300 words. After two rewrites it is 40% shorter. How many words now?", answer: 180, tolerance: 0, explain: "300 × 0.6 is 180. Shorter and still true means you found the actual structure.", gen: { vars: { W: [200, 400, 50], p: [30, 60, 10] }, answer: "W*(100-p)/100", round: 0, show: { kd: "(100-p)/100" }, prompt: "Your first explanation used {W} words. After two rewrites it is {p}% shorter. How many words now?", explain: "{W} × {kd} is {A}. Shorter and still true means you found the actual structure." } },
      c("Keep this", `Explain one piece of ${S} out loud today to a person, a pet, or a wall. The stall points are your syllabus for tomorrow.`),
    ],
  };
  const steps = BY_TITLE[T];
  if (!steps) return localLesson(subject, level);
  return { title: lessonTitle, steps: steps.map((st) => ({ ...st })) };
}

async function verifyLesson(gen) {
  let flagged = 0;
  for (const s of gen.steps) {
    if (s.type === "code" && s.solution && Array.isArray(s.tests)) {
      const res = await runTests(s.solution, s.tests);
      s.verified = res.length > 0 && res.every((r) => r.pass);
      if (!s.verified) flagged += 1;
    }
    if (s.type === "output" && s.code) {
      const r = await runJS(s.code);
      const printed = r.logs.join("\n").trim();
      s.verified = r.ok && printed === String(s.expect).trim();
      if (!s.verified) flagged += 1;
    }
    if (s.type === "mcq" && (s.answer < 0 || s.answer >= (s.options || []).length)) {
      s.verified = false;
      flagged += 1;
    }
  }
  return flagged;
}

function localCourse(subject, level) {
  const s = subject.trim();
  const codeish = /code|script|program|web|react|data|sql|python|java/.test(s.toLowerCase());
  const units = codeish
    ? [
        { title: "Foundations", lessons: ["Names and values", "Control flow", "Small functions"] },
        { title: "Working memory", lessons: ["Structures", "Errors you can read", "A tiny project"] },
      ]
    : [
        { title: "See the shape", lessons: ["The one idea", "A worked example", "Common mistakes"] },
        { title: "Use it", lessons: ["A short drill", "Transfer problem", "Teach it back"] },
      ];
  return {
    id: Date.now().toString(36),
    subject: s,
    level,
    title: s,
    units: units.map((u) => ({
      title: u.title,
      lessons: u.lessons.map((lt) => ({ title: lt, status: "todo", steps: [], flagged: 0 })),
    })),
  };
}

/* Whitespace/grammar tidy for generated lessons: collapses doubled
   spaces and trims prose fields. Code fields are never touched. */
const tidyStr = (v) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").replace(/\s*\u2014\s*/g, ", ").replace(/(\d)\u2013(\d)/g, "$1-$2").replace(/\s*\u2013\s*/g, ", ").replace(/ ([,.;:!?])(?=\s|$)/g, "$1").replace(/\b(give|Give|does|Does)\.card\b/g, "$1 .card").trim() : v);
function tidyLesson(gen) {
  if (!gen) return gen;
  gen.title = tidyStr(gen.title);
  (gen.steps || []).forEach((st) => {
    ["heading", "body", "prompt", "explain", "problem", "takeaway", "label", "valueLabel"].forEach((k) => {
      if (st[k]) st[k] = tidyStr(st[k]);
    });
    if (Array.isArray(st.options)) st.options = st.options.map(tidyStr);
    if (Array.isArray(st.items) && !st.codeItems) st.items = st.items.map(tidyStr);
    if (st.type === "worked" && Array.isArray(st.steps)) st.steps = st.steps.map(tidyStr);
  });
  return gen;
}

/* ---------------- UI bits ---------------- */
const HL_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\b(?:const|let|var|function|return|if|else|for|while|new|typeof|await|async|of|in|class|try|catch|throw|true|false|null|undefined|this)\b)/g;
const HL_STYLE = {
  com: { color: "var(--pencil)", fontStyle: "italic" },
  str: { color: "var(--pen)" },
  num: { fontWeight: 600 },
  kw: { color: "var(--margin)", fontWeight: 600 },
};
function highlightCode(code) {
  const out = [];
  let last = 0, m;
  HL_RE.lastIndex = 0;
  while ((m = HL_RE.exec(code))) {
    if (m.index > last) out.push({ t: "plain", s: code.slice(last, m.index) });
    out.push({ t: m[1] ? "com" : m[2] ? "str" : m[3] ? "num" : "kw", s: m[0] });
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ t: "plain", s: code.slice(last) });
  return out;
}
/* A code sample is offered as an editable sandbox only when it looks like
   runnable JavaScript (not CSS, HTML, or an error-message exhibit). */
const looksRunnableJS = (code) =>
  typeof code === "string" &&
  /(?:^|\n)\s*(?:const|let|var|function|async|Promise|console)\b/.test(code) &&
  !/<[a-z!\/]/i.test(code) &&
  !/^\s*[.#:@]/m.test(code) &&
  !/^\s+at /m.test(code);

function TryIt({ code }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(code);
  const [out, setOut] = useState(null);
  if (!open) {
    return <button className="ghost" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>EDIT &amp; RUN ▸</button>;
  }
  return (
    <div style={{ marginTop: 8 }}>
      <textarea
        className="mono"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false} autoCapitalize="off" autoCorrect="off"
        style={{ width: "100%", minHeight: 110, fontSize: 13, lineHeight: 1.55, padding: "10px 12px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid var(--ink)", resize: "vertical" }}
      />
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button className="ghost on" onClick={async () => {
          const r = await runJS(text);
          setOut(r.ok ? (r.logs.length ? r.logs.join("\n") : "(ran fine. Nothing printed; add a console.log)") : r.error);
        }}>RUN</button>
        <button className="ghost" onClick={() => { setText(code); setOut(null); }}>RESET</button>
        <button className="ghost" onClick={() => { setOpen(false); setOut(null); }}>CLOSE</button>
      </div>
      {out !== null && <pre className="code" style={{ marginTop: 8 }}>{out}</pre>}
    </div>
  );
}

function CodeBlock({ code }) {
  return (
    <pre className="code">
      {highlightCode(String(code)).map((tk, i) => (tk.t === "plain" ? tk.s : <span key={i} style={HL_STYLE[tk.t]}>{tk.s}</span>))}
    </pre>
  );
}

function ExploreGraph({ step, value }) {
  const W = 320, H = 150, P = 14;
  const data = useMemo(() => {
    const min = Number(step.min), max = Number(step.max);
    if (!isFinite(min) || !isFinite(max) || max <= min) return null;
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const x = min + ((max - min) * i) / 80;
      try {
        const y = math.evaluate(step.expr, { [step.variable]: x });
        if (typeof y === "number" && isFinite(y)) pts.push([x, y]);
      } catch (e) {}
    }
    if (pts.length < 2) return null;
    let lo = Infinity, hi = -Infinity;
    pts.forEach((p) => { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    return { pts, lo, hi, min, max };
  }, [step]);
  if (!data) return null;
  const sx = (x) => P + ((x - data.min) / (data.max - data.min)) * (W - 2 * P);
  const sy = (y) => H - P - ((y - data.lo) / (data.hi - data.lo)) * (H - 2 * P);
  const path = data.pts.map((p, i) => (i ? "L" : "M") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join(" ");
  let marker = null;
  try {
    const y = math.evaluate(step.expr, { [step.variable]: Number(value) });
    if (typeof y === "number" && isFinite(y)) {
      marker = { x: sx(Math.max(data.min, Math.min(data.max, Number(value)))), y: sy(Math.max(data.lo, Math.min(data.hi, y))) };
    }
  } catch (e) {}
  return (
    <svg viewBox={"0 0 " + W + " " + H} style={{ width: "100%", display: "block", marginTop: 12 }} aria-hidden="true">
      <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="var(--box)" strokeWidth="1.5" />
      <line x1={P} y1={P} x2={P} y2={H - P} stroke="var(--box)" strokeWidth="1.5" />
      <text x={P + 3} y={H - 3} fill="var(--pencil)" fontSize="9" fontFamily="var(--mono)">{fmt(data.min)}</text>
      <text x={W - P} y={H - 3} fill="var(--pencil)" fontSize="9" textAnchor="end" fontFamily="var(--mono)">{fmt(data.max)}</text>
      <text x={P + 3} y={P + 1} fill="var(--pencil)" fontSize="9" fontFamily="var(--mono)">{fmt(data.hi)}</text>
      <path d={path} fill="none" stroke="var(--pen)" strokeWidth="2.5" strokeLinejoin="round" />
      {marker && <circle cx={marker.x} cy={marker.y} r="5.5" fill="var(--hi)" stroke="var(--ink)" strokeWidth="1.5" />}
    </svg>
  );
}

/* Per-subject mastery history: single-series line on a fixed 0-100 scale.
   One axis, recessive dashed guides at the 55/85 difficulty thresholds,
   hover shows the nearest recorded point. */
function SkillHistory({ hist }) {
  const W = 320, H = 150, P = 16;
  const [hov, setHov] = useState(null);
  const pts = (hist || []).filter((h) => h && isFinite(h.e));
  if (pts.length < 2) {
    return (
      <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", marginTop: 12, letterSpacing: ".04em" }}>
        {pts.length === 1 ? "ONE SESSION RECORDED. THE GRAPH APPEARS AT TWO." : "HISTORY STARTS RECORDING FROM YOUR NEXT SESSION."}
      </p>
    );
  }
  const sx = (i) => P + (i / (pts.length - 1)) * (W - 2 * P);
  const sy = (e) => H - P - (Math.max(0, Math.min(100, e)) / 100) * (H - 2 * P);
  const path = pts.map((p, i) => (i ? "L" : "M") + sx(i).toFixed(1) + " " + sy(p.e).toFixed(1)).join(" ");
  const onMove = (ev) => {
    const box = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * W;
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => { const d = Math.abs(sx(i) - x); if (d < bd) { bd = d; best = i; } });
    setHov(best);
  };
  const shortDate = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ""); return m ? Number(m[1]) + "/" + Number(m[2]) : d; };
  const hi = hov == null ? pts.length - 1 : hov;
  const hp = pts[hi];
  return (
    <div style={{ marginTop: 12 }}>
      <svg viewBox={"0 0 " + W + " " + H} style={{ width: "100%", display: "block", touchAction: "none" }}
        onPointerMove={onMove} onPointerLeave={() => setHov(null)}>
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="var(--box)" strokeWidth="1.5" />
        <line x1={P} y1={P} x2={P} y2={H - P} stroke="var(--box)" strokeWidth="1.5" />
        {[55, 85].map((g) => (
          <line key={g} x1={P} y1={sy(g)} x2={W - P} y2={sy(g)} stroke="var(--box)" strokeWidth="1" strokeDasharray="3 4" />
        ))}
        <text x={W - P} y={sy(85) - 3} fill="var(--pencil)" fontSize="8" textAnchor="end" fontFamily="var(--mono)">ADVANCED 85</text>
        <text x={W - P} y={sy(55) - 3} fill="var(--pencil)" fontSize="8" textAnchor="end" fontFamily="var(--mono)">INTERMEDIATE 55</text>
        <text x={P - 2} y={sy(100) + 3} fill="var(--pencil)" fontSize="9" textAnchor="end" fontFamily="var(--mono)">100</text>
        <text x={P - 2} y={sy(0) + 3} fill="var(--pencil)" fontSize="9" textAnchor="end" fontFamily="var(--mono)">0</text>
        <text x={P + 2} y={H - 3} fill="var(--pencil)" fontSize="9" fontFamily="var(--mono)">{shortDate(pts[0].d)}</text>
        <text x={W - P} y={H - 3} fill="var(--pencil)" fontSize="9" textAnchor="end" fontFamily="var(--mono)">{shortDate(pts[pts.length - 1].d)}</text>
        <path d={path} fill="none" stroke="var(--pen)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hov != null && <line x1={sx(hi)} y1={P} x2={sx(hi)} y2={H - P} stroke="var(--box)" strokeWidth="1" />}
        <circle cx={sx(hi)} cy={sy(hp.e)} r="4.5" fill="var(--hi)" stroke="var(--ink)" strokeWidth="1.5" />
      </svg>
      <p className="mono" style={{ fontSize: 10, color: "var(--pencil)", margin: "4px 0 0", letterSpacing: ".06em", textAlign: "right" }}>
        {shortDate(hp.d)} · {Math.round(hp.e)}%{hov == null ? " (LATEST)" : ""}
      </p>
    </div>
  );
}

function ProjectEditor({ project, onChange, frameRef, tall, aside }) {
  const [full, setFull] = useState(false);
  const [phone, setPhone] = useState(false);
  const doc = useMemo(() => previewDoc(project), [project.html, project.css]);
  useEffect(() => {
    if (!full) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [full]);
  const ta = {
    marginTop: 6, width: "100%", minHeight: full ? 0 : tall ? 320 : 240, height: full ? "100%" : undefined,
    background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 6, fontSize: 13, lineHeight: 1.55,
    padding: "10px 12px", resize: full ? "none" : "vertical", display: "block",
  };
  const bar = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: full ? 0 : 16, alignItems: "center" }}>
      <button type="button" className={"ghost" + (full ? " on" : "")} aria-pressed={full} onClick={() => setFull((f) => !f)}>
        {full ? "CLOSE FULL SCREEN" : "FULL SCREEN EDITOR"}
      </button>
      <button type="button" className={"ghost" + (phone ? " on" : "")} aria-pressed={phone} onClick={() => setPhone((v) => !v)}>
        PHONE WIDTH PREVIEW
      </button>
    </div>
  );
  const frame = (
    <iframe ref={frameRef} title="Your site" sandbox="allow-same-origin" srcDoc={doc}
      style={{ width: phone ? 375 : "100%", maxWidth: "100%", height: "100%", display: "block", margin: phone ? "0 auto" : 0, background: "#ffffff", border: "none" }} />
  );
  const previewBox = (
    <div className="preview-box" style={{ marginTop: 6, height: full ? "100%" : tall ? 560 : 440, resize: full ? "none" : "vertical", overflow: "hidden", minHeight: 160,
      background: phone ? "var(--paper-2)" : "#ffffff", border: "1.5px solid var(--box)", borderRadius: 6 }}>
      {frame}
    </div>
  );
  if (full) {
    return (
      <div className="editor-full" role="dialog" aria-modal="true" aria-label="Full screen editor">
        <div className="editor-full-top">
          {bar}
          {aside ? <div style={{ marginTop: 8 }}>{aside}</div> : null}
        </div>
        <div className="editor-grid">
          <div className="editor-pane">
            <p className="kicker" style={{ margin: 0 }}>PAGE (HTML)</p>
            <textarea value={project.html} onChange={(e) => onChange({ ...project, html: e.target.value })} className="mono"
              aria-label="Page HTML" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={ta} />
          </div>
          <div className="editor-pane">
            <p className="kicker" style={{ margin: 0 }}>STYLES (CSS)</p>
            <textarea value={project.css} onChange={(e) => onChange({ ...project, css: e.target.value })} className="mono"
              aria-label="Styles CSS" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={ta} />
          </div>
          <div className="editor-pane editor-preview">
            <p className="kicker" style={{ margin: 0 }}>LIVE PREVIEW</p>
            {previewBox}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div>
      {bar}
      <p className="kicker" style={{ marginTop: 12 }}>PAGE (HTML)</p>
      <textarea value={project.html} onChange={(e) => onChange({ ...project, html: e.target.value })} className="mono"
        aria-label="Page HTML" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={ta} />
      <p className="kicker" style={{ marginTop: 12 }}>STYLES (CSS)</p>
      <textarea value={project.css} onChange={(e) => onChange({ ...project, css: e.target.value })} className="mono"
        aria-label="Styles CSS" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={ta} />
      <p className="kicker" style={{ marginTop: 12 }}>LIVE PREVIEW · DRAG THE CORNER TO RESIZE, OR USE FULL SCREEN</p>
      {previewBox}
      <p className="mono" style={{ fontSize: 10.5, color: "var(--pencil)", marginTop: 6, lineHeight: 1.5 }}>
        THE PREVIEW NEVER RUNS SCRIPTS AND SHOWS A PLACEHOLDER FOR IMAGE FILES THE WORKSHOP CANNOT HOLD. EXPORT TO SEE EVERYTHING RUN.
      </p>
    </div>
  );
}

function SkinPicker({ current, onPick }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
      {SKINS.map((s) => (
        <button key={s.id} className={"swatch" + (current === s.id ? " on" : "")} onClick={() => onPick(s.id)}>
          <span style={{ display: "flex", gap: 5 }}>
            {s.dots.map((d, i) => <span key={i} className="dot" style={{ background: d }} />)}
          </span>
          <span style={{ fontWeight: 800, fontSize: 14 }}>{s.name}</span>
          <span className="mono" style={{ fontSize: 10, color: "var(--pencil)" }}>{s.note.toUpperCase()}</span>
        </button>
      ))}
    </div>
  );
}

function Prexis() {
  const [tab, setTab] = useState("learn");
  const [screen, setScreen] = useState("home");
  const [masteryKey, setMasteryKey] = useState(null);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("Beginner");
  const [levelTouched, setLevelTouched] = useState(false);
  const [lesson, setLesson] = useState(null);
  const [lessonSource, setLessonSource] = useState(null);
  const [lessonTopic, setLessonTopic] = useState("");
  const [idx, setIdx] = useState(0);
  const [marks, setMarks] = useState([]);
  const [hintMarks, setHintMarks] = useState([]);
  const [stepGains, setStepGains] = useState([]);
  const [loadingLabel, setLoadingLabel] = useState(null);
  const [pendingPick, setPendingPick] = useState(null);
  const [exitArm, setExitArm] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [courseFilter, setCourseFilter] = useState("all");
  const [editCourseId, setEditCourseId] = useState(null);
  const [profiles, setProfiles] = useState({ profiles: [{ id: "default", name: "Learner" }], activeId: "default" });
  const [newProfileName, setNewProfileName] = useState("");
  const [coursePick, setCoursePick] = useState(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [sel, setSel] = useState(null);
  const [num, setNum] = useState("");
  const [orderPool, setOrderPool] = useState([]);
  const [orderSeq, setOrderSeq] = useState([]);
  const [sliderVal, setSliderVal] = useState(0);
  const [codeText, setCodeText] = useState("");
  const [testResults, setTestResults] = useState(null);
  const [attempts, setAttempts] = useState(0);
  const [showSol, setShowSol] = useState(false);
  const [checked, setChecked] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [lastGain, setLastGain] = useState(15);
  const [sXp, setSXp] = useState(0);
  const [sRight, setSRight] = useState(0);
  const [sTotal, setSTotal] = useState(0);
  const [learner, setLearner] = useState({ xp: 0, streak: 0, lastDay: null, history: [], courseProgress: {}, dayXp: null });
  const [libraryRaw, setLibrary] = useState({ courses: [] });
  const library = useMemo(() => withMaster(libraryRaw, learner.courseProgress), [libraryRaw, learner.courseProgress]);
  const libRef = useRef(library);
  const [sched, setSched] = useState({});
  const schedRef = useRef({});
  const [practiceSeen, setPracticeSeen] = useState([]);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [skills, setSkills] = useState({});
  const skillsRef = useRef({});
  const [deck, setDeck] = useState([]);
  const deckRef = useRef([]);
  const [obStep, setObStep] = useState(0);
  const [err, setErr] = useState("");
  const [studioErr, setStudioErr] = useState("");
  const [subject, setSubject] = useState("");
  const [sLevel, setSLevel] = useState("Beginner");
  const [drafting, setDrafting] = useState(false);
  const [genState, setGenState] = useState(null);
  const [genQueue, setGenQueue] = useState([]);
  const [genErrors, setGenErrors] = useState({});
  const genCancelRef = useRef(false);
  const [project, setProject] = useState(DEFAULT_PROJECT);
  const buildFrameRef = useRef(null);
  const [buildResults, setBuildResults] = useState(null);
  const [selfChecks, setSelfChecks] = useState({});
  const [writeText, setWriteText] = useState("");
  const [writeResults, setWriteResults] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [draftSub, setDraftSub] = useState(null); // { drawing, via } read from a file or share link
  const [draftResults, setDraftResults] = useState(null);
  const [draftConfirm, setDraftConfirm] = useState({}); // self checks a drawing cannot prove, keyed by check label
  const [draftInput, setDraftInput] = useState("");
  const [draftMsg, setDraftMsg] = useState("");
  const [draftSelf, setDraftSelf] = useState(false);
  const genAbortRef = useRef(null);
  const [cancelledKey, setCancelledKey] = useState(null);
  const [expandedId, setExpandedId] = useState("core-js");
  const [confirmDel, setConfirmDel] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupText, setBackupText] = useState("");
  const [backupMsg, setBackupMsg] = useState("");
  const [activeCourseId, setActiveCourseId] = useState(null);
  const [apiKey, setApiKey] = useState("");
  const [modelId, setModelId] = useState(DEFAULT_MODEL);
  const [provider, setProvider] = useState("claude");
  const [claudeKey, setClaudeKey] = useState("");
  const [claudeModel, setClaudeModel] = useState(DEFAULT_CLAUDE_MODEL);
  const [showKey, setShowKey] = useState(false);
  // hints and tutor
  const [workedN, setWorkedN] = useState(0);
  const [hintN, setHintN] = useState(0);
  const [retries, setRetries] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [elim, setElim] = useState([]);
  const [revealN, setRevealN] = useState(0);
  const [hintText, setHintText] = useState("");
  const [tutorNote, setTutorNote] = useState("");
  const [tutorBusy, setTutorBusy] = useState(false);

  useEffect(() => { libRef.current = library; }, [library]);
  useEffect(() => { skillsRef.current = skills; }, [skills]);
  useEffect(() => { deckRef.current = deck; }, [deck]);

  /* apply style preferences to the document */
  useEffect(() => {
    const root = document.documentElement;
    let skin = prefs.skin;
    if (!skin) {
      try { skin = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "chalk" : "notebook"; }
      catch (e) { skin = "notebook"; }
    }
    root.setAttribute("data-skin", skin);
    root.setAttribute("data-size", prefs.size || "m");
    root.setAttribute("data-wide", prefs.wide ? "on" : "off");
    root.setAttribute("data-heads", prefs.heads || "serif");
  }, [prefs]);

  const loadProfiles = async () => {
    let reg = { profiles: [{ id: "default", name: "Learner" }], activeId: "default" };
    try {
      const r = await rawStorage.get(PROFILES_KEY);
      if (r && r.value) reg = JSON.parse(r.value);
    } catch (e) {}
    if (!Array.isArray(reg.profiles) || !reg.profiles.length) reg.profiles = [{ id: "default", name: "Learner" }];
    if (!reg.profiles.some((p) => p.id === reg.activeId)) reg.activeId = reg.profiles[0].id;
    setProfiles(reg);
    STORE_PREFIX = reg.activeId === "default" ? "" : "p:" + reg.activeId + ":";
    return reg;
  };

  const loadAll = async () => {
    // reset to defaults first, so switching profiles never leaks state
    setLearner({ xp: 0, streak: 0, lastDay: null, history: [], courseProgress: {}, dayXp: null, lastLesson: null });
    setSkills({}); skillsRef.current = {};
    setDeck([]); deckRef.current = [];
    setSched({}); schedRef.current = {};
    setPracticeSeen([]);
    setApiKey(""); setClaudeKey("");
    setModelId(DEFAULT_MODEL); setClaudeModel(DEFAULT_CLAUDE_MODEL);
    setProvider("claude");
    setGenErrors({});
    setProject(DEFAULT_PROJECT);
    try {
      const r = await storage.get(PROJECT_KEY);
      if (r && r.value) setProject({ ...DEFAULT_PROJECT, ...JSON.parse(r.value) });
    } catch (e) {}
    setDrafts({});
    try {
      const rdr = await storage.get(DRAFTS_KEY);
      if (rdr && rdr.value) setDrafts(JSON.parse(rdr.value) || {});
    } catch (e) {}
    {
      let loadedProgress = {};
      try {
        const r = await storage.get(LEARNER_KEY);
        if (r && r.value) {
          const lr = { courseProgress: {}, dayXp: null, ...JSON.parse(r.value) };
          loadedProgress = lr.courseProgress || {};
          setLearner(lr);
        }
      } catch (e) {}
      try {
        let sc = {};
        const rsc = await storage.get(SCHED_KEY);
        if (rsc && rsc.value) sc = JSON.parse(rsc.value) || {};
        // lessons finished before spaced review existed join the schedule,
        // weakest first, three a day, so old material resurfaces gently
        const ratioOf = (v) => { const m = /^(\d+)\/(\d+)$/.exec(v || ""); return m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 1; };
        const missing = Object.keys(loadedProgress).filter((k) => !sc[k]).sort((a, b) => ratioOf(loadedProgress[a]) - ratioOf(loadedProgress[b]));
        if (missing.length && MASTER) {
          missing.forEach((k, i) => { sc[k] = { reps: 1, interval: 1, ease: 2.5, lapses: 0, last: dayStr(0), due: dayStr(Math.floor(i / 3)) }; });
          try { await storage.set(SCHED_KEY, JSON.stringify(sc)); } catch (e) {}
        }
        setSched(sc); schedRef.current = sc;
      } catch (e) {}
      try {
        const rps = await storage.get(PSEEN_KEY);
        if (rps && rps.value) setPracticeSeen(JSON.parse(rps.value) || []);
      } catch (e) {}
      try {
        const r2 = await storage.get(LIB_KEY);
        if (r2 && r2.value) setLibrary(withBuiltins(JSON.parse(r2.value)));
        else setLibrary(withBuiltins({ courses: [] }));
      } catch (e) {
        setLibrary(withBuiltins({ courses: [] }));
      }
      try {
        const rs = await storage.get(SKILLS_KEY);
        if (rs && rs.value) setSkills(JSON.parse(rs.value));
      } catch (e) {}
      try {
        const rd = await storage.get(DECK_KEY);
        if (rd && rd.value) setDeck(JSON.parse(rd.value));
      } catch (e) {}
      try {
        const rk = await storage.get(KEY_KEY);
        if (rk && rk.value) setApiKey(rk.value);
      } catch (e) {}
      try {
        const rm = await storage.get(MODEL_KEY);
        if (rm && rm.value) setModelId(rm.value);
      } catch (e) {}
      try {
        const rc = await storage.get(CLAUDE_KEY_KEY);
        if (rc && rc.value) setClaudeKey(rc.value);
      } catch (e) {}
      try {
        const rcm = await storage.get(CLAUDE_MODEL_KEY);
        if (rcm && rcm.value) setClaudeModel(rcm.value);
      } catch (e) {}
      try {
        const rpv = await storage.get(PROVIDER_KEY);
        if (rpv && rpv.value) setProvider(rpv.value);
      } catch (e) {}
      let p = DEFAULT_PREFS;
      try {
        const rp = await storage.get(PREFS_KEY);
        if (rp && rp.value) p = { ...DEFAULT_PREFS, ...JSON.parse(rp.value) };
      } catch (e) {}
      setPrefs(p);
      if (!p.onboarded) setScreen("onboard");
    }
  };

  useEffect(() => {
    (async () => {
      await loadProfiles();
      await loadAll();
    })();
  }, []);

  /* ---- profile switching ---- */
  const activateProfile = async (reg) => {
    setProfiles(reg);
    try { await rawStorage.set(PROFILES_KEY, JSON.stringify(reg)); } catch (e) {}
    STORE_PREFIX = reg.activeId === "default" ? "" : "p:" + reg.activeId + ":";
    setTab("learn");
    setScreen("home");
    setLesson(null);
    setActiveCourseId(null);
    setPendingPick(null);
    setEditCourseId(null);
    setLibrarySearch("");
    setCourseFilter("all");
    setObStep(0);
    setBackupText("");
    setBackupMsg("");
    await loadAll();
  };
  const switchProfile = (id) => {
    if (id === profiles.activeId) return;
    activateProfile({ ...profiles, activeId: id });
  };
  const addProfile = (name) => {
    const nm = (name || "").trim() || "Learner " + (profiles.profiles.length + 1);
    const id = "u" + Date.now().toString(36);
    activateProfile({ profiles: [...profiles.profiles, { id, name: nm }], activeId: id });
  };

  const persistKey = async (k) => { setApiKey(k); try { await storage.set(KEY_KEY, k); } catch (e) {} };
  const persistModel = async (m) => { setModelId(m); try { await storage.set(MODEL_KEY, m); } catch (e) {} };
  const persistClaudeKey = async (k) => { setClaudeKey(k); try { await storage.set(CLAUDE_KEY_KEY, k); } catch (e) {} };
  const persistClaudeModel = async (m) => { setClaudeModel(m); try { await storage.set(CLAUDE_MODEL_KEY, m); } catch (e) {} };
  const persistProvider = async (p) => { setProvider(p); try { await storage.set(PROVIDER_KEY, p); } catch (e) {} };
  const persistLearner = async (next) => { setLearner(next); try { await storage.set(LEARNER_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistLib = async (next) => { const clean = stripMaster(next); setLibrary(clean); libRef.current = next; try { await storage.set(LIB_KEY, JSON.stringify(clean)); } catch (e) {} };
  const persistSched = async (next) => { setSched(next); schedRef.current = next; try { await storage.set(SCHED_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistPracticeSeen = async (next) => { const cut = next.slice(-4000); setPracticeSeen(cut); try { await storage.set(PSEEN_KEY, JSON.stringify(cut)); } catch (e) {} };
  const persistPrefs = async (next) => { setPrefs(next); try { await storage.set(PREFS_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistSkills = async (next) => { setSkills(next); skillsRef.current = next; try { await storage.set(SKILLS_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistDeck = async (next) => { setDeck(next); deckRef.current = next; try { await storage.set(DECK_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistProject = async (next) => { setProject(next); try { await storage.set(PROJECT_KEY, JSON.stringify(next)); } catch (e) {} };
  const persistDrafts = async (next) => { setDrafts(next); try { await storage.set(DRAFTS_KEY, JSON.stringify(next)); return true; } catch (e) { return false; } };

  /* ---- backup: everything but API keys, as pasteable JSON ---- */
  const doExport = () => {
    const blob = JSON.stringify({
      v: 1,
      exported: new Date().toISOString(),
      learner,
      library: stripMaster(libraryRaw),
      sched,
      prefs,
      skills,
      deck,
      project,
      drafts,
      provider,
      modelId,
      claudeModel,
    });
    setBackupText(blob);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(blob);
        setBackupMsg("Copied to clipboard, paste it somewhere safe (notes, email to yourself).");
      } else {
        setBackupMsg("Copy the text below and save it somewhere safe.");
      }
    } catch (e) {
      setBackupMsg("Copy the text below and save it somewhere safe.");
    }
  };
  const doImport = () => {
    try {
      const d = JSON.parse(backupText);
      if (!d || d.v !== 1) throw new Error("missing version marker");
      if (d.learner) persistLearner({ courseProgress: {}, dayXp: null, ...d.learner });
      if (d.library) persistLib(withBuiltins(d.library));
      if (d.prefs) persistPrefs({ ...DEFAULT_PREFS, ...d.prefs, onboarded: true });
      if (d.project) persistProject({ ...DEFAULT_PROJECT, ...d.project });
      if (d.drafts && typeof d.drafts === "object") persistDrafts(d.drafts);
      if (d.skills) persistSkills(d.skills);
      if (Array.isArray(d.deck)) persistDeck(d.deck);
      if (d.sched && typeof d.sched === "object") persistSched(d.sched);
      if (d.provider) persistProvider(d.provider);
      if (d.modelId) persistModel(d.modelId);
      if (d.claudeModel) persistClaudeModel(d.claudeModel);
      setBackupMsg("Imported. XP, courses, mastery, review deck and prints restored on this device.");
    } catch (e) {
      setBackupMsg("That doesn't look like a Prexis backup (" + e.message + ").");
    }
  };

  /* ---- adaptive engine ---- */
  const bumpSkill = (obj, topicLabel, score, w) => {
    const key = topicKey(topicLabel);
    if (!key) return;
    const cur = obj[key];
    const next = !cur
      ? { ema: score, n: 1, last: dayStr(0), label: String(topicLabel).trim(), hist: [] }
      : { ema: cur.ema * (1 - w) + score * w, n: cur.n + 1, last: dayStr(0), label: cur.label, hist: cur.hist || [] };
    next.hist = [...next.hist, { d: dayStr(0), e: Math.round(next.ema * 100) }].slice(-40);
    obj[key] = next;
  };
  const recLevel = (sk) => {
    if (!sk || sk.n < 2) return null;
    if (sk.ema >= 0.85) return "Advanced";
    if (sk.ema >= 0.55) return "Intermediate";
    return "Beginner";
  };
  const cardKeyOf = (s) => s.type + "::" + (s.prompt || s.heading || "");
  const addToDeck = (s) => {
    if (lessonSource && lessonSource.review) return;
    const key = cardKeyOf(s);
    if (deckRef.current.some((c) => c.key === key)) return;
    const card = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      key,
      topic: lessonTopic || "general",
      step: deep(s),
      // remember where this came from, so struggling cards can be re-taught
      src: lessonSource && lessonSource.courseId !== undefined
        ? { courseId: lessonSource.courseId, u: lessonSource.u, l: lessonSource.l }
        : null,
      due: dayStr(1),
      interval: 1,
      ease: 2.5,
      seen: 0,
      lapses: 0,
    };
    persistDeck([...deckRef.current, card].slice(-60));
  };
  const today = dayStr(0);
  const dueCards = deck.filter((c) => c.due <= today);
  // spaced review of whole lessons: "courseId:u:l" -> SM-2 state
  const lessonAtKey = (k) => {
    const m = /^(.+):(\d+):(\d+)$/.exec(k);
    if (!m) return null;
    const c = library.courses.find((x) => x.id === m[1]);
    const ls = c && c.units[Number(m[2])] && c.units[Number(m[2])].lessons[Number(m[3])];
    return ls && ls.status === "ready" && Array.isArray(ls.steps) && ls.steps.some((st) => ["mcq", "numeric", "order", "output"].includes(st.type)) ? { course: c, ls } : null;
  };
  const dueLessons = Object.entries(sched)
    .filter(([k, v]) => v && v.due && v.due <= today && lessonAtKey(k))
    .sort((a, b) => a[1].due.localeCompare(b[1].due));
  const reviewCount = dueCards.length + dueLessons.length;
  // learner tier per Master subject: 1-4 for Beginner to Expert, 4 + N for Master N
  const tierFor = (sid) => {
    if (!MASTER) return 1;
    let best = 1;
    Object.keys(learner.courseProgress || {}).forEach((k) => {
      const cid = k.split(":")[0];
      if (MASTER.subjectOfCourse(cid) !== sid) return;
      const mm = /^master-[a-z]+-(\d+)$/.exec(cid);
      const c = mm ? null : CONTENT.courses.find((x) => x.id === cid);
      best = Math.max(best, mm ? 4 + Number(mm[1]) : MASTER.tierOf(c && c.level));
    });
    return best;
  };
  const sidOfLabel = (label) => {
    if (!MASTER) return null;
    const key = topicKey(label);
    const c = library.courses.find((x) => topicKey(x.subject) === key || topicKey(x.title) === key);
    return c ? MASTER.subjectOfCourse(c.id) : null;
  };

  /* Smart review session:
     - priority: most-lapsed first, then most overdue
     - interleaved so two cards of the same topic never sit adjacent
     - a card missed twice gets its lesson's concept + worked example
       replayed BEFORE the question (re-teach, then re-test)
     - with an AI key, questions are rewritten as fresh variants testing
       the same idea, each verified before use (originals on failure) */
  const startReview = async () => {
    const due = [...dueCards].sort((a, b) => (b.lapses - a.lapses) || a.due.localeCompare(b.due));
    const cards = interleaveByTopic(due.slice(0, 8));
    const lessonsDue = dueLessons.slice(0, cards.length >= 6 ? 2 : 4);
    if (!cards.length && !lessonsDue.length) return;
    const variantByCard = {};
    if (aiKey().trim() && cards.length) {
      setLoadingLabel("Smart review");
      setScreen("loading");
      try {
        const res = await askAI(
          `These practice questions were answered wrong before. For each one, write ONE fresh question testing the SAME idea with different surface details (different numbers, strings, names, or scenario). Keep the exact same "type" and JSON shape as the original, including a 1-2 sentence "explain". For type code: the solution MUST pass every one of its own tests. For type output: expect MUST be exactly what the code prints. For type order: items MUST be listed in the correct order.
Originals:
${JSON.stringify(cards.map((c, i) => ({ i, step: c.step })))}
Respond with ONLY valid JSON, no fences: {"variants":[{"i":0,"step":{...}}]}`,
          { maxTokens: 2600 }
        );
        for (const v of res.variants || []) {
          const c = cards[v.i];
          if (c && (await validVariant(c.step, v.step))) variantByCard[c.id] = v.step;
        }
      } catch (e) { console.error("variant generation failed", e); }
      setLoadingLabel(null);
    }
    const steps = [];
    const meta = []; // per-step: card id for graded steps, null for re-teach steps
    for (const c of cards) {
      if (c.lapses >= 2 && c.src && steps.length < 12) {
        const ls = contentLessonAt(c.src.courseId, c.src.u, c.src.l);
        if (ls) {
          const concept = ls.steps.find((s) => s.type === "concept");
          const worked = ls.steps.find((s) => s.type === "worked");
          if (concept) { steps.push(deep(concept)); meta.push(null); }
          if (worked && steps.length < 13) { steps.push(deep(worked)); meta.push(null); }
        }
      }
      steps.push(deep(variantByCard[c.id] || c.step));
      meta.push(c.id);
    }
    // due lessons: one or two of their graded questions each (re-rolled
    // where the step is parameterized), then the lesson is rescheduled
    lessonsDue.forEach(([k]) => {
      const hit = lessonAtKey(k);
      if (!hit) return;
      const graded = shuffle(hit.ls.steps.filter((st) => ["mcq", "numeric", "order", "output"].includes(st.type)));
      graded.slice(0, 2).forEach((st) => { steps.push(deep(st)); meta.push("L:" + k); });
    });
    launchLesson({ title: "Smart review", steps }, { review: meta }, "");
  };

  useEffect(() => {
    if (screen !== "lesson" || !lesson) return;
    const s = lesson.steps[idx];
    if (s && s.type === "order" && Array.isArray(s.items)) {
      let pool = shuffle(s.items);
      if (pool.length > 1 && pool.join("|") === s.items.join("|")) pool.push(pool.shift());
      setOrderPool(pool);
      setOrderSeq([]);
    }
    if (s && s.type === "explore") setSliderVal((Number(s.min) + Number(s.max)) / 2);
    if (s && s.type === "code") {
      setCodeText(s.starter || "");
      setTestResults(null);
      setAttempts(0);
      setShowSol(false);
    }
    setWorkedN(0);
    setHintN(0);
    setRetries(0);
    setBuildResults(null);
    setSelfChecks({});
    setWriteText(s && s.type === "write" ? s.starter || "" : "");
    setWriteResults(null);
    setDraftSub(null);
    setDraftResults(null);
    setDraftInput("");
    setDraftMsg("");
    setDraftSelf(false);
    setDraftConfirm({});
    setRevealed(false);
    setElim([]);
    setRevealN(0);
    setHintText("");
    setTutorNote("");
    setTutorBusy(false);
    setExitArm(false);
  }, [screen, lesson, idx]);

  useEffect(() => {
    const onKey = (e) => {
      if (screen !== "lesson" || !lesson) return;
      const s = lesson.steps[idx];
      if (!s) return;
      if (checked && (correct || revealed) && e.key === "Enter") { e.preventDefault(); advance(); return; }
      if (checked) return;
      if (s.type === "mcq" && e.key >= "1" && e.key <= "4") {
        const i = Number(e.key) - 1;
        if (s.options[i] !== undefined && !elim.includes(i)) setSel(i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* Shuffle MCQ options at launch so the right answer has no home position
     (both curated and AI lessons otherwise develop one). */
  const prepSteps = (steps) =>
    steps.map((s) => {
      s = rollStep(s);
      if (s.type === "mcq" && Array.isArray(s.options) && typeof s.answer === "number") {
        const idx = shuffle(s.options.map((_, i) => i));
        return { ...s, options: idx.map((i) => s.options[i]), answer: idx.indexOf(s.answer) };
      }
      return s;
    });

  const launchLesson = (parsed, source, topicStr) => {
    parsed = { ...parsed, steps: prepSteps(parsed.steps) };
    setLesson(parsed);
    setLessonSource(source);
    setLessonTopic(topicStr || "");
    setMarks(new Array(parsed.steps.length).fill(null));
    setHintMarks(new Array(parsed.steps.length).fill(0));
    setStepGains(new Array(parsed.steps.length).fill(0));
    setIdx(0);
    setSel(null);
    setNum("");
    setChecked(false);
    setCorrect(false);
    setSXp(0);
    setSRight(0);
    setSTotal(0);
    setErr("");
    setScreen("lesson");
  };

  const aiKey = () => (provider === "claude" ? claudeKey : apiKey);
  const aiName = () => (provider === "claude" ? "Claude" : "Grok");
  const askAI = (prompt, extra) => {
    if (provider === "claude") return askClaude(prompt, { key: claudeKey.trim(), model: claudeModel, ...extra });
    return askGrok(prompt, { key: apiKey.trim(), model: modelId, ...extra });
  };

  const adaptContext = (topicLabel) => {
    const key = topicKey(topicLabel);
    const sk = skillsRef.current[key];
    const missed = deckRef.current
      .filter((c) => topicKey(c.topic) === key)
      .slice(-3)
      .map((c) => c.step.prompt || c.step.heading)
      .filter(Boolean);
    const recent = (learner.history || []).slice(0, 5).map((h) => h.t);
    if (!sk && !missed.length && !recent.length) return "";
    let note = "";
    if (sk) note += `The learner's recent accuracy on this subject is ${Math.round(sk.ema * 100)}% over ${sk.n} sessions. Pitch difficulty accordingly. `;
    if (recent.length) note += `They recently completed lessons titled: ${recent.join("; ")}. Do NOT repeat that material, go further or take a genuinely new angle. `;
    if (missed.length) note += `They recently got these wrong: ${missed.join(" / ")}. Reteach those ideas from a fresh angle before testing them again.`;
    return note.trim();
  };

  /* Progression: a matched subject should not replay lesson 1 forever.
     Serve the preferred lesson if it's new, else the first unfinished
     lesson in that course, else the learner's weakest one to redo. */
  const nextInCourse = (courseId, preferred) => {
    const course = CONTENT.courses.find((c) => c.id === courseId);
    if (!course) return preferred;
    const prog = learner.courseProgress || {};
    const all = [];
    course.units.forEach((u, ui) => u.lessons.forEach((_, li) => all.push({ courseId, u: ui, l: li, key: courseId + ":" + ui + ":" + li })));
    if (!prog[courseId + ":" + preferred.u + ":" + preferred.l]) return preferred;
    const fresh = all.find((x) => !prog[x.key]);
    if (fresh) return fresh;
    const ratio = (s) => { const m = /^(\d+)\/(\d+)$/.exec(s || ""); return m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 1; };
    return all.reduce((worst, x) => (ratio(prog[x.key]) < ratio(prog[worst.key]) ? x : worst), all[0]);
  };

  /* Launch a curated lesson WITH its course identity, so completion is
     recorded and the next visit to this subject moves forward. */
  const launchFromLibrary = (courseId, u, l, topicStr) => {
    const pick = nextInCourse(courseId, { courseId, u, l });
    const ls = contentLessonAt(pick.courseId, pick.u, pick.l);
    if (!ls) return false;
    setActiveCourseId(pick.courseId);
    launchLesson({ title: ls.title, steps: deep(ls.steps) }, { courseId: pick.courseId, u: pick.u, l: pick.l, via: "quick" }, topicStr);
    return true;
  };

  const startQuick = async (t) => {
    const chosen = (t || topic).trim();
    if (!chosen) return;
    const sk = skills[topicKey(chosen)];
    const lvl = levelTouched ? level : (recLevel(sk) || level);
    if (!levelTouched && recLevel(sk)) setLevel(recLevel(sk));
    setErr("");
    // Curated library first: a strong match beats generating anything.
    // Without a key any decent match serves; with a key only a full match
    // short-circuits, so specific asks still get a custom AI lesson.
    const match = findLocalLesson(chosen, lvl, lockedId);
    const routed = routeLevel(findLocalLesson(chosen, lvl), chosen, lvl);
    if (routed) {
      if (!routed.locked) { if (launchFromLibrary(routed.courseId, routed.u, routed.l, chosen)) return; }
      else if (levelTouched) { setErr(routed.locked); return; }
    }
    const threshold = 0.45;
    if (match && match.score >= threshold) {
      if (launchFromLibrary(match.courseId, match.u, match.l, chosen)) return;
    }
    if (!aiKey().trim()) {
      // Weak match still beats nothing; otherwise say so honestly instead
      // of serving the same generic filler lesson every time.
      if (match && match.score >= 0.34 && launchFromLibrary(match.courseId, match.u, match.l, chosen)) return;
      setErr(`“${chosen}” isn't in the built-in library yet. Add an API key in Studio and the AI will write a fresh lesson for it, or pick a library topic below.`);
      return;
    }
    setScreen("loading");
    try {
      let parsed = null;
      if (aiKey().trim()) {
        const ctx = adaptContext(chosen);
        parsed = await askAI(
          `Create one short interactive lesson teaching: "${chosen}". Learner level: ${lvl}.
${ctx ? ctx + "\n" : ""}Respond with ONLY valid JSON. No markdown fences, no text before or after. Keep the whole response under 700 words.
Schema: {"title":"short punchy lesson title","steps":[...]}
${lessonSchema}`,
          { maxTokens: 2500 }
        );
      }
      if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) throw new Error("bad shape");
      launchLesson(tidyLesson(parsed), null, chosen);
    } catch (e) {
      console.error(e);
      // AI failed: a related library lesson beats an error, but never
      // serve unrelated filler. It reads as the app repeating itself.
      if (match && match.score >= 0.34 && launchFromLibrary(match.courseId, match.u, match.l, chosen)) return;
      setErr(e.message === "NO_KEY"
        ? "Add an API key in Studio, or pick a built-in topic."
        : aiName() + " couldn't build that. " + (e.message || "Try again."));
      setScreen("home");
    }
  };

  const draftCourse = async () => {
    const s = subject.trim();
    if (!s || drafting) return;
    setStudioErr("");
    setDrafting(true);
    try {
      let outline;
      if (aiKey().trim()) {
        outline = await askAI(
          `Design a compact course teaching: "${s}". Learner level: ${sLevel}.
Respond with ONLY valid JSON, no fences, under 250 words.
{"title":"course title","units":[{"title":"unit title","lessons":["lesson title","lesson title","lesson title"]}]}
Exactly 2 units with exactly 3 lesson titles each, sequenced so difficulty builds. Titles under 6 words.`,
          { maxTokens: 800 }
        );
      } else {
        const c = localCourse(s, sLevel);
        outline = { title: c.title, units: c.units.map((u) => ({ title: u.title, lessons: u.lessons.map((l) => l.title) })) };
      }
      if (!outline || !Array.isArray(outline.units)) throw new Error("bad outline");
      const course = {
        id: Date.now().toString(36),
        subject: s,
        level: sLevel,
        title: outline.title || s,
        units: outline.units.map((u) => ({
          title: u.title,
          lessons: (u.lessons || []).map((lt) => ({ title: lt, status: "todo", steps: [], flagged: 0 })),
        })),
      };
      const next = deep(libRef.current);
      next.courses.unshift(course);
      await persistLib(next);
      setExpandedId(course.id);
      setSubject("");
    } catch (e) {
      console.error(e);
      setStudioErr(aiKey().trim() ? aiName() + " draft failed. " + (e.message || "Try again.") : "Course draft failed. Try again.");
    }
    setDrafting(false);
  };

  const generateOne = async (courseId, u, l) => {
    genCancelRef.current = false;
    setCancelledKey(null);
    const course = libRef.current.courses.find((c) => c.id === courseId);
    if (!course) return false;
    const unit = course.units[u];
    const lessonTitle = unit.lessons[l].title;
    const prior = [];
    course.units.forEach((uu, ui) =>
      uu.lessons.forEach((ll, li) => {
        if (ui < u || (ui === u && li < l)) prior.push(ll.title);
      })
    );
    setGenState({ courseId, u, l, phase: "writing" });
    // local generation is near-instant; hold each phase long enough to read
    if (!aiKey().trim()) await sleep(450);
    const ctrl = new AbortController();
    genAbortRef.current = ctrl;
    try {
      let gen;
      if (aiKey().trim()) {
        const ctx = adaptContext(course.subject);
        const writeLesson = () => askAI(
          `Write one interactive lesson.
Course: "${course.title}", learner level ${course.level}. Unit: "${unit.title}". This lesson: "${lessonTitle}".
Earlier lessons already covered: ${prior.join("; ") || "none"}. Build on them, do not repeat them.
${ctx ? ctx + "\n" : ""}Respond with ONLY valid JSON. No markdown fences, no text before or after. Under 700 words.
Schema: {"title":"${lessonTitle}","steps":[...]}
${lessonSchema}`,
          { maxTokens: 2500, signal: ctrl.signal }
        );
        try {
          gen = await writeLesson();
        } catch (e) {
          // one automatic retry on a transient API failure, visible as its own phase
          if (genCancelRef.current || e.name === "AbortError") throw e;
          setGenState({ courseId, u, l, phase: "retrying" });
          gen = await writeLesson();
        }
      } else {
        gen = localCourseLesson(course.subject || course.title, lessonTitle, course.level);
      }
      if (!gen || !Array.isArray(gen.steps) || gen.steps.length === 0) throw new Error("bad shape");
      tidyLesson(gen);
      gen.title = lessonTitle;

      setGenState({ courseId, u, l, phase: "checking" });
      if (!aiKey().trim()) await sleep(350);
      if (genCancelRef.current) { setGenState(null); return false; }
      let flagged = await verifyLesson(gen);

      const graded = gen.steps.map((s, i) => ({ s, i })).filter((x) => x.s.type === "mcq" || x.s.type === "numeric");
      if (aiKey().trim() && graded.length > 0) {
        setGenState({ courseId, u, l, phase: "verifying" });
        try {
          const ver = await askAI(
            `Solve these questions independently and carefully. Respond with ONLY valid JSON, no fences:
{"answers":[{"i":0,"answer":2}]}
For multiple choice, "answer" is the 0-based index of the correct option. For numeric, "answer" is the number.
Questions:
${graded
  .map((x) =>
    x.s.type === "mcq"
      ? `[${x.i}] MCQ: ${x.s.code ? "Code: " + x.s.code + " " : ""}${x.s.prompt} Options: ${x.s.options.map((o, j) => j + ": " + o).join(" | ")}`
      : `[${x.i}] NUMERIC: ${x.s.prompt}`
  )
  .join("\n")}`,
            { maxTokens: 600, signal: ctrl.signal }
          );
          const byI = {};
          (ver.answers || []).forEach((a) => { byI[a.i] = a.answer; });
          graded.forEach((x) => {
            const va = byI[x.i];
            let ok = false;
            if (x.s.type === "mcq") ok = Number(va) === Number(x.s.answer);
            else {
              const tol = typeof x.s.tolerance === "number" ? x.s.tolerance : Math.max(0.01, Math.abs(x.s.answer) * 0.01);
              ok = typeof va === "number" && Math.abs(va - x.s.answer) <= tol;
            }
            x.s.verified = ok;
            if (!ok) flagged += 1;
          });
        } catch (e) {
          console.error("verify failed", e);
        }
      }

      const next = deep(libRef.current);
      const nc = next.courses.find((c) => c.id === courseId);
      nc.units[u].lessons[l] = { title: lessonTitle, status: "ready", steps: gen.steps, flagged };
      await persistLib(next);
      setGenErrors((prev) => { const nx = { ...prev }; delete nx[courseId + ":" + u + ":" + l]; return nx; });
      setGenState(null);
      return true;
    } catch (e) {
      setGenState(null);
      if (genCancelRef.current || e.name === "AbortError") return false; // cancelled: no FAILED marker
      console.error(e);
      setGenErrors((prev) => ({ ...prev, [courseId + ":" + u + ":" + l]: String(e.message || "generation failed") }));
      return false;
    }
  };

  const generateAll = async (courseId) => {
    setStudioErr("");
    const course = libRef.current.courses.find((c) => c.id === courseId);
    if (!course) return;
    genCancelRef.current = false;
    const targets = [];
    course.units.forEach((u, ui) =>
      u.lessons.forEach((l, li) => { if (l.status !== "ready") targets.push({ u: ui, l: li }); })
    );
    setGenQueue(targets.map((t) => courseId + ":" + t.u + ":" + t.l));
    for (const t of targets) {
      if (genCancelRef.current) break;
      setGenQueue((q) => q.filter((k) => k !== courseId + ":" + t.u + ":" + t.l));
      await generateOne(courseId, t.u, t.l); // a failure marks the lesson FAILED and the queue moves on
      await sleep(150);
    }
    setGenQueue([]);
    setGenState(null);
  };

  const cancelGeneration = () => {
    genCancelRef.current = true;
    const st = genState;
    if (st) setCancelledKey(st.courseId + ":" + st.u + ":" + st.l);
    try { genAbortRef.current && genAbortRef.current.abort(); } catch (e) {}
    setGenQueue([]);
  };

  /* ---- in-Studio editor ---- */
  const renameCourse = (courseId, title) => {
    const next = deep(libRef.current);
    const c = next.courses.find((x) => x.id === courseId);
    if (!c) return;
    c.title = title;
    persistLib(next);
  };
  const renameLesson = (courseId, u, l, title) => {
    const next = deep(libRef.current);
    const c = next.courses.find((x) => x.id === courseId);
    if (!c) return;
    c.units[u].lessons[l].title = title;
    persistLib(next);
  };
  const addLessonTo = (courseId, u) => {
    const next = deep(libRef.current);
    const c = next.courses.find((x) => x.id === courseId);
    if (!c) return;
    c.units[u].lessons.push({ title: "New lesson", status: "todo", steps: [], flagged: 0 });
    persistLib(next);
  };
  /* Swap a lesson with its neighbor, and remap every positional record:
     progress scores, the resume pointer, and review-card sources, so
     they follow the lesson, not the slot. */
  const moveLesson = (courseId, u, l, dir) => {
    const next = deep(libRef.current);
    const c = next.courses.find((x) => x.id === courseId);
    if (!c) return;
    const arr = c.units[u].lessons;
    const j = l + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[l], arr[j]] = [arr[j], arr[l]];
    persistLib(next);
    const keyA = courseId + ":" + u + ":" + l;
    const keyB = courseId + ":" + u + ":" + j;
    const prog = { ...(learner.courseProgress || {}) };
    const a = prog[keyA], b = prog[keyB];
    if (b !== undefined) prog[keyA] = b; else delete prog[keyA];
    if (a !== undefined) prog[keyB] = a; else delete prog[keyB];
    let lastLesson = learner.lastLesson || null;
    if (lastLesson && lastLesson.courseId === courseId && lastLesson.u === u) {
      if (lastLesson.l === l) lastLesson = { ...lastLesson, l: j };
      else if (lastLesson.l === j) lastLesson = { ...lastLesson, l: l };
    }
    persistLearner({ ...learner, courseProgress: prog, lastLesson });
    const nd = deep(deckRef.current);
    let changed = false;
    nd.forEach((card) => {
      if (card.src && card.src.courseId === courseId && card.src.u === u) {
        if (card.src.l === l) { card.src.l = j; changed = true; }
        else if (card.src.l === j) { card.src.l = l; changed = true; }
      }
    });
    if (changed) persistDeck(nd);
  };
  const regenerateWeakest = (courseId) => {
    const course = libRef.current.courses.find((x) => x.id === courseId);
    if (!course) return;
    const prog = learner.courseProgress || {};
    let worst = null, worstR = 1.01;
    course.units.forEach((uu, ui) =>
      uu.lessons.forEach((ll, li) => {
        const v = prog[courseId + ":" + ui + ":" + li];
        if (!v || ll.status !== "ready") return;
        const m = /^(\d+)\/(\d+)$/.exec(v);
        const r = m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 1;
        if (r < worstR) { worstR = r; worst = { u: ui, l: li }; }
      })
    );
    if (!worst) { setStudioErr("Complete a lesson in this course first: \u201cweakest\u201d needs scores to compare."); return; }
    setStudioErr("");
    generateOne(courseId, worst.u, worst.l);
  };

  const startLibraryLesson = async (courseId, u, l) => {
    const course = library.courses.find((c) => c.id === courseId);
    if (lockOf(course)) return;
    const ls = course.units[u].lessons[l];
    if (ls.status !== "ready") return;
    let steps = ls.steps;
    const replayScore = (learner.courseProgress || {})[courseId + ":" + u + ":" + l];
    if (replayScore && aiKey().trim()) {
      // replaying a passed lesson with a key: re-test with verified fresh
      // variants instead of the questions the learner already answered
      const fixed = steps.map((st, i) => ({ st, i })).filter((x) => ["mcq", "numeric", "order", "output"].includes(x.st.type) && !x.st.gen);
      if (fixed.length) {
        setLoadingLabel("Fresh variants");
        setScreen("loading");
        try {
          const res = await askAI(
            `You are re-testing a learner who already passed this lesson once. For each question below, write ONE fresh variant testing the SAME idea with different surface details (different numbers, strings, names, or scenario). Keep the exact same "type" and JSON shape as the original, including a 1-2 sentence "explain". For type output: expect MUST be exactly what the code prints. For type order: items MUST be listed in the correct order.
Originals:
${JSON.stringify(fixed.map((x, k) => ({ i: k, step: x.st })))}
Respond with ONLY valid JSON, no fences: {"variants":[{"i":0,"step":{...}}]}`,
            { maxTokens: 2600 }
          );
          const next = deep(steps);
          for (const v of res.variants || []) {
            const x = fixed[v.i];
            if (x && (await validVariant(x.st, v.step))) next[x.i] = { ...v.step };
          }
          steps = next;
        } catch (e) { console.error("replay variants failed", e); }
        setLoadingLabel(null);
      }
    }
    launchLesson({ title: ls.title, steps }, { courseId, u, l }, course.subject);
  };

  /* Practice mode, Brilliant-style: an on-demand set of graded questions
     for one subject, drawn from its library lessons. Steps from lessons
     you scored low on are weighted heaviest, your open review misses for
     the subject lead the set, and parameterized questions re-roll, so no
     two practice runs are the same. */
  const startPractice = (label, sidIn) => {
    const key = topicKey(label);
    const sid = MASTER ? (sidIn || sidOfLabel(label)) : null;
    const gradedT = ["mcq", "numeric", "order", "output", "code"];
    const pool = [];
    library.courses.forEach((c) => {
      if (topicKey(c.subject) !== key && topicKey(c.title) !== key) return;
      if (c.master && lockOf(c)) return; // a locked Master level is not practice material yet
      c.units.forEach((un, ui) =>
        un.lessons.forEach((l, li) => {
          if (l.status !== "ready" || !Array.isArray(l.steps)) return;
          const sc = (learner.courseProgress || {})[c.id + ":" + ui + ":" + li];
          let weight = 1.5; // unseen lessons: mildly preferred
          if (sc) {
            const [r, t] = String(sc).split("/").map(Number);
            weight = t ? 1 + (1 - r / t) * 3 : 1; // weak lessons: heavily preferred
          }
          l.steps.forEach((st) => { if (gradedT.includes(st.type)) pool.push({ st, weight, from: ui + ":" + li }); });
        })
      );
    });
    // generated questions (master.js) at the learner's tier never repeat:
    // every served question's hash is remembered and skipped next time
    const genN = sid ? (pool.length < 3 ? 8 : 3) : 0;
    if (pool.length < 3 && !genN) { startQuick(label); return; }
    const seen = new Set();
    const steps = [];
    // open review misses for this subject lead the set
    deck.filter((cd) => topicKey(cd.topic) === key)
      .sort((a, b) => (b.lapses || 0) - (a.lapses || 0))
      .slice(0, 2)
      .forEach((cd) => { const k = cardKeyOf(cd.step); if (!seen.has(k)) { seen.add(k); steps.push(deep(cd.step)); } });
    // weighted sample without replacement from the pool
    const bag = [...pool];
    let lastFrom = null;
    while (steps.length < 8 - genN && bag.length) {
      const total = bag.reduce((a, x) => a + x.weight * (x.from === lastFrom ? 0.35 : 1), 0);
      let r = Math.random() * total;
      let pick = 0;
      for (let i = 0; i < bag.length; i++) {
        r -= bag[i].weight * (bag[i].from === lastFrom ? 0.35 : 1);
        if (r <= 0) { pick = i; break; }
      }
      const chosen = bag.splice(pick, 1)[0];
      const k = cardKeyOf(chosen.st);
      if (seen.has(k)) continue;
      seen.add(k);
      lastFrom = chosen.from;
      steps.push(deep(chosen.st));
    }
    if (genN) {
      const g = MASTER.practice(sid, tierFor(sid), genN, null, new Set(practiceSeen));
      g.steps.forEach((st) => steps.splice(Math.floor(Math.random() * (steps.length + 1)), 0, st));
      persistPracticeSeen([...practiceSeen, ...g.hashes]);
    }
    if (steps.length < 3) { startQuick(label); return; }
    launchLesson({ title: "Practice: " + label, steps }, { via: "quick", practice: true }, label);
  };

  /* Optional project challenge: an open brief for one subject, scaled to
     the learner's tier, graded by a self check rubric plus automatic
     checks on the written report. */
  const startProject = (sid) => {
    if (!MASTER || !MASTER.subjectById(sid)) return;
    const p = MASTER.project(sid, tierFor(sid), Math.floor(Math.random() * 1e9));
    launchLesson({ title: p.title, steps: p.steps }, { via: "quick", practice: true, project: sid }, "");
  };

  const step = lesson ? lesson.steps[idx] : null;
  const gradedTypes = ["mcq", "numeric", "order", "output", "code", "build", "write", "draft"];
  const isGraded = step && gradedTypes.includes(step.type);
  const sharedControls = step && ["mcq", "numeric", "order", "output"].includes(step.type);

  /* Draft steps link to Sovereign Draft with the starter in the #sd= hash.
     The link is a real anchor (built once per step) so pop-up blockers and
     phones treat it like any other link. */
  const [draftUrl, setDraftUrl] = useState("");
  useEffect(() => {
    let live = true;
    setDraftUrl("");
    if (screen === "lesson" && step && step.type === "draft" && DRAFT) {
      if (step.kind === "asset") {
        setDraftUrl(DRAFT.SD_URL + (step.app === "editor" ? "" : "asset.html"));
      } else if (step.starter) {
        DRAFT.starterUrl(step.starter).then((u) => { if (live) setDraftUrl(u); }).catch((e) => { if (live) setDraftMsg("Could not build the starter link in this browser (" + (e && e.message ? e.message : e) + "). Use the self check below."); });
      }
    }
    return () => { live = false; };
  }, [screen, idx, lesson]);

  const setMark = (i, v) => setMarks((m) => { const nx = [...m]; nx[i] = v; return nx; });
  const recordHints = (i) => setHintMarks((h) => { const nx = [...h]; nx[i] = hintN + retries; return nx; });
  const recordGain = (i, g) => setStepGains((a) => { const nx = [...a]; nx[i] = g; return nx; });

  const stepGain = () => Math.max(3, 15 - 5 * hintN - 5 * retries);

  const feedback = (kind) => {
    if (prefs.sound) SFX[kind] && SFX[kind]();
    if (prefs.haptics) { try { navigator.vibrate && navigator.vibrate(HAPTIC[kind] || [20]); } catch (e) {} }
  };

  /* Grade a build step by measuring the learner's RENDERED page. */
  const checkBuild = () => {
    const fr = buildFrameRef.current;
    if (!fr || !fr.contentDocument || !fr.contentWindow) return;
    const res = runBuildChecks(fr.contentDocument, fr.contentWindow, step.checks, project.css || "", { html: project.html || "", src: sourceDoc(project), self: selfChecks, links: project.links || {} });
    setBuildResults(res);
    const ok = res.length > 0 && res.every((r) => r.pass);
    if (ok) {
      feedback("right");
      setChecked(true);
      setCorrect(true);
      setMark(idx, "right");
      recordHints(idx);
      setSTotal((x) => x + 1);
      const g = stepGain();
      setLastGain(g);
      recordGain(idx, g);
      setSXp((x) => x + g);
      setSRight((x) => x + 1);
    } else {
      feedback("wrong");
      setRetries((r) => r + 1);
    }
  };

  const checkWrite = () => {
    const res = runWriteChecks(writeText, step.checks, step.starter || "", selfChecks);
    setWriteResults(res);
    const ok = res.length > 0 && res.every((r) => r.pass);
    if (ok) {
      feedback("right");
      setChecked(true);
      setCorrect(true);
      setMark(idx, "right");
      recordHints(idx);
      setSTotal((x) => x + 1);
      const g = stepGain();
      setLastGain(g);
      recordGain(idx, g);
      setSXp((x) => x + g);
      setSRight((x) => x + 1);
    } else {
      feedback("wrong");
      setRetries((r) => r + 1);
    }
  };
  const giveUpWrite = () => {
    feedback("wrong");
    setHintN(1);
    setCorrect(false);
    setChecked(true);
    setMark(idx, "wrong");
    setSTotal((x) => x + 1);
  };

  /* ---- draft steps: a drawing made in Sovereign Draft, checked here ---- */
  const draftKey = () => (lessonSource && lessonSource.courseId !== undefined
    ? lessonSource.courseId + ":" + lessonSource.u + ":" + lessonSource.l
    : "free:" + (lesson ? lesson.title : "")) + ":" + idx;
  const passDraft = async (sub, res, g, self) => {
    feedback("right");
    setChecked(true);
    setCorrect(true);
    setMark(idx, "right");
    recordHints(idx);
    setSTotal((x) => x + 1);
    setLastGain(g);
    recordGain(idx, g);
    setSXp((x) => x + g);
    setSRight((x) => x + 1);
    // a self check after a failed file shows as a self check, not as that file
    if (self) { setDraftSub(null); setDraftResults(null); }
    const key = draftKey();
    const prev = drafts[key];
    // a self check never replaces a real drawing or model result saved earlier
    if (self && prev && (prev.drawing || prev.via === "file" || prev.via === "link")) return;
    const entry = {
      savedAt: new Date().toISOString(),
      courseId: lessonSource && lessonSource.courseId !== undefined ? lessonSource.courseId : null,
      title: lesson ? lesson.title : "",
      prompt: step.prompt || "",
      stamp: step.stamp || "",
      kind: step.kind || null,
      via: self ? "self" : sub.via,
      checks: res.map((r) => ({ label: r.label, pass: !!r.pass })),
      stats: sub ? (sub.glb ? DRAFT.glbStats(sub.glb) : DRAFT.stats(sub.drawing)) : null,
      drawing: sub && sub.drawing ? DRAFT.compact(sub.drawing) : null,
    };
    const saved = await persistDrafts({ ...drafts, [key]: entry });
    if (!saved) setDraftMsg("Passed, but this browser has no storage room left, so the drawing is not in My prints. Keep your .sdraft file.");
  };
  const submitDraft = async (text) => {
    if (!DRAFT || checked) return;
    setDraftMsg("");
    let sub;
    try { sub = await DRAFT.readSubmission(text); }
    catch (e) { setDraftSub(null); setDraftResults(null); setDraftMsg(e && e.message ? e.message : String(e)); return; }
    const res = DRAFT.runChecks(sub.drawing, step, draftConfirm);
    setDraftSub(sub);
    setDraftResults(res);
    if (res.length > 0 && res.every((r) => r.pass)) passDraft(sub, res, stepGain(), false);
    else { feedback("wrong"); setRetries((r) => r + 1); }
  };
  /* Asset steps bring back a .glb. The bytes are read, checked and dropped:
     only the results and a stats line are kept. */
  const submitGlb = (buf) => {
    if (!DRAFT || checked) return;
    setDraftMsg("");
    let sub;
    try { sub = DRAFT.readGlbSubmission(buf); }
    catch (e) { setDraftSub(null); setDraftResults(null); setDraftMsg(e && e.message ? e.message : String(e)); return; }
    const res = DRAFT.runGlbChecks(sub.glb, step, draftConfirm);
    setDraftSub({ glb: sub.glb, via: sub.via });
    setDraftResults(res);
    if (res.length > 0 && res.every((r) => r.pass)) passDraft(sub, res, stepGain(), false);
    else { feedback("wrong"); setRetries((r) => r + 1); }
  };
  /* Ticking a self check re-grades the drawing already brought back, so
     the learner does not have to drop the same file twice. */
  const toggleDraftConfirm = (label, on) => {
    const next = { ...draftConfirm, [label]: on };
    setDraftConfirm(next);
    if (draftSub && !checked && DRAFT) {
      const res = draftSub.glb ? DRAFT.runGlbChecks(draftSub.glb, step, next) : DRAFT.runChecks(draftSub.drawing, step, next);
      setDraftResults(res);
      if (res.length > 0 && res.every((r) => r.pass)) passDraft(draftSub, res, stepGain(), false);
    }
  };
  const draftFile = async (file) => {
    if (!file) return;
    if (step.kind === "asset" || /\.glb$/i.test(file.name || "")) {
      if (file.size > 64000000) { setDraftMsg("That file is over 64 MB. Finish the model in Sovereign Asset first; a finished piece is far smaller."); return; }
      try { submitGlb(await file.arrayBuffer()); }
      catch (e) { setDraftMsg("Could not read that file."); }
      return;
    }
    if (file.size > 2000000) { setDraftMsg("That file is over 2 MB, too big to keep in Prexis. Remove placed images in Sovereign Draft and save a copy again."); return; }
    try { submitDraft(await file.text()); }
    catch (e) { setDraftMsg("Could not read that file."); }
  };
  const draftDownload = (entry) => {
    if (!entry || !entry.drawing) return;
    const name = String(entry.title || "drawing").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "drawing";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(entry.drawing, null, 2)], { type: "application/json" }));
    a.download = name + ".sdraft";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  };
  const draftReopen = async (entry) => {
    if (!DRAFT || !entry || !entry.drawing) return;
    const win = window.open("about:blank", "_blank");
    try {
      const url = await DRAFT.starterUrl(entry.drawing);
      if (win) { win.opener = null; win.location.href = url; }
      else window.location.href = url;
    } catch (e) { if (win) win.close(); }
  };

  const check = () => {
    let ok = false;
    if (step.type === "mcq") ok = sel === step.answer;
    if (step.type === "numeric") {
      const v = parseFloat(String(num).replace(/[,\s$]/g, ""));
      const tol = typeof step.tolerance === "number" ? step.tolerance : 0.01;
      ok = !isNaN(v) && Math.abs(v - step.answer) <= tol;
    }
    if (step.type === "order") ok = orderOk(step, orderSeq);
    if (step.type === "output") ok = num.trim() === String(step.expect).trim();
    setCorrect(ok);
    setChecked(true);
    recordHints(idx);
    if (ok) {
      feedback("right");
      setMark(idx, "right");
      setSTotal((x) => x + 1);
      const g = stepGain();
      setLastGain(g);
      recordGain(idx, g);
      setSXp((x) => x + g);
      setSRight((x) => x + 1);
    } else {
      feedback("wrong");
      if (retries === 0) addToDeck(step);
    }
  };

  /* Wrong answer: another attempt at reduced XP, without revealing the answer. */
  const retryStep = () => {
    setRetries((r) => r + 1);
    setChecked(false);
    setCorrect(false);
    setSel(null);
    setNum("");
    setTutorNote("");
    if (step.type === "order" && Array.isArray(step.items)) {
      let pool = shuffle(step.items);
      if (pool.length > 1 && pool.join("|") === step.items.join("|")) pool.push(pool.shift());
      setOrderPool(pool);
      setOrderSeq([]);
    }
  };
  const revealStep = () => {
    feedback("wrong");
    setRevealed(true);
    setMark(idx, "wrong");
    setSTotal((x) => x + 1);
  };

  const runCode = async () => {
    const res = await runTests(codeText, step.tests);
    setTestResults(res);
    setAttempts((a) => a + 1);
    if (res.length > 0 && res.every((r) => r.pass)) {
      feedback("right");
      const g = stepGain();
      setLastGain(g);
      recordGain(idx, g);
      setCorrect(true);
      setChecked(true);
      setMark(idx, "right");
      recordHints(idx);
      setSTotal((x) => x + 1);
      setSRight((x) => x + 1);
      setSXp((x) => x + g);
    }
  };

  const giveUp = () => {
    feedback("wrong");
    setShowSol(true);
    setCorrect(false);
    setChecked(true);
    setMark(idx, "wrong");
    setSTotal((x) => x + 1);
    addToDeck(step);
  };

  /* ---- hint ladder ---- */
  const hintLabel = () => {
    if (!step) return "HINT";
    if (step.type === "mcq") return "HINT · REMOVE A WRONG OPTION";
    if (step.type === "code") return "HINT · REVEAL NEXT SOLUTION LINE";
    if (step.type === "order") return "HINT · PLACE THE NEXT ITEM";
    if (step.type === "output") return "HINT · FIRST CHARACTER + LENGTH";
    if (step.type === "numeric") return "HINT · NARROW THE RANGE";
    return "HINT";
  };
  const hintAvailable = () => {
    if (!step || checked) return false;
    if (typeof step.hintLimit === "number" && hintN >= step.hintLimit) return false;
    if (step.type === "mcq") return elim.length < Math.max(0, (step.options || []).length - 2);
    if (step.type === "code") return step.solution && revealN < step.solution.split("\n").length - 1;
    if (step.type === "order") return orderSeq.length < step.items.length;
    if (step.type === "output" || step.type === "numeric") return hintN === 0;
    return false;
  };
  const giveHint = () => {
    if (!hintAvailable()) return;
    setHintN((h) => h + 1);
    if (step.type === "mcq") {
      const candidates = step.options
        .map((_, i) => i)
        .filter((i) => i !== step.answer && !elim.includes(i) && i !== sel);
      if (candidates.length) {
        const kill = candidates[Math.floor(Math.random() * candidates.length)];
        setElim((e) => [...e, kill]);
        if (sel === kill) setSel(null);
      }
    } else if (step.type === "code") {
      setRevealN((r) => r + 1);
    } else if (step.type === "order") {
      const next = step.items[orderSeq.length];
      setOrderSeq((s) => [...s, next]);
      setOrderPool((p) => {
        const i = p.indexOf(next);
        return i >= 0 ? p.filter((_, j) => j !== i) : p;
      });
    } else if (step.type === "output") {
      const e = String(step.expect).trim();
      setHintText(`The output starts with “${e[0] || ""}” and is ${e.length} character${e.length === 1 ? "" : "s"} long.`);
    } else if (step.type === "numeric") {
      const a = Number(step.answer);
      if (a === 0) setHintText("The answer is between -1 and 1.");
      else {
        const lo = a > 0 ? a * 0.5 : a * 1.5;
        const hi = a > 0 ? a * 1.5 : a * 0.5;
        setHintText(`The answer is between ${fmt(lo)} and ${fmt(hi)}.`);
      }
    }
  };

  const askTutor = async () => {
    if (tutorBusy) return;
    setTutorBusy(true);
    setTutorNote("");
    try {
      const given =
        step.type === "mcq" ? `They chose option ${sel}: "${step.options[sel]}". The correct option is ${step.answer}: "${step.options[step.answer]}".`
        : step.type === "numeric" ? `They answered ${num}. The correct answer is ${step.answer}.`
        : step.type === "output" ? `They answered "${num}". The correct output is "${step.expect}".`
        : step.type === "order" ? `Their order: ${orderSeq.join(" → ")}. Correct order: ${step.items.join(" → ")}.`
        : `Their code:\n${codeText}\nA working solution:\n${step.solution}`;
      const r = await askAI(
        `A learner just got this exercise wrong. In two short, concrete sentences, name the likely misconception and give them the mental model to fix it. Do not restate the question. No cheerleading.
Exercise: ${JSON.stringify({ type: step.type, prompt: step.prompt || step.heading, code: step.code })}
${given}
Respond with ONLY valid JSON: {"note":"..."}`,
        { maxTokens: 300 }
      );
      setTutorNote(String(r.note || "").trim() || "No note returned.");
    } catch (e) {
      setTutorNote(e.message === "NO_KEY" ? "Add an API key in Studio to unlock the tutor." : "Tutor unavailable: " + e.message);
    }
    setTutorBusy(false);
  };

  const advance = () => {
    if (!isGraded) setMark(idx, "read");
    if (idx + 1 >= lesson.steps.length) {
      const td = dayStr(0);
      let streak = learner.streak || 0;
      if (learner.lastDay === td) {}
      else if (learner.lastDay === dayStr(-1)) streak += 1;
      else streak = 1;
      const progress = { ...(learner.courseProgress || {}) };
      if (lessonSource && lessonSource.courseId !== undefined) {
        const lk = lessonSource.courseId + ":" + lessonSource.u + ":" + lessonSource.l;
        progress[lk] = sRight + "/" + sTotal;
        if (MASTER) {
          const hints = hintMarks.reduce((a, h) => a + (h || 0), 0);
          persistSched({ ...schedRef.current, [lk]: MASTER.sm2(schedRef.current[lk], MASTER.quality(sRight, sTotal, hints), td) });
        }
      }
      // spaced repetition + skill model updates
      if (lessonSource && lessonSource.review) {
        const nextDeck = deep(deckRef.current);
        const nextSkills = deep(skillsRef.current);
        const lessonTally = {};
        lessonSource.review.forEach((id, i) => {
          if (!id) return; // re-teach step, not a card
          if (String(id).indexOf("L:") === 0) {
            const t = lessonTally[id.slice(2)] || (lessonTally[id.slice(2)] = { r: 0, n: 0, h: 0 });
            t.n += 1; if (marks[i] === "right") t.r += 1; t.h += hintMarks[i] || 0;
            return;
          }
          const c = nextDeck.find((x) => x.id === id);
          if (!c) return;
          const ok = marks[i] === "right";
          const usedHints = (hintMarks[i] || 0) > 0;
          const ease = typeof c.ease === "number" ? c.ease : 2.5;
          bumpSkill(nextSkills, c.topic, ok ? 1 : 0, 0.25);
          c.seen = (c.seen || 0) + 1;
          if (!ok) {
            // again: back to the start, card gets harder to grow
            c.interval = 1;
            c.lapses += 1;
            c.ease = Math.max(1.3, ease - 0.2);
            c.due = dayStr(1);
          } else if (usedHints) {
            // hard: right but assisted, small growth only
            c.interval = Math.max(2, Math.ceil(c.interval * 1.2));
            c.ease = Math.max(1.3, ease - 0.05);
            c.due = dayStr(c.interval);
          } else {
            // good: full ease growth, ease creeps up
            c.ease = Math.min(2.8, ease + 0.05);
            c.interval = Math.ceil(c.interval * ease);
            c.due = dayStr(c.interval);
          }
        });
        persistDeck(nextDeck.filter((c) => c.interval <= 30));
        persistSkills(nextSkills);
        if (MASTER && Object.keys(lessonTally).length) {
          const ns = { ...schedRef.current };
          Object.entries(lessonTally).forEach(([k, t]) => { ns[k] = MASTER.sm2(ns[k], MASTER.quality(t.r, t.n, t.h), td); });
          persistSched(ns);
        }
      } else if (sTotal > 0 && lessonTopic) {
        const nextSkills = deep(skillsRef.current);
        bumpSkill(nextSkills, lessonTopic, sRight / sTotal, 0.35);
        persistSkills(nextSkills);
      }
      const prevDay = learner.dayXp && learner.dayXp.d === td ? learner.dayXp.xp : 0;
      feedback("done");
      persistLearner({
        xp: (learner.xp || 0) + sXp,
        streak,
        lastDay: td,
        history: [{ t: lesson.title, d: td, s: sRight + "/" + sTotal }, ...(learner.history || [])].slice(0, 10),
        courseProgress: progress,
        dayXp: { d: td, xp: prevDay + sXp },
        lastLesson: lessonSource && lessonSource.courseId !== undefined
          ? { courseId: lessonSource.courseId, u: lessonSource.u, l: lessonSource.l, when: td }
          : learner.lastLesson || null,
      });
      setScreen("done");
      return;
    }
    setIdx((i) => i + 1);
    setSel(null);
    setNum("");
    setChecked(false);
    setCorrect(false);
  };

  const exploreVal = () => {
    try {
      const r = math.evaluate(step.expr, { [step.variable]: Number(sliderVal) });
      return typeof r === "number" && isFinite(r) ? r : null;
    } catch (e) { return null; }
  };

  const lessonProgressOf = (course) => {
    let ready = 0, done = 0, total = 0;
    course.units.forEach((u, ui) =>
      u.lessons.forEach((l, li) => {
        total += 1;
        if (l.status === "ready") ready += 1;
        if ((learner.courseProgress || {})[course.id + ":" + ui + ":" + li]) done += 1;
      })
    );
    return { ready, done, total };
  };

  /* Level gating: a course with unlock {after, mastery, skill} opens once
     every lesson of the course before it is complete, or once mastery in
     that skill reaches the threshold (the same 55 / 85 lines the mastery
     graph draws). Returns null when open, else what is missing. */
  const lockOf = (course) => {
    if (!course) return null;
    const meta = CONTENT.courses.find((c) => c.id === course.id);
    const u = (meta && meta.unlock) || course.unlock;
    if (!u || !u.after) return null;
    const prev = library.courses.find((c) => c.id === u.after) || contentCourses().find((c) => c.id === u.after);
    if (!prev) return null;
    const p = lessonProgressOf(prev);
    if (p.total > 0 && p.done >= p.total) return null;
    const skillName = u.skill || prev.subject;
    const sk = skills[topicKey(skillName)];
    const pct = sk && sk.n >= 2 ? Math.round(sk.ema * 100) : 0;
    if (u.mastery && pct >= u.mastery) return null;
    return {
      after: prev.title,
      msg: "Locked. Finish all " + p.total + " lessons of " + prev.title + " (" + p.done + "/" + p.total + " done)" +
        (u.mastery ? ", or reach " + u.mastery + "% mastery in " + skillName + " (now " + pct + "%)." : "."),
    };
  };
  const lockedId = (id) => !!lockOf(library.courses.find((c) => c.id === id) || CONTENT.courses.find((c) => c.id === id));

  /* Quick lessons: the level you pick decides which rung of the matched
     subject's ladder teaches it, instead of always landing in Beginner.
     A ladder is the chain of unlock.after links down to its Beginner course. */
  const ladderRoot = (c, seen) => {
    const after = c && c.unlock && c.unlock.after;
    if (!after || (seen && seen.has(c.id))) return c ? c.id : null;
    const prev = CONTENT.courses.find((x) => x.id === after);
    return prev ? ladderRoot(prev, new Set([...(seen || []), c.id])) : c.id;
  };
  const routeLevel = (match, chosen, lvl) => {
    if (!match || match.score < 0.34) return null;
    const from = CONTENT.courses.find((c) => c.id === match.courseId);
    if (!from) return null;
    if ((from.level || "Beginner") === lvl) {
      // Already the right rung. Beginner keeps the old path; a higher rung
      // still has to respect its lock.
      if (!from.unlock) return null;
      const lk = lockOf(library.courses.find((c) => c.id === from.id) || from);
      return { courseId: from.id, u: match.u, l: match.l, locked: lk ? from.title + " is " + lk.msg.charAt(0).toLowerCase() + lk.msg.slice(1) : null };
    }
    const root = ladderRoot(from);
    const ids = CONTENT.courses.filter((c) => ladderRoot(c) === root && (c.level || "Beginner") === lvl).map((c) => c.id);
    if (!ids.length) return null;
    const tw = tokensOf(chosen);
    let best = null, bestHit = -1;
    LESSON_INDEX.filter((e) => ids.includes(e.courseId)).forEach((e) => {
      const hit = tw.filter((w) => e.words.has(w)).length;
      if (hit > bestHit) { bestHit = hit; best = e; }
    });
    if (!best) return null;
    const target = CONTENT.courses.find((c) => c.id === best.courseId);
    const lock = lockOf(library.courses.find((c) => c.id === target.id) || target);
    return { courseId: target.id, u: best.u, l: best.l, locked: lock ? target.title + " is " + lock.msg.charAt(0).toLowerCase() + lock.msg.slice(1) : null };
  };

  /* Resume: next ready lesson in any library course (custom ones included). */
  const nextReadyInCourse = (course, preferred) => {
    const prog = learner.courseProgress || {};
    const all = [];
    course.units.forEach((u, ui) =>
      u.lessons.forEach((ls, li) => { if (ls.status === "ready") all.push({ u: ui, l: li, key: course.id + ":" + ui + ":" + li }); })
    );
    if (!all.length) return null;
    const pref = all.find((x) => x.u === preferred.u && x.l === preferred.l);
    if (pref && !prog[pref.key]) return pref;
    const fresh = all.find((x) => !prog[x.key]);
    if (fresh) return fresh;
    const ratio = (v) => { const m = /^(\d+)\/(\d+)$/.exec(v || ""); return m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 1; };
    return all.reduce((w, x) => (ratio(prog[x.key]) < ratio(prog[w.key]) ? x : w), all[0]);
  };
  const resume = (() => {
    const ll = learner.lastLesson;
    if (!ll) return null;
    const course = library.courses.find((c) => c.id === ll.courseId);
    if (!course) return null;
    const pick = nextReadyInCourse(course, ll);
    if (!pick) return null;
    const ls = course.units[pick.u].lessons[pick.l];
    const prog = lessonProgressOf(course);
    return { course, pick, ls, allDone: prog.done >= prog.total };
  })();
  const resumeStart = () => {
    if (!resume) return;
    setActiveCourseId(resume.course.id);
    launchLesson(
      { title: resume.ls.title, steps: deep(resume.ls.steps) },
      { courseId: resume.course.id, u: resume.pick.u, l: resume.pick.l },
      resume.course.subject
    );
  };

  /* Keep learning: there is always a next thing. Reviews due come first,
     then the next Master lesson (the subject you used last leads), then
     endless generated practice. */
  const masterNext = (sid) => {
    const list = library.courses.filter((c) => c.master && c.masterSubject === sid).sort((a, b) => a.masterN - b.masterN);
    for (const c of list) {
      const p = lessonProgressOf(c);
      if (p.done >= p.total) continue;
      if (lockOf(c)) return { course: c, locked: true, p };
      const pick = nextReadyInCourse(c, { u: 0, l: 0 });
      if (!pick) return null;
      return { course: c, pick, ls: c.units[pick.u].lessons[pick.l], p };
    }
    return null;
  };
  // practice label for a subject: the subject name of the highest course reached
  const practiceLabelFor = (sid) => {
    let best = null, bestT = 0;
    library.courses.forEach((c) => {
      if (!MASTER || MASTER.subjectOfCourse(c.id) !== sid) return;
      const t = c.master ? 4 + c.masterN : MASTER.tierOf(c.level);
      const p = lessonProgressOf(c);
      if ((p.done > 0 || t === 1) && t > bestT) { best = c; bestT = t; }
    });
    return best ? best.subject : MASTER.subjectById(sid).label;
  };
  const keepLearning = (() => {
    if (!MASTER) return null;
    const lastSid = learner.lastLesson ? MASTER.subjectOfCourse(learner.lastLesson.courseId) : null;
    const order = [lastSid, ...MASTER.SUBJECTS.map((S) => S.id)].filter((x, i, a) => x && a.indexOf(x) === i);
    let master = null;
    for (const sid of order) { const m = masterNext(sid); if (m && !m.locked) { master = { sid, ...m }; break; } }
    const sid = master ? master.sid : order[0];
    return { kind: reviewCount > 0 ? "review" : master ? "master" : "practice", master, sid, S: MASTER.subjectById(sid) };
  })();

  const activeCourse = activeCourseId ? library.courses.find((c) => c.id === activeCourseId) : null;
  const showTabs = screen === "home";
  const todayXp = learner.dayXp && learner.dayXp.d === today ? learner.dayXp.xp : 0;
  const topSkills = Object.entries(skills)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 5);

  return (
    <div className="page">
      <div className="margin-rule" />
      <div className="inner">
        {showTabs && (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 24 }}>
              <span className="mono" style={{ fontSize: 13, fontWeight: 600, letterSpacing: ".2em" }}>PREXIS <span style={{ color: "var(--pencil)", letterSpacing: ".12em", fontWeight: 400 }}>· {profiles.profiles.length > 1 ? ((profiles.profiles.find((p) => p.id === profiles.activeId) || {}).name || "").toUpperCase().slice(0, 14) : "ADAPTIVE"}</span></span>
              <div style={{ display: "flex", gap: 8 }}>
                <span className="pill">STREAK {learner.streak || 0}</span>
                <span className="pill" style={todayXp >= prefs.goal ? { background: "var(--hi)", color: "var(--hi-ink)" } : {}}>TODAY {todayXp}/{prefs.goal}</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 18, marginTop: 18, borderBottom: "1.5px solid var(--box)" }}>
              {["learn", "studio", "style"].map((t) => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setScreen("home"); }}
                  className="mono"
                  style={{
                    letterSpacing: ".14em", background: "none", border: "none", padding: "6px 2px 10px",
                    color: tab === t ? "var(--ink)" : "var(--pencil)",
                    borderBottom: tab === t ? "3px solid var(--ink)" : "3px solid transparent",
                    marginBottom: -1.5, fontWeight: tab === t ? 600 : 400, fontSize: 12,
                  }}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        )}

        {screen === "onboard" && (
          <div style={{ paddingTop: 40 }}>
            <p className="kicker">PREXIS · SETUP {obStep + 1}/3</p>
            {obStep === 0 && (
              <div>
                <h1 className="display" style={{ fontWeight: 700, fontSize: 32, lineHeight: 1.1, margin: "14px 0 0" }}>Make it <span className="hi">yours.</span></h1>
                <p style={{ color: "var(--pencil)", fontSize: 14.5, lineHeight: 1.55, marginTop: 12 }}>
                  Pick the look you want to learn in. It applies instantly, and you can change it any time from the Style tab.
                </p>
                <SkinPicker current={prefs.skin || document.documentElement.getAttribute("data-skin")} onPick={(id) => persistPrefs({ ...prefs, skin: id })} />
                <button className="primary" style={{ marginTop: 24 }} onClick={() => setObStep(1)}>Next</button>
              </div>
            )}
            {obStep === 1 && (
              <div>
                <h1 className="display" style={{ fontWeight: 700, fontSize: 32, lineHeight: 1.1, margin: "14px 0 0" }}>How much have you coded?</h1>
                <p style={{ color: "var(--pencil)", fontSize: 14.5, lineHeight: 1.55, marginTop: 12 }}>
                  This sets your starting difficulty. Prexis re-tunes it automatically as you answer. Every lesson watches what you get right.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 18 }}>
                  {[["Never, or barely", "Beginner"], ["Some (I can read code)", "Intermediate"], ["A lot (challenge me)", "Advanced"]].map(([label, lv]) => (
                    <button key={lv} className="opt" style={level === lv ? { borderColor: "var(--ink)", background: "var(--sel)" } : {}}
                      onClick={() => { setLevel(lv); setSLevel(lv); }}>
                      {label} <span className="mono" style={{ fontSize: 10, color: "var(--pencil)", marginLeft: 6 }}>{lv.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
                <button className="primary" style={{ marginTop: 24 }} onClick={() => setObStep(2)}>Next</button>
              </div>
            )}
            {obStep === 2 && (
              <div>
                <h1 className="display" style={{ fontWeight: 700, fontSize: 32, lineHeight: 1.1, margin: "14px 0 0" }}>Daily goal</h1>
                <p style={{ color: "var(--pencil)", fontSize: 14.5, lineHeight: 1.55, marginTop: 12 }}>
                  A lesson is worth up to 60 XP. Small and daily beats heroic and rare.
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                  {[[30, "CASUAL"], [60, "STEADY"], [90, "SERIOUS"]].map(([g, name]) => (
                    <button key={g} className={"ghost" + (prefs.goal === g ? " on" : "")} style={{ flex: 1, padding: "12px 8px", fontSize: 12 }}
                      onClick={() => setPrefs({ ...prefs, goal: g })}>
                      {name}<br />{g} XP
                    </button>
                  ))}
                </div>
                <button className="primary" style={{ marginTop: 24 }} onClick={() => { persistPrefs({ ...prefs, onboarded: true }); setScreen("home"); }}>Start learning</button>
              </div>
            )}
            <button className="mono" style={{ background: "none", border: "none", color: "var(--pencil)", fontSize: 11, marginTop: 16, padding: 0, letterSpacing: ".1em" }}
              onClick={() => { persistPrefs({ ...prefs, onboarded: true }); setScreen("home"); }}>
              SKIP SETUP
            </button>
          </div>
        )}

        {tab === "learn" && screen === "home" && (
          <div>
            <h1 className="display" style={{ fontWeight: 700, fontSize: 34, lineHeight: 1.08, margin: "26px 0 0" }}>
              Learn anything.<br /><span className="hi">By doing it.</span>
            </h1>
            <p style={{ color: "var(--pencil)", fontSize: 14.5, lineHeight: 1.55, marginTop: 12 }}>
              A sequenced library: beginner through advanced tracks in code, web, numbers, thinking, writing, and money. Every coding drill runs in the browser. What you miss comes back until you own it. No account.
            </p>

            {learner.lastDay === dayStr(-2) && (learner.streak || 0) >= 2 && (
              <div className="card" style={{ marginTop: 22, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <p className="kicker" style={{ margin: 0 }}>STREAK REPAIR</p>
                    <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.5 }}>
                      You missed yesterday. Spend 50 XP to keep your {learner.streak}-day streak alive, finish a lesson today and it keeps counting.
                    </p>
                    {(learner.xp || 0) < 50 && (
                      <p className="mono" style={{ margin: "6px 0 0", fontSize: 10, color: "var(--pencil)", letterSpacing: ".06em" }}>NEEDS 50 XP · YOU HAVE {learner.xp || 0}</p>
                    )}
                  </div>
                  <button className="primary" style={{ width: "auto", padding: "10px 14px", fontSize: 14 }} disabled={(learner.xp || 0) < 50}
                    onClick={() => persistLearner({ ...learner, xp: (learner.xp || 0) - 50, lastDay: dayStr(-1) })}>
                    Repair −50 XP
                  </button>
                </div>
              </div>
            )}

            {keepLearning && (
              <div className="card" data-keep-learning={keepLearning.kind} style={{ marginTop: 22, padding: 14 }}>
                <p className="kicker" style={{ margin: 0 }}>KEEP LEARNING</p>
                {keepLearning.kind === "review" && (
                  <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.5 }}>
                    {reviewCount} review{reviewCount === 1 ? "" : "s"} due today. Clear them first, then carry on.
                  </p>
                )}
                {keepLearning.master && (
                  <div style={{ marginTop: 6 }}>
                    <p style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>
                      <span className="mono" data-master-badge="1" style={{ fontSize: 10, border: "1.5px solid var(--ink)", borderRadius: 4, padding: "1px 5px", marginRight: 6, letterSpacing: ".06em" }}>MASTER {keepLearning.master.course.masterN}</span>
                      {keepLearning.master.course.title} · {keepLearning.master.ls.title}
                    </p>
                    <p className="mono" style={{ margin: "4px 0 0", fontSize: 10, color: "var(--pencil)", letterSpacing: ".06em" }}>
                      {keepLearning.master.p.done}/{keepLearning.master.p.total} LESSONS DONE · NEXT: MASTER {keepLearning.master.course.masterN + 1}
                    </p>
                    <div className="bar" style={{ marginTop: 6 }}><i style={{ width: (keepLearning.master.p.done / keepLearning.master.p.total) * 100 + "%" }} /></div>
                  </div>
                )}
                {keepLearning.kind === "practice" && (
                  <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.5 }}>
                    Endless practice in {keepLearning.S.label}: fresh questions at your level, generated on this device, never repeated.
                  </p>
                )}
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {keepLearning.kind === "review" && <button className="primary" data-kl="review" style={{ width: "auto", padding: "10px 14px", fontSize: 14 }} onClick={startReview}>Start review</button>}
                  {keepLearning.kind === "master" && (
                    <button className="primary" data-kl="master" style={{ width: "auto", padding: "10px 14px", fontSize: 14 }}
                      onClick={() => { setActiveCourseId(keepLearning.master.course.id); startLibraryLesson(keepLearning.master.course.id, keepLearning.master.pick.u, keepLearning.master.pick.l); }}>
                      Next Master lesson
                    </button>
                  )}
                  <button className={keepLearning.kind === "practice" ? "primary" : "ghost"} data-kl="practice" style={{ width: "auto", padding: "10px 14px", fontSize: keepLearning.kind === "practice" ? 14 : 11 }}
                    onClick={() => startPractice(practiceLabelFor(keepLearning.sid), keepLearning.sid)}>
                    {keepLearning.kind === "practice" ? "Practice now" : "PRACTICE"}
                  </button>
                  <button className="ghost" data-kl="project" style={{ width: "auto", padding: "10px 14px", fontSize: 11 }} onClick={() => startProject(keepLearning.sid)}>PROJECT</button>
                </div>
              </div>
            )}

            {reviewCount > 0 && (
              <div className="card" data-review-queue="1" style={{ marginTop: 12, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <p className="kicker" style={{ margin: 0 }}>SMART REVIEW · TODAY</p>
                    <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.5 }}>
                      {dueCards.length > 0 ? dueCards.length + " thing" + (dueCards.length === 1 ? "" : "s") + " you missed " + (dueCards.length === 1 ? "is" : "are") + " due again" : ""}
                      {dueCards.length > 0 && dueLessons.length > 0 ? ", and " : ""}
                      {dueLessons.length > 0 ? dueLessons.length + " older lesson" + (dueLessons.length === 1 ? " is" : "s are") + " ready to revisit" : ""}.
                    </p>
                    {dueLessons.length > 0 && (
                      <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.45 }}>
                        {dueLessons.slice(0, 3).map(([k]) => lessonAtKey(k).ls.title).join("; ")}{dueLessons.length > 3 ? "; and " + (dueLessons.length - 3) + " more" : ""}
                      </p>
                    )}
                    <p className="mono" style={{ margin: "6px 0 0", fontSize: 10, color: "var(--pencil)", letterSpacing: ".06em" }}>
                      {Object.entries(dueCards.reduce((m, c) => { const t = c.topic || "general"; m[t] = (m[t] || 0) + 1; return m; }, {}))
                        .slice(0, 3)
                        .map(([t, n]) => t.toUpperCase() + (n > 1 ? " ×" + n : ""))
                        .join(" · ")}
                    </p>
                  </div>
                  <button className="primary" style={{ width: "auto", padding: "10px 14px", fontSize: 14 }} onClick={startReview}>Review</button>
                </div>
              </div>
            )}

            {resume && (
              <div className="card" style={{ marginTop: 12, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <p className="kicker" style={{ margin: 0 }}>CONTINUE · {resume.course.title.toUpperCase()}</p>
                    <p style={{ margin: "6px 0 0", fontSize: 14.5, fontWeight: 700 }}>{resume.ls.title}</p>
                    <p className="mono" style={{ margin: "4px 0 0", fontSize: 10, color: "var(--pencil)", letterSpacing: ".06em" }}>
                      {resume.allDone ? "COURSE COMPLETE · REDO YOUR WEAKEST" : "NEXT LESSON"} · {resume.ls.steps.length} STEPS · ~{Math.max(2, Math.round(resume.ls.steps.length * 0.7))} MIN
                    </p>
                  </div>
                  <button className="primary" style={{ width: "auto", padding: "10px 14px", fontSize: 14 }} onClick={resumeStart}>Continue</button>
                </div>
              </div>
            )}

            <div style={{ marginTop: 22 }}>
              <p className="kicker">QUICK LESSON</p>
              <input
                className="field"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") startQuick(); }}
                placeholder="e.g. JavaScript functions"
              />
              <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                {LEVELS.map((l) => (
                  <button key={l} onClick={() => { setLevel(l); setLevelTouched(true); }} className={"ghost" + (level === l ? " on" : "")}>{l.toUpperCase()}</button>
                ))}
              </div>
              <button onClick={() => startQuick()} className="primary" style={{ marginTop: 18 }}>Start lesson</button>
              {err && <p style={{ marginTop: 10, fontSize: 13, color: "var(--margin)" }}>{err}</p>}
              <p className="kicker" style={{ marginTop: 18 }}>START HERE · BEGINNER LIBRARY</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {CONTENT.quickPicks.map((q) => (
                  <button
                    key={q.label}
                    onClick={() => {
                      const pick = nextInCourse(q.course, { courseId: q.course, u: q.u, l: q.l });
                      const ls = contentLessonAt(pick.courseId, pick.u, pick.l);
                      if (ls) setPendingPick({ q, title: ls.title, steps: ls.steps.length });
                    }}
                    className={"chip" + (pendingPick && pendingPick.q.label === q.label ? "" : "")}
                    style={{ fontSize: 13, padding: "6px 10px", borderColor: pendingPick && pendingPick.q.label === q.label ? "var(--ink)" : undefined }}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              {pendingPick && (
                <div className="card" style={{ marginTop: 10, padding: "10px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, boxShadow: "none" }}>
                  <div>
                    <p style={{ margin: 0, fontWeight: 700, fontSize: 14.5 }}>{pendingPick.title}</p>
                    <p className="mono" style={{ margin: "3px 0 0", fontSize: 10, color: "var(--pencil)", letterSpacing: ".08em" }}>
                      {pendingPick.steps} STEPS · ~{Math.max(2, Math.round(pendingPick.steps * 0.7))} MIN
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="primary" style={{ width: "auto", padding: "8px 14px", fontSize: 14 }}
                      onClick={() => { const q = pendingPick.q; setPendingPick(null); launchFromLibrary(q.course, q.u, q.l, q.topic || q.label); }}>
                      Start
                    </button>
                    <button className="ghost" onClick={() => setPendingPick(null)}>✕</button>
                  </div>
                </div>
              )}
              {(CONTENT.quickPicks || []).some((q) => ["js-page","js-guts","algo-js","math-2","data-tables","http-web","debug-js","logic-2"].includes(q.course)) && (<>
              <p className="kicker" style={{ marginTop: 18 }}>ADVANCED LIBRARY · STILL NO KEY</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {(CONTENT.quickPicks || []).filter((q) => ["js-page","js-guts","algo-js","math-2","data-tables","http-web","debug-js","logic-2"].includes(q.course)).map((q) => (
                  <button
                    key={q.label}
                    onClick={() => {
                      const pick = nextInCourse(q.course, { courseId: q.course, u: q.u, l: q.l });
                      const ls = contentLessonAt(pick.courseId, pick.u, pick.l);
                      if (ls) setPendingPick({ q, title: ls.title, steps: ls.steps.length });
                    }}
                    className="chip"
                    style={{ fontSize: 13, padding: "6px 10px", borderStyle: "dashed" }}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              </>)}
              <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 10 }}>
                Type a topic above. The matcher prefers the library, including intermediate and advanced tracks. Studio AI is optional and secondary.
              </p>
            </div>

            {topSkills.length > 0 && (
              <div style={{ marginTop: 34 }}>
                <p className="kicker">MASTERY</p>
                <div style={{ marginTop: 8 }}>
                  {topSkills.map(([k, sk]) => (
                    <div key={k} role="button" tabIndex={0} style={{ padding: "8px 0", borderBottom: "1px dashed var(--box)", cursor: "pointer" }}
                      onClick={() => { setMasteryKey(k); setScreen("mastery"); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { setMasteryKey(k); setScreen("mastery"); } }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{sk.label}</span>
                        <span className="mono" style={{ fontSize: 11, color: "var(--pencil)" }}>
                          {Math.round(sk.ema * 100)}%{recLevel(sk) ? " · " + recLevel(sk).toUpperCase() : ""} ›
                        </span>
                      </div>
                      <div className="bar" style={{ marginTop: 6 }}>
                        <i style={{ width: Math.round(sk.ema * 100) + "%", background: sk.ema >= 0.55 ? "var(--pen)" : "var(--margin)" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ marginTop: 34 }}>
              <p className="kicker">MY COURSES</p>
              {library.courses.length > 3 && (
                <input
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Search courses and lessons…"
                  style={{ width: "100%", marginTop: 8, background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 6, padding: "9px 12px", fontSize: 14 }}
                />
              )}
              {library.courses.length > 3 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {["all", ...TRACKS.map((t) => t.id), ...LEVELS, "Master"].map((f) => (
                    <button key={f} className={"ghost" + (courseFilter === f ? " on" : "")} style={{ fontSize: 10, padding: "4px 8px" }} onClick={() => setCourseFilter(f)}>
                      {f === "all" ? "ALL" : (TRACKS.find((t) => t.id === f)?.label || f).toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
              {library.courses.length === 0 && (
                <p style={{ marginTop: 10, fontSize: 14, color: "var(--pencil)", lineHeight: 1.55 }}>
                  No courses yet. Open Studio to draft one.
                </p>
              )}
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
                {(courseFilter === "all" ? library.courses : library.courses.filter((c) => c.track === courseFilter || c.level === courseFilter || c.subject === courseFilter))
                  .filter((c) => {
                    const q = librarySearch.trim().toLowerCase();
                    if (!q) return true;
                    if (c.title.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q)) return true;
                    return c.units.some((u) => u.lessons.some((l) => l.title.toLowerCase().includes(q)));
                  })
                  .map((c) => {
                  const p = lessonProgressOf(c);
                  const lock = lockOf(c);
                  return (
                    <button
                      key={c.id}
                      data-course-id={c.id}
                      className="card"
                      onClick={() => { setActiveCourseId(c.id); setCoursePick(null); setScreen("course"); }}
                      style={{ padding: 14 }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 800, fontSize: 16 }}>{lock ? "🔒 " : ""}{c.master ? <span className="mono" data-master-badge="1" style={{ fontSize: 10, border: "1.5px solid var(--ink)", borderRadius: 4, padding: "1px 5px", marginRight: 6, letterSpacing: ".06em", verticalAlign: "middle" }}>MASTER {c.masterN}</span> : null}{c.title}</span>
                        <span className="mono" style={{ fontSize: 11, color: "var(--pencil)" }}>{lock ? "LOCKED" : p.done + "/" + p.total + " COMPLETED"}</span>
                      </div>
                      <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "4px 0 0" }}>
                        {(c.track ? c.track.toUpperCase() + " · " : "") + c.level.toUpperCase()}{c.master ? " " + c.masterN + " · NEXT: MASTER " + (c.masterN + 1) : ""}{c.prereq ? " · AFTER " + c.prereq.toUpperCase() : ""}{p.ready < p.total ? " · " + p.ready + "/" + p.total + " GENERATED" : ""}
                      </p>
                      {c.blurb ? <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.45, margin: "6px 0 0", textAlign: "left" }}>{c.blurb}</p> : null}
                      {lock ? <p className="mono" data-lock="1" style={{ fontSize: 11, color: "var(--margin)", lineHeight: 1.45, margin: "6px 0 0", textAlign: "left" }}>{lock.msg}</p> : null}
                      <div className="bar" style={{ marginTop: 10 }}>
                        <i style={{ width: (p.total ? (p.done / p.total) * 100 : 0) + "%" }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {learner.history && learner.history.length > 0 && (
              <div style={{ marginTop: 34 }}>
                <p className="kicker">GRADEBOOK</p>
                <div style={{ marginTop: 6 }}>
                  {learner.history.map((h, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: "1px dashed var(--box)" }}>
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{h.t}</span>
                      <span className="mono" style={{ fontSize: 12, color: "var(--pencil)" }}>{h.s}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "learn" && screen === "mastery" && masteryKey && skills[masteryKey] && (() => {
          const sk = skills[masteryKey];
          const misses = deck.filter((c) => topicKey(c.topic || "") === masteryKey).sort((a, b) => (b.lapses || 0) - (a.lapses || 0)).slice(0, 4);
          return (
            <div>
              <button className="mono" onClick={() => setScreen("home")} style={{ background: "none", border: "none", padding: 0, marginTop: 24, color: "var(--pencil)", fontSize: 12 }}>← BACK</button>
              <p className="kicker" style={{ marginTop: 18 }}>MASTERY</p>
              <h1 className="display" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, margin: "6px 0 0" }}>{sk.label}</h1>
              <div style={{ display: "flex", gap: 18, marginTop: 14, flexWrap: "wrap" }}>
                <div><p className="mono" style={{ fontSize: 10, color: "var(--pencil)", letterSpacing: ".1em", margin: 0 }}>NOW</p><p style={{ fontSize: 26, fontWeight: 700, margin: "2px 0 0" }}>{Math.round(sk.ema * 100)}%</p></div>
                <div><p className="mono" style={{ fontSize: 10, color: "var(--pencil)", letterSpacing: ".1em", margin: 0 }}>SESSIONS</p><p style={{ fontSize: 26, fontWeight: 700, margin: "2px 0 0" }}>{sk.n}</p></div>
                <div><p className="mono" style={{ fontSize: 10, color: "var(--pencil)", letterSpacing: ".1em", margin: 0 }}>NEXT LESSON RUNS AT</p><p style={{ fontSize: 26, fontWeight: 700, margin: "2px 0 0" }}>{(recLevel(sk) || "beginner").toUpperCase()}</p></div>
              </div>
              <SkillHistory hist={sk.hist} />
              {misses.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <p className="kicker">STILL IN REVIEW</p>
                  <div style={{ marginTop: 6 }}>
                    {misses.map((c) => (
                      <p key={c.id} className="mono" style={{ fontSize: 11.5, color: "var(--pencil)", margin: "6px 0 0", lineHeight: 1.5 }}>
                        {(c.step && (c.step.q || c.step.prompt || c.step.title) || "A question you missed").slice(0, 90)}
                        {c.lapses > 0 ? " · MISSED ×" + c.lapses : ""} · DUE {c.due <= today ? "NOW" : c.due}
                      </p>
                    ))}
                  </div>
                </div>
              )}
              <button className="primary" style={{ marginTop: 26 }} onClick={() => { setScreen("home"); startPractice(sk.label); }}>Practice {sk.label} now</button>
              <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 10 }}>
                Every graded step updates this score. The dashed lines are where lessons step up to intermediate (55) and advanced (85).
              </p>
            </div>
          );
        })()}

        {tab === "learn" && screen === "prints" && (
          <div data-prints-screen="1">
            <button className="mono" onClick={() => setScreen(activeCourseId ? "course" : "home")} style={{ background: "none", border: "none", padding: 0, marginTop: 24, color: "var(--pencil)", fontSize: 12 }}>← BACK</button>
            <p className="kicker" style={{ marginTop: 18 }}>MY PRINTS</p>
            <h1 className="display" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, margin: "6px 0 0" }}>Your drawings</h1>
            <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 8 }}>
              Every drawing that passed a draft step. They are kept on this device in this profile and go into your backup (Style tab). Reopen one in Sovereign Draft to keep working on it, or download the .sdraft file.
            </p>
            {(() => {
              const order = (k) => {
                const m = /^(.*):(\d+):(\d+):(\d+)$/.exec(k);
                return m ? [m[1], Number(m[2]), Number(m[3]), Number(m[4])] : [k, 0, 0, 0];
              };
              const keys = Object.keys(drafts).filter((k) => drafts[k]).sort((a, b) => {
                const x = order(a), y = order(b);
                return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : (x[1] - y[1]) || (x[2] - y[2]) || (x[3] - y[3]);
              });
              if (!keys.length) return (
                <p style={{ fontSize: 14, lineHeight: 1.55, marginTop: 18 }}>
                  No prints yet. Each Drafting lesson ends with a drawing you make in Sovereign Draft; when it passes its checks it lands here.
                </p>
              );
              return keys.map((k) => {
                const d = drafts[k];
                const passed = (d.checks || []).filter((c) => c.pass).length;
                return (
                  <div key={k} className="card" data-print={k} style={{ marginTop: 14, padding: "12px 14px", boxShadow: "none" }}>
                    <p className="kicker" style={{ margin: 0 }}>{String(d.title || "Drawing").toUpperCase()}</p>
                    <p style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.4, margin: "4px 0 0" }}>{d.prompt}</p>
                    {d.drawing && DRAFT ? (
                      <div className="draft-preview" style={{ marginTop: 8, color: "var(--ink)" }} dangerouslySetInnerHTML={{ __html: DRAFT.previewSVG(d.drawing, d.stamp) }} />
                    ) : d.kind === "asset" && d.via !== "self" ? (
                      <p style={{ fontSize: 13, color: "var(--pencil)", margin: "8px 0 0" }}>A finished model passed here. Models are too big to keep, so only the result is saved; the .glb stays with you.</p>
                    ) : (
                      <p style={{ fontSize: 13, color: "var(--pencil)", margin: "8px 0 0" }}>Self checked. No drawing was brought back, so there is nothing to show.</p>
                    )}
                    <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "6px 0 0", lineHeight: 1.5 }}>
                      {(d.savedAt || "").slice(0, 10)} · {d.via === "self" ? "SELF CHECK" : "CHECKED " + passed + "/" + (d.checks || []).length}
                      {d.stats && d.stats.entities != null ? " · " + d.stats.entities + " OBJECTS · " + d.stats.solids + " SOLID" + (d.stats.solids === 1 ? "" : "S") : ""}
                      {d.stats && d.stats.triangles != null ? " · " + d.stats.triangles.toLocaleString("en-US") + " TRIANGLES · " + d.stats.materials + " MATERIAL" + (d.stats.materials === 1 ? "" : "S") : ""}
                    </p>
                    {d.drawing && (
                      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                        <button className="ghost" style={{ flex: 1, padding: "8px 10px", minWidth: 140 }} onClick={() => draftReopen(d)}>OPEN IN SOVEREIGN DRAFT</button>
                        <button className="ghost" style={{ flex: 1, padding: "8px 10px", minWidth: 140 }} onClick={() => draftDownload(d)}>DOWNLOAD .SDRAFT</button>
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        )}

        {tab === "learn" && screen === "workshop" && (
          <div>
            <button className="mono" onClick={() => setScreen(activeCourseId ? "course" : "home")} style={{ background: "none", border: "none", padding: 0, marginTop: 24, color: "var(--pencil)", fontSize: 12 }}>← BACK</button>
            <p className="kicker" style={{ marginTop: 18 }}>WORKSHOP</p>
            <h1 className="display" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, margin: "6px 0 0" }}>My site</h1>
            <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 8 }}>
              The page you are building through the course. Edit it freely here; the build steps inside lessons check this same page. It saves as you type and belongs to this profile.
            </p>
            <button className="primary" style={{ marginTop: 14 }} onClick={() => downloadSite(project)}>Export my site</button>
            <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 8 }}>
              Downloads one index.html with your styles inlined and your title and meta tags in the head. Upload it to GitHub Pages, Netlify or Vercel; the lesson Put your site online walks through each.
            </p>
            {(() => {
              const csp = cspIssues(project);
              const files = localFilesOf(project);
              return (
                <div>
                  {csp.length > 0 && (
                    <div className="card" role="alert" style={{ marginTop: 12, padding: "12px 14px", borderColor: "var(--margin)", boxShadow: "none" }}>
                      <p className="mono" style={{ margin: 0, fontSize: 12, color: "var(--margin)", letterSpacing: ".06em" }}>YOUR CONTENT-SECURITY-POLICY WILL BREAK THE EXPORTED SITE</p>
                      <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.5 }}>Export moves your CSP meta tag into the head, where browsers enforce it. As written it blocks parts of your own page:</p>
                      {csp.map((t, i) => <p key={i} style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.5 }}>• {t}</p>)}
                      <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5 }}>The lesson Security for web developers shows a policy that keeps your page working.</p>
                    </div>
                  )}
                  {files.length > 0 && (
                    <div className="card" role="status" style={{ marginTop: 12, padding: "12px 14px", boxShadow: "none" }}>
                      <p className="mono" style={{ margin: 0, fontSize: 12, color: "var(--pencil)", letterSpacing: ".06em" }}>FILES THIS EXPORT DOES NOT INCLUDE</p>
                      <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.5 }}>Your page asks for {files.join(", ")}. Put {files.length === 1 ? "that file" : "those files"} next to index.html when you upload, or the browser reports {files.length === 1 ? "it" : "them"} missing.</p>
                    </div>
                  )}
                </div>
              );
            })()}
            <ProjectEditor project={project} onChange={persistProject} frameRef={buildFrameRef} tall={true} />
          </div>
        )}

        {tab === "learn" && screen === "course" && activeCourse && (
          <div>
            <button className="mono" onClick={() => setScreen("home")} style={{ background: "none", border: "none", padding: 0, marginTop: 24, color: "var(--pencil)", fontSize: 12 }}>← BACK</button>
            {activeCourse.master && (
              <p className="mono" data-master-badge="1" style={{ display: "inline-block", margin: "14px 0 0", fontSize: 11, border: "1.5px solid var(--ink)", borderRadius: 4, padding: "2px 7px", letterSpacing: ".08em" }}>MASTER {activeCourse.masterN}</p>
            )}
            <h1 className="display" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, margin: "14px 0 0" }}>{activeCourse.title}</h1>
            <p className="kicker" style={{ marginTop: 6 }}>{(activeCourse.track ? activeCourse.track.toUpperCase() + " · " : "") + activeCourse.level.toUpperCase()}{activeCourse.prereq ? " · PREREQ " + activeCourse.prereq.toUpperCase() : ""}</p>
            {activeCourse.blurb ? <p style={{ fontSize: 14, color: "var(--pencil)", lineHeight: 1.55, marginTop: 10 }}>{activeCourse.blurb}</p> : null}
            {activeCourse.master && !lockOf(activeCourse) && (() => {
              const mp = lessonProgressOf(activeCourse);
              return (
                <div data-master-progress="1" style={{ marginTop: 12 }}>
                  <p className="mono" style={{ margin: 0, fontSize: 11, color: "var(--pencil)", letterSpacing: ".06em" }}>
                    PROGRESS TOWARD MASTER {activeCourse.masterN + 1}: {mp.done}/{mp.total} LESSONS, OR 90% MASTERY IN {String(activeCourse.subject).toUpperCase()}
                  </p>
                  <div className="bar" style={{ marginTop: 6 }}><i style={{ width: (mp.done / mp.total) * 100 + "%" }} /></div>
                </div>
              );
            })()}
            {lockOf(activeCourse) && (
              <div className="card" role="status" style={{ marginTop: 14, padding: "12px 14px", borderColor: "var(--margin)", boxShadow: "none" }}>
                <p className="mono" style={{ margin: 0, fontSize: 12, color: "var(--margin)", letterSpacing: ".06em" }}>🔒 {activeCourse.level.toUpperCase()} IS LOCKED</p>
                <p style={{ margin: "6px 0 0", fontSize: 14, lineHeight: 1.5 }}>{lockOf(activeCourse).msg}</p>
              </div>
            )}
            {activeCourse.units.some((un) => un.lessons.some((l) => l.status === "ready")) && !lockOf(activeCourse) && (
              <button className="ghost" style={{ width: "100%", marginTop: 16, padding: "10px 12px" }}
                onClick={() => startPractice(activeCourse.subject || activeCourse.title, MASTER ? MASTER.subjectOfCourse(activeCourse.id) : null)}>
                PRACTICE · FRESH QUESTIONS EVERY RUN
              </button>
            )}
            {MASTER && MASTER.subjectOfCourse(activeCourse.id) && !lockOf(activeCourse) && (
              <button className="ghost" data-project="1" style={{ width: "100%", marginTop: 8, padding: "10px 12px" }} onClick={() => startProject(MASTER.subjectOfCourse(activeCourse.id))}>
                PROJECT · AN OPEN BRIEF SCALED TO YOUR LEVEL
              </button>
            )}
            {activeCourse.units.some((un) => un.lessons.some((l) => (l.steps || []).some((st) => st.type === "build"))) && (
              <button className="ghost" style={{ width: "100%", marginTop: 8, padding: "10px 12px" }} onClick={() => setScreen("workshop")}>
                MY SITE · OPEN THE WORKSHOP
              </button>
            )}
            {activeCourse.units.some((un) => un.lessons.some((l) => (l.steps || []).some((st) => st.type === "draft"))) && (() => {
              const n = Object.keys(drafts).filter((k) => k.indexOf(activeCourse.id + ":") === 0 && drafts[k] && drafts[k].drawing).length;
              return (
                <button className="ghost" data-prints="1" style={{ width: "100%", marginTop: 8, padding: "10px 12px" }} onClick={() => setScreen("prints")}>
                  MY PRINTS · {n ? n + " DRAWING" + (n === 1 ? "" : "S") + " SAVED" : "YOUR DRAWINGS LAND HERE"}
                </button>
              );
            })()}
            {activeCourse.units.map((u, ui) => (
              <div key={ui} style={{ marginTop: 24 }}>
                <p className="kicker">UNIT {ui + 1} · {u.title.toUpperCase()}</p>
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                  {u.lessons.map((l, li) => {
                    const score = (learner.courseProgress || {})[activeCourse.id + ":" + ui + ":" + li];
                    const ready = l.status === "ready" && !lockOf(activeCourse);
                    const picked = coursePick && coursePick.u === ui && coursePick.l === li;
                    return (
                      <div key={li}>
                        <button
                          onClick={() => ready && setCoursePick(picked ? null : { u: ui, l: li })}
                          style={{
                            width: "100%", textAlign: "left", display: "flex", alignItems: "center", justifyContent: "space-between",
                            background: "var(--paper-2)", border: `1.5px solid ${picked ? "var(--ink)" : ready ? "var(--ink)" : "var(--box)"}`,
                            borderRadius: 6, padding: "12px 14px", color: ready ? "var(--ink)" : "var(--pencil)",
                          }}
                        >
                          <span style={{ fontSize: 15, fontWeight: 600 }}>{l.title}</span>
                          <span className="mono" style={{ fontSize: 11, color: score ? "var(--pen)" : ready ? "var(--ink)" : "var(--pencil)" }}>
                            {score ? "✓ " + score : ready ? "START" : lockOf(activeCourse) ? "LOCKED" : "TODO"}
                          </span>
                        </button>
                        {picked && (
                          <div className="card" style={{ marginTop: 6, padding: "10px 12px", boxShadow: "none" }}>
                            <p className="mono" style={{ margin: 0, fontSize: 10, color: "var(--pencil)", letterSpacing: ".08em" }}>
                              {l.steps.length} STEPS · ~{Math.max(2, Math.round(l.steps.length * 0.7))} MIN
                              {l.steps.filter((st) => ["mcq", "numeric", "order", "output", "code", "build", "write", "draft"].includes(st.type)).length > 0
                                ? " · " + l.steps.filter((st) => ["mcq", "numeric", "order", "output", "code", "build", "write", "draft"].includes(st.type)).length + " GRADED"
                                : ""}
                              {score ? " · LAST " + score : ""}
                            </p>
                            <button className="primary" style={{ marginTop: 10, padding: "10px 12px", fontSize: 14 }} onClick={() => startLibraryLesson(activeCourse.id, ui, li)}>
                              Start lesson
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {(activeCourse.soon || []).map((su, k) => (
              <div key={"soon" + k} style={{ marginTop: 24 }}>
                <p className="kicker">UNIT {activeCourse.units.length + k + 1} · {String(su.title).toUpperCase()} · COMING SOON</p>
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                  {(su.lessons || []).map((t, j) => (
                    <div key={j} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--paper-2)", border: "1.5px dashed var(--box)", borderRadius: 6, padding: "12px 14px", color: "var(--pencil)" }}>
                      <span style={{ fontSize: 15, fontWeight: 600 }}>{t}</span>
                      <span className="mono" style={{ fontSize: 11 }}>SOON</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!(activeCourse.soon || []).length && !activeCourse.complete && <p style={{ marginTop: 18, fontSize: 13, color: "var(--pencil)" }}>TODO lessons are generated in Studio.</p>}
          </div>
        )}

        {screen === "loading" && (
          <div style={{ paddingTop: 120, textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ width: 8, height: 8, borderRadius: 99, background: "var(--ink)", animation: `blink 1s ${i * 0.18}s infinite` }} />
              ))}
            </div>
            <p className="kicker" style={{ marginTop: 24 }}>{aiKey().trim() ? aiName().toUpperCase() + " WRITING" : "WRITING LESSON"}</p>
            <p style={{ fontWeight: 800, fontSize: 22, marginTop: 8 }}>{loadingLabel || topic}</p>
          </div>
        )}

        {screen === "lesson" && step && (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 24 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {lesson.steps.map((s, i) => {
                  const m = marks[i];
                  let mk = "";
                  let c = "var(--box)";
                  if (m === "right") { mk = "✓"; c = "var(--pen)"; }
                  else if (m === "wrong") { mk = "✗"; c = "var(--margin)"; }
                  else if (m === "read") { mk = "·"; c = "var(--ink)"; }
                  return (
                    <div key={i} className="mark" role="img" aria-label={"Step " + (i + 1) + " of " + lesson.steps.length + (m ? ": " + (m === "right" ? "correct" : m === "wrong" ? "missed" : "read") : "")} style={{ borderColor: i === idx ? "var(--ink)" : c, color: c }}>{mk}</div>
                  );
                })}
              </div>
              <button
                className="mono"
                onClick={() => {
                  if (!exitArm) { setExitArm(true); return; }
                  setExitArm(false);
                  setScreen("home");
                }}
                style={{ background: "none", border: "none", color: exitArm ? "var(--margin)" : "var(--pencil)", fontSize: 12, fontWeight: exitArm ? 600 : 400 }}
              >
                {exitArm ? (sTotal > 0 || idx > 0 ? "TAP AGAIN. XP WON'T BANK" : "TAP AGAIN TO LEAVE") : "EXIT"}
              </button>
            </div>

            <p className="kicker" style={{ marginTop: 28 }}>{lesson.title.toUpperCase()} · {idx + 1}/{lesson.steps.length}</p>

            {step.type === "concept" && (
              <div>
                <h2 className="display" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, margin: "10px 0 0" }}>{step.heading}</h2>
                <p style={{ marginTop: 14, fontSize: 16, lineHeight: 1.65 }}>{step.body}</p>
                {step.code && (
                  <div style={{ marginTop: 14 }}>
                    <CodeBlock code={step.code} />
                    {looksRunnableJS(step.code) && <TryIt key={"c" + idx} code={step.code} />}
                  </div>
                )}
                <button onClick={advance} className="primary" style={{ marginTop: 30 }}>Continue</button>
              </div>
            )}

            {step.type === "worked" && (
              <div>
                <h2 className="display" style={{ fontWeight: 700, fontSize: 26, lineHeight: 1.14, margin: "10px 0 0" }}>{step.heading}</h2>
                <div className="card" style={{ marginTop: 16, padding: "14px 16px", boxShadow: "none" }}>
                  <p className="kicker" style={{ margin: 0 }}>LET'S DO ONE TOGETHER</p>
                  <p style={{ margin: "8px 0 0", fontSize: 16, lineHeight: 1.55, fontWeight: 600 }}>{step.problem}</p>
                  {step.code && (
                    <div style={{ marginTop: 10 }}>
                      <CodeBlock code={step.code} />
                      {looksRunnableJS(step.code) && <TryIt key={"w" + idx} code={step.code} />}
                    </div>
                  )}
                </div>
                <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  {step.steps.slice(0, workedN).map((s, i) => (
                    <div key={i} style={{ display: "flex", gap: 12, animation: "rise .3s ease" }}>
                      <span className="mono" style={{ color: "var(--margin)", fontSize: 13, fontWeight: 600, minWidth: 18 }}>{i + 1}.</span>
                      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>{s}</p>
                    </div>
                  ))}
                </div>
                {workedN >= step.steps.length && step.takeaway && (
                  <p style={{ marginTop: 16, fontSize: 15, lineHeight: 1.6, animation: "rise .3s ease" }}>
                    <span className="hi" style={{ fontWeight: 700 }}>{step.takeaway}</span>
                  </p>
                )}
                {workedN < step.steps.length ? (
                  <button onClick={() => setWorkedN((n) => n + 1)} className="primary" style={{ marginTop: 22 }}>
                    {workedN === 0 ? "Show me" : "Next step" + " · " + workedN + "/" + step.steps.length}
                  </button>
                ) : (
                  <button onClick={advance} className="primary" style={{ marginTop: 22 }}>Now you try</button>
                )}
              </div>
            )}

            {step.type === "build" && (
              <div>
                <p className="kicker" style={{ marginTop: 4 }}>BUILD · YOUR SITE</p>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {(() => {
                  const rows = (
                    <div style={{ marginTop: 12 }}>
                      {(step.checks || []).map((c, i) => {
                        const r = buildResults && buildResults[i];
                        const tag = c.confirm ? "SELF CHECK · " : c.url ? "LINK · " : "";
                        const issues = r && !r.pass && c.cspOk ? cspIssues(project) : [];
                        return (
                          <div key={i}>
                            <p className="mono" style={{ fontSize: 12, margin: "4px 0 0", lineHeight: 1.5, color: r ? (r.pass ? "var(--pen)" : "var(--margin)") : "var(--pencil)" }}>
                              {r ? (r.pass ? "✓ " : "✗ ") : "○ "}{tag}{c.label}
                            </p>
                            {r && !r.pass && c.hint ? (
                              <p style={{ fontSize: 12.5, margin: "2px 0 0 18px", lineHeight: 1.45, color: "var(--pencil)" }}>{c.hint}</p>
                            ) : null}
                            {issues.map((t, k) => (
                              <p key={k} style={{ fontSize: 12.5, margin: "2px 0 0 18px", lineHeight: 1.45, color: "var(--margin)" }}>{t}</p>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  );
                  const checkBtn = !checked ? (
                    <button onClick={checkBuild} className="primary" style={{ marginTop: 10 }}>Check my site</button>
                  ) : (
                    <p className="mono" style={{ fontSize: 12, color: "var(--pen)", marginTop: 8 }}>✓ BUILT AND VERIFIED. CLOSE FULL SCREEN TO CONTINUE.</p>
                  );
                  return (
                    <div>
                      {rows}
                      {hintN > 0 && step.example && (
                        <div className="hintbox" style={{ marginTop: 12 }}>
                          <p className="kicker" style={{ margin: "0 0 6px" }}>EXAMPLE</p>
                          <CodeBlock code={step.example} />
                        </div>
                      )}
                      <ProjectEditor project={project} onChange={persistProject} frameRef={buildFrameRef} tall={false}
                        aside={<div style={{ maxHeight: "28vh", overflow: "auto" }}><p className="mono" style={{ fontSize: 12, margin: 0, lineHeight: 1.45 }}>{step.prompt}</p>{rows}{checkBtn}</div>} />
                    </div>
                  );
                })()}
                {(step.checks || []).some((c) => c.confirm || c.url) && (
                  <div style={{ marginTop: 14 }}>
                    <p className="kicker">OUTSIDE PREXIS · SELF CHECKS AND LINKS</p>
                    <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, margin: "4px 0 0" }}>
                      Prexis cannot see your accounts or files outside this page. Tick a self check only after you have done it; links are checked for the right format, not visited, so open them yourself to be sure they work.
                    </p>
                    {(step.checks || []).map((c, i) => {
                      if (c.confirm) return (
                        <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8, fontSize: 14, lineHeight: 1.45 }}>
                          <input type="checkbox" checked={!!selfChecks[i]} disabled={checked} onChange={(e) => setSelfChecks((m) => ({ ...m, [i]: e.target.checked }))} style={{ marginTop: 3 }} />
                          <span><span className="mono" style={{ fontSize: 10.5, color: "var(--pencil)", letterSpacing: ".06em" }}>SELF CHECK · </span>{c.label}</span>
                        </label>
                      );
                      if (!c.url) return null;
                      const v = (project.links || {})[c.url] || "";
                      const prob = v.trim() ? urlProblem(v, c.kind) : null;
                      const ph = { repo: "https://github.com/you/my-site", ci: "https://github.com/you/my-site/actions/runs/123", domain: "https://casaverde.com", site: "https://my-site.netlify.app" }[c.kind] || "https://";
                      return (
                        <label key={i} style={{ display: "block", marginTop: 10, fontSize: 13 }}>
                          <span className="mono" style={{ fontSize: 11, color: "var(--pencil)" }}>LINK · {c.label.toUpperCase()}</span>
                          <input type="url" inputMode="url" placeholder={ph} value={v} disabled={checked} aria-invalid={!!prob}
                            onChange={(e) => persistProject({ ...project, links: { ...(project.links || {}), [c.url]: e.target.value } })}
                            style={{ width: "100%", marginTop: 4, background: "var(--paper-2)", border: "1.5px solid " + (prob ? "var(--margin)" : "var(--box)"), borderRadius: 6, padding: "8px 10px", fontSize: 14 }} />
                          {prob ? <span style={{ display: "block", fontSize: 12.5, color: "var(--margin)", marginTop: 4, lineHeight: 1.45 }}>{prob}</span> : null}
                        </label>
                      );
                    })}
                  </div>
                )}
                {checked ? (
                  <div>
                    <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid var(--pen)" }}>
                      <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: "var(--pen)" }}>
                        ✓ BUILT AND VERIFIED<span className="hi" style={{ marginLeft: 8, padding: "1px 6px" }}>+{lastGain} XP</span>
                      </p>
                      <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>{step.explain}</p>
                    </div>
                    <button onClick={advance} className="primary" style={{ marginTop: 14 }}>{idx + 1 >= lesson.steps.length ? "Finish" : "Continue"}</button>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                      <button onClick={checkBuild} className="primary" style={{ flex: 1 }}>Check my site</button>
                      {step.example && hintN === 0 && (
                        <button onClick={() => setHintN(1)} className="ghost" style={{ padding: "10px 12px" }}>SHOW EXAMPLE (−5 XP)</button>
                      )}
                    </div>
                    {buildResults && (
                      <p className="mono" style={{ fontSize: 11, color: "var(--margin)", marginTop: 8, lineHeight: 1.5 }}>
                        NOT YET. Fix the ✗ rows and check again. A pass is still worth {Math.max(3, 15 - 5 * hintN - 5 * retries)} XP.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {step.type === "draft" && (
              <div style={{ overflowWrap: "anywhere" }} data-draft-step="1">
                <p className="kicker" style={{ marginTop: 4 }}>{step.kind === "asset" ? "ASSET · YOUR MODEL" : "DRAFT · YOUR PRINT"}</p>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {step.body && <p style={{ fontSize: 15, lineHeight: 1.55, margin: "10px 0 0" }}>{step.body}</p>}
                <p className="kicker" style={{ marginTop: 16 }}>TASKS</p>
                <ol style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                  {(step.tasks || []).map((t, i) => <li key={i} style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4 }}>{t}</li>)}
                </ol>
                {!checked && (
                  <div>
                    {draftUrl ? (
                      <a className="primary" href={draftUrl} target="_blank" rel="noopener" data-starter="1"
                        style={{ display: "block", textAlign: "center", textDecoration: "none", marginTop: 18, boxSizing: "border-box" }}>
                        {step.kind === "asset" ? (step.app === "editor" ? "Open Sovereign Draft" : "Open Sovereign Asset") : "Open the starter in Sovereign Draft"}
                      </a>
                    ) : (
                      <button className="primary" disabled style={{ marginTop: 18 }}>Preparing the starter</button>
                    )}
                    <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, marginTop: 8 }}>
                      {step.kind === "asset"
                        ? "Opens a new tab. Work there, then come back to this tab with the downloaded .glb. It is free, runs on your device and uploads nothing."
                        : "Opens a new tab with this lesson's starter drawing. Draw there, then come back to this tab. Sovereign Draft is free and needs no account."}
                    </p>
                    {(step.checks || []).some((c) => c.confirm) && (
                      <div className="card" data-draft-confirm="1" style={{ marginTop: 14, padding: "12px 14px", boxShadow: "none" }}>
                        <p className="kicker" style={{ margin: 0 }}>YOU CHECK THIS PART</p>
                        <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, margin: "4px 0 0" }}>{step.kind === "asset" ? "The model file cannot show these, so tick them yourself once they are true." : "The drawing file cannot show these, so tick them yourself once they are true."}</p>
                        {(step.checks || []).filter((c) => c.confirm).map((c, i) => (
                          <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8, fontSize: 14, lineHeight: 1.45 }}>
                            <input type="checkbox" checked={!!draftConfirm[c.label]} onChange={(e) => toggleDraftConfirm(c.label, e.target.checked)} style={{ marginTop: 3 }} />
                            <span><span className="mono" style={{ fontSize: 10.5, color: "var(--pencil)", letterSpacing: ".06em" }}>SELF CHECK · </span>{c.label}{c.hint ? <span style={{ display: "block", fontSize: 12.5, color: "var(--pencil)" }}>{c.hint}</span> : null}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    <div className="card" data-dropzone="1" style={{ marginTop: 14, padding: "12px 14px", boxShadow: "none", borderStyle: "dashed" }}
                      onDragOver={(e) => { e.preventDefault(); }}
                      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) draftFile(f); }}>
                      <p className="kicker" style={{ margin: 0 }}>{step.kind === "asset" ? "BRING YOUR MODEL BACK" : "BRING YOUR DRAWING BACK"}</p>
                      <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: "6px 0 0" }}>
                        {step.kind === "asset"
                          ? "When the finish is done, press Download GLB. Drop the .glb file here, or choose it. The file is read on this device and not kept."
                          : "In Sovereign Draft open the Menu and tap Save a copy. Drop the .sdraft file here, or choose it."}
                      </p>
                      <label className="ghost" style={{ display: "block", textAlign: "center", marginTop: 10, padding: "10px 12px", cursor: "pointer" }}>
                        {step.kind === "asset" ? "CHOOSE .GLB FILE" : "CHOOSE .SDRAFT FILE"}
                        <input type="file" accept={step.kind === "asset" ? ".glb,model/gltf-binary" : ".sdraft,.json,application/json"} data-draft-file="1" style={{ display: "none" }}
                          onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; draftFile(f); }} />
                      </label>
                      {step.kind !== "asset" && (<div>
                      <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: "12px 0 0" }}>Or tap Menu, Copy share link, and paste it here:</p>
                      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <input type="url" inputMode="url" value={draftInput} onChange={(e) => setDraftInput(e.target.value)} aria-label="Sovereign Draft share link"
                          placeholder="https://sovereign-draft-one.vercel.app/#sd=..." data-draft-link="1"
                          style={{ flex: 1, minWidth: 0, background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 6, padding: "8px 10px", fontSize: 14 }} />
                        <button className="ghost" style={{ padding: "8px 12px" }} disabled={!draftInput.trim()} onClick={() => submitDraft(draftInput)}>CHECK</button>
                      </div>
                      </div>)}
                    </div>
                  </div>
                )}
                {draftMsg && <p role="alert" style={{ fontSize: 13.5, color: "var(--margin)", lineHeight: 1.5, marginTop: 12 }}>{draftMsg}</p>}
                {draftSub && DRAFT && draftSub.glb && (
                  <div style={{ marginTop: 14 }}>
                    <p className="kicker" style={{ margin: 0 }}>YOUR MODEL</p>
                    <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "6px 0 0", lineHeight: 1.6 }}>
                      {(() => {
                        const st = DRAFT.glbStats(draftSub.glb);
                        const dims = st.size ? st.size.map((v) => (Math.round(v * 100) / 100)).join(" x ") + " M · " : "";
                        return st.triangles.toLocaleString("en-US") + " TRIANGLES · " + st.materials + " MATERIAL" + (st.materials === 1 ? "" : "S") + " · " + st.images + " TEXTURE" + (st.images === 1 ? "" : "S") + " · " + dims + "FROM FILE";
                      })()}
                    </p>
                  </div>
                )}
                {draftSub && DRAFT && !draftSub.glb && (
                  <div style={{ marginTop: 14 }}>
                    <p className="kicker" style={{ margin: 0 }}>YOUR DRAWING · {String(draftSub.drawing.name || "Untitled").toUpperCase().slice(0, 40)}</p>
                    <div className="card draft-preview" style={{ marginTop: 6, padding: 10, boxShadow: "none", color: "var(--ink)" }}
                      dangerouslySetInnerHTML={{ __html: DRAFT.previewSVG(draftSub.drawing, step.stamp) || "<p style=\"margin:0;font-size:13px\">No 2D lines to preview.</p>" }} />
                    <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "6px 0 0" }}>
                      {(() => { const st = DRAFT.stats(draftSub.drawing); return st.entities + " OBJECTS · " + st.sheets + " SHEET" + (st.sheets === 1 ? "" : "S") + " · " + st.solids + " SOLID" + (st.solids === 1 ? "" : "S") + " · FROM " + (draftSub.via === "link" ? "SHARE LINK" : "FILE"); })()}
                    </p>
                  </div>
                )}
                {draftResults && (
                  <div style={{ marginTop: 12 }} data-draft-results="1">
                    {draftResults.map((r, i) => (
                      <div key={i} style={{ marginTop: 6 }}>
                        <p className="mono" style={{ fontSize: 12, margin: 0, lineHeight: 1.5, color: r.pass ? "var(--pen)" : "var(--margin)" }}>{r.pass ? "✓ " : "✗ "}{r.label}</p>
                        {r.why ? <p style={{ fontSize: 12.5, margin: "2px 0 0 18px", lineHeight: 1.45, color: "var(--pencil)" }}>{r.why}</p> : null}
                        {!r.pass && r.hint ? <p style={{ fontSize: 12.5, margin: "2px 0 0 18px", lineHeight: 1.45 }}>Try: {r.hint}</p> : null}
                      </div>
                    ))}
                  </div>
                )}
                {checked ? (
                  <div>
                    <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid var(--pen)" }}>
                      <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: "var(--pen)" }}>
                        {draftSub ? (draftSub.glb ? "✓ MODEL CHECKED" : "✓ DRAWING CHECKED") : "✓ SELF CHECKED"}<span className="hi" style={{ marginLeft: 8, padding: "1px 6px" }}>+{lastGain} XP</span>
                      </p>
                      <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>{step.explain}</p>
                      <p className="mono" style={{ marginTop: 8, fontSize: 11, color: "var(--pencil)" }}>
                        {draftSub ? (draftSub.glb ? "RESULT SAVED TO MY PRINTS. THE MODEL FILE STAYS WITH YOU; PREXIS KEEPS ONLY THE CHECKS" : "SAVED TO MY PRINTS ON THIS DEVICE") : "SELF CHECKS SAVE NO DRAWING. BRING THE FILE BACK NEXT TIME TO KEEP IT IN MY PRINTS"}
                      </p>
                    </div>
                    <button onClick={advance} className="primary" style={{ marginTop: 14 }}>{idx + 1 >= lesson.steps.length ? "Finish" : "Continue"}</button>
                  </div>
                ) : (
                  <div>
                    {draftResults && !draftResults.every((r) => r.pass) && (
                      <p className="mono" style={{ fontSize: 11, color: "var(--margin)", marginTop: 10, lineHeight: 1.5 }}>
                        {step.kind === "asset"
                          ? "NOT YET. Fix the ✗ rows, run the finish again and bring the new .glb back. A pass is still worth " + stepGain() + " XP."
                          : "NOT YET. Fix the ✗ rows in Sovereign Draft, save a copy again and bring the new file back. A pass is still worth " + stepGain() + " XP."}
                      </p>
                    )}
                    {(step.howto || []).length > 0 && hintN === 0 && (
                      <button onClick={() => setHintN(1)} className="ghost" style={{ width: "100%", marginTop: 12, padding: "10px 12px" }}>SHOW HOW, STEP BY STEP (−5 XP)</button>
                    )}
                    {hintN > 0 && (
                      <div className="hintbox" style={{ marginTop: 12 }}>
                        <p className="kicker" style={{ margin: "0 0 6px" }}>HOW, STEP BY STEP</p>
                        <ol style={{ margin: 0, paddingLeft: 20 }}>
                          {(step.howto || []).map((t, i) => <li key={i} style={{ fontSize: 13.5, lineHeight: 1.5, marginTop: 4 }}>{t}</li>)}
                        </ol>
                      </div>
                    )}
                    {!draftSelf ? (
                      <button className="mono" onClick={() => setDraftSelf(true)} style={{ background: "none", border: "none", padding: 0, marginTop: 14, color: "var(--pencil)", fontSize: 11, textDecoration: "underline", textAlign: "left" }}>
                        CANNOT BRING THE FILE BACK? USE A SELF CHECK
                      </button>
                    ) : (
                      <div className="card" style={{ marginTop: 14, padding: "12px 14px", boxShadow: "none" }}>
                        <p className="kicker" style={{ margin: 0 }}>SELF CHECK</p>
                        <p style={{ fontSize: 12.5, color: "var(--pencil)", lineHeight: 1.5, margin: "4px 0 0" }}>
                          For when Sovereign Draft cannot save or share on this device. Tick each task only after you have done it. A self check is worth 3 XP and keeps no drawing in My prints.
                        </p>
                        {(step.tasks || []).map((t, i) => (
                          <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8, fontSize: 14, lineHeight: 1.45 }}>
                            <input type="checkbox" checked={!!selfChecks[i]} onChange={(e) => setSelfChecks((m) => ({ ...m, [i]: e.target.checked }))} style={{ marginTop: 3 }} />
                            <span>{t}</span>
                          </label>
                        ))}
                        <button className="ghost" style={{ width: "100%", marginTop: 10, padding: "10px 12px" }}
                          disabled={!(step.tasks || []).every((_, i) => selfChecks[i])}
                          onClick={() => passDraft(null, (step.tasks || []).map((t) => ({ label: t, pass: true })), 3, true)}>
                          I DID EVERY TASK (SELF CHECK, 3 XP)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {step.type === "write" && (
              <div style={{ overflowWrap: "anywhere" }}>
                <p className="kicker" style={{ marginTop: 4 }}>WRITE · PRACTICE</p>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {step.code && <div style={{ marginTop: 12 }}><CodeBlock code={step.code} /></div>}
                {step.starter ? (
                  <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "10px 0 0", letterSpacing: ".06em" }}>THE DRAFT IS IN THE BOX. EDIT IT IN PLACE.</p>
                ) : null}
                <textarea
                  value={writeText}
                  onChange={(e) => setWriteText(e.target.value)}
                  disabled={checked}
                  aria-label="Your writing"
                  spellCheck
                  rows={8}
                  placeholder="Write here"
                  style={{ marginTop: 12, width: "100%", minHeight: 170, resize: "vertical", background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 6, padding: "12px 14px", fontSize: 16, lineHeight: 1.55, fontFamily: "inherit", color: "var(--ink)" }}
                />
                <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "4px 0 0" }}>{wordsIn(writeText)} WORDS</p>
                <div style={{ marginTop: 10 }}>
                  {(step.checks || []).map((c, i) => {
                    const r = writeResults && writeResults[i];
                    if (c.confirm) return (
                      <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8, fontSize: 14, lineHeight: 1.45, color: r && !r.pass ? "var(--margin)" : "inherit" }}>
                        <input type="checkbox" checked={!!selfChecks[i]} disabled={checked} onChange={(e) => setSelfChecks((m) => ({ ...m, [i]: e.target.checked }))} style={{ marginTop: 3 }} />
                        <span><span className="mono" style={{ fontSize: 10.5, color: "var(--pencil)", letterSpacing: ".06em" }}>SELF CHECK · </span>{c.label}</span>
                      </label>
                    );
                    return (
                      <div key={i}>
                        <p className="mono" style={{ fontSize: 12, margin: "4px 0 0", lineHeight: 1.5, color: r ? (r.pass ? "var(--pen)" : "var(--margin)") : "var(--pencil)" }}>
                          {r ? (r.pass ? "✓ " : "✗ ") : "○ "}{c.label}
                        </p>
                        {r && !r.pass && c.hint ? <p style={{ fontSize: 12.5, margin: "2px 0 0 18px", lineHeight: 1.45, color: "var(--pencil)" }}>{c.hint}</p> : null}
                      </div>
                    );
                  })}
                </div>
                {hintN > 0 && step.example && (
                  <div className="hintbox" style={{ marginTop: 12 }}>
                    <p className="kicker" style={{ margin: "0 0 6px" }}>ONE GOOD ANSWER</p>
                    <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{step.example}</p>
                  </div>
                )}
                {checked ? (
                  <div>
                    <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid " + (correct ? "var(--pen)" : "var(--margin)") }}>
                      <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: correct ? "var(--pen)" : "var(--margin)" }}>
                        {correct ? <span>✓ WRITTEN AND CHECKED<span className="hi" style={{ marginLeft: 8, padding: "1px 6px" }}>+{lastGain} XP</span></span> : "MODEL ANSWER SHOWN. COMPARE IT WITH YOURS."}
                      </p>
                      <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>{step.explain}</p>
                    </div>
                    <button onClick={advance} className="primary" style={{ marginTop: 14 }}>{idx + 1 >= lesson.steps.length ? "Finish" : "Continue"}</button>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                      <button onClick={checkWrite} className="primary" style={{ flex: 1 }}>Check my writing</button>
                      {step.example && hintN === 0 && (
                        <button onClick={() => setHintN(1)} className="ghost" style={{ padding: "10px 12px" }}>SHOW AN EXAMPLE (−5 XP)</button>
                      )}
                    </div>
                    {writeResults && (
                      <p className="mono" style={{ fontSize: 11, color: "var(--margin)", marginTop: 8, lineHeight: 1.5 }}>
                        NOT YET. Fix the ✗ rows and check again. A pass is still worth {Math.max(3, 15 - 5 * hintN - 5 * retries)} XP.
                      </p>
                    )}
                    {retries >= 2 && (
                      <button onClick={giveUpWrite} className="ghost" style={{ marginTop: 8, padding: "8px 12px" }}>STUCK? SEE A MODEL ANSWER AND MOVE ON (0 XP)</button>
                    )}
                  </div>
                )}
              </div>
            )}

            {step.type === "explore" && (
              <div>
                <h2 className="display" style={{ fontWeight: 700, fontSize: 26, lineHeight: 1.14, margin: "10px 0 0" }}>{step.heading}</h2>
                <p style={{ marginTop: 12, fontSize: 15, lineHeight: 1.6 }}>{step.body}</p>
                <div className="card" style={{ marginTop: 20, padding: 16, boxShadow: "none" }}>
                  <ExploreGraph step={step} value={sliderVal} />
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                    <span className="mono" style={{ fontSize: 12, color: "var(--pencil)" }}>{(step.label || step.variable).toUpperCase()}</span>
                    <span className="mono" style={{ fontSize: 14, fontWeight: 600 }}>{fmt(Number(sliderVal))}</span>
                  </div>
                  <input type="range" aria-label={step.label || step.variable} min={step.min} max={step.max} step={step.stepSize || (Number(step.max) - Number(step.min)) / 100} value={sliderVal} onChange={(e) => setSliderVal(e.target.value)} style={{ marginTop: 10 }} />
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, alignItems: "center" }}>
                    <span className="mono" style={{ fontSize: 12, color: "var(--pencil)" }}>{(step.valueLabel || "result").toUpperCase()}</span>
                    <span style={{ fontWeight: 900, fontSize: 24 }} className="hi">{fmt(exploreVal())}</span>
                  </div>
                </div>
                <button onClick={advance} className="primary" style={{ marginTop: 26 }}>Continue</button>
              </div>
            )}

            {step.type === "order" && (
              <div>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {orderMetaOf(step).orderNote && <p style={{ fontSize: 13.5, color: "var(--pencil)", lineHeight: 1.5, margin: "6px 0 0" }}>{orderMetaOf(step).orderNote}</p>}
                <p className="kicker" style={{ marginTop: 16 }}>YOUR ORDER</p>
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8, minHeight: 40 }}>
                  {orderSeq.map((it, i) => (
                    <button key={i} className={"chip" + (step.codeItems ? " codey" : "")} onClick={() => { if (checked) return; setOrderSeq((s) => s.filter((_, j) => j !== i)); setOrderPool((p) => [...p, it]); }} style={{ display: "flex", gap: 10, borderColor: "var(--ink)" }}>
                      <span className="mono" style={{ fontSize: 12, color: "var(--pencil)" }}>{i + 1}.</span>
                      <span>{it}</span>
                    </button>
                  ))}
                  {orderSeq.length === 0 && <p style={{ fontSize: 13, color: "var(--pencil)" }}>Tap the items below in order, first one first. Tap a placed item to send it back.</p>}
                </div>
                {!checked && orderSeq.length < step.items.length && (
                  <p className="kicker" style={{ marginTop: 16 }}>PICK #{orderSeq.length + 1} OF {step.items.length}</p>
                )}
                <div style={{ gap: 8, marginTop: 8, display: "flex", flexDirection: step.codeItems ? "column" : "row", flexWrap: step.codeItems ? "nowrap" : "wrap" }}>
                  {orderPool.map((it, i) => (
                    <button key={i} className={"chip" + (step.codeItems ? " codey" : "")} style={{ borderStyle: "dashed" }} onClick={() => { if (checked) return; setOrderPool((p) => p.filter((_, j) => j !== i)); setOrderSeq((s) => [...s, it]); }}>{it}</button>
                  ))}
                </div>
              </div>
            )}

            {step.type === "mcq" && (
              <div>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {step.code && <div style={{ marginTop: 12 }}><CodeBlock code={step.code} /></div>}
                <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                  {step.options.map((o, i) => {
                    const dead = elim.includes(i);
                    const resolved = checked && (correct || revealed);
                    let border = "var(--box)", bg = "var(--paper-2)", color = "var(--ink)";
                    if (!checked && sel === i) { border = "var(--ink)"; bg = "var(--sel)"; }
                    if (checked && !resolved && sel === i) { border = "var(--margin)"; bg = "var(--bad)"; }
                    if (resolved && i === step.answer) { border = "var(--pen)"; bg = "var(--good)"; }
                    else if (resolved && sel === i) { border = "var(--margin)"; bg = "var(--bad)"; }
                    else if (resolved) color = "var(--pencil)";
                    return (
                      <button key={i} className={"opt" + (dead && !checked ? " elim" : "")} disabled={dead && !checked} onClick={() => { if (!checked && !dead) setSel(i); }} style={{ borderColor: border, background: bg, color }}>
                        <span className="mono" style={{ fontSize: 11, color: "var(--pencil)", marginRight: 8 }}>{i + 1}</span>{o}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step.type === "numeric" && (
              <div>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                {step.code && <div style={{ marginTop: 12 }}><CodeBlock code={step.code} /></div>}
                <input
                  value={num}
                  onChange={(e) => setNum(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && num.trim() && !checked) check(); }}
                  inputMode="decimal"
                  placeholder="Your answer"
                  disabled={checked}
                  className="mono"
                  style={{
                    marginTop: 18, width: "100%", background: "var(--paper-2)", borderRadius: 6, fontSize: 18,
                    padding: "12px 14px", border: `1.5px solid ${checked ? (correct ? "var(--pen)" : "var(--margin)") : "var(--box)"}`,
                  }}
                />
              </div>
            )}

            {step.type === "output" && (
              <div>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                <div style={{ marginTop: 12 }}><CodeBlock code={step.code} /></div>
                <input
                  value={num}
                  onChange={(e) => setNum(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && num.trim() && !checked) check(); }}
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  placeholder="Exact output"
                  disabled={checked}
                  className="mono"
                  style={{
                    marginTop: 14, width: "100%", background: "var(--paper-2)", borderRadius: 6, fontSize: 16,
                    padding: "12px 14px", border: `1.5px solid ${checked ? (correct ? "var(--pen)" : "var(--margin)") : "var(--box)"}`,
                  }}
                />
              </div>
            )}

            {step.type === "code" && (
              <div>
                <h2 style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.35, margin: "10px 0 0" }}>{step.prompt}</h2>
                <textarea
                  value={codeText}
                  onChange={(e) => setCodeText(e.target.value)}
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  disabled={checked}
                  className="mono"
                  style={{
                    marginTop: 14, width: "100%", minHeight: 160, background: "var(--paper-2)", borderRadius: 6,
                    fontSize: 13, lineHeight: 1.55, padding: "12px 14px", resize: "vertical",
                    border: `1.5px solid ${checked ? (correct ? "var(--pen)" : "var(--margin)") : "var(--ink)"}`,
                  }}
                />
                {revealN > 0 && step.solution && !checked && (
                  <div className="hintbox">
                    <p className="kicker" style={{ margin: "0 0 6px" }}>HINT · SOLUTION SO FAR</p>
                    <CodeBlock code={step.solution.split("\n").slice(0, revealN).join("\n")} />
                  </div>
                )}
                {testResults && (
                  <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                    {testResults.map((r, i) => (
                      <div key={i} className="mono" style={{ fontSize: 12, padding: "8px 10px", borderRadius: 6, overflowWrap: "anywhere", wordBreak: "break-word", background: "var(--paper-2)", border: `1.5px solid ${r.pass ? "var(--pen)" : "var(--margin)"}` }}>
                        <span style={{ color: r.pass ? "var(--pen)" : "var(--margin)", fontWeight: 600 }}>{r.pass ? "✓" : "✗"}</span>{" "}
                        {r.call} → {r.error ? r.error : JSON.stringify(r.got)}
                        {!r.pass && !r.error && <span style={{ color: "var(--pencil)" }}> (expected {JSON.stringify(r.expect)})</span>}
                      </div>
                    ))}
                  </div>
                )}
                {showSol && (
                  <div style={{ marginTop: 14 }}>
                    <p className="kicker" style={{ marginBottom: 6 }}>SOLUTION</p>
                    <CodeBlock code={step.solution} />
                  </div>
                )}
                {checked && (
                  <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 6, background: "var(--paper-2)", border: `1.5px solid ${correct ? "var(--pen)" : "var(--margin)"}` }}>
                    <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: correct ? "var(--pen)" : "var(--margin)" }}>
                      {correct ? "✓ ALL TESTS PASS" : "✗ SOLUTION SHOWN"}
                      {correct && <span className="hi" style={{ marginLeft: 8, padding: "1px 6px" }}>+{lastGain} XP</span>}
                    </p>
                    <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>{step.explain}</p>
                    {!correct && aiKey().trim() && (
                      <button className="ghost" style={{ marginTop: 10 }} onClick={askTutor} disabled={tutorBusy}>
                        {tutorBusy ? "TUTOR THINKING…" : "WHY DID I MISS THIS?"}
                      </button>
                    )}
                    {tutorNote && <p style={{ marginTop: 10, fontSize: 14, lineHeight: 1.55, fontStyle: "italic" }}>{tutorNote}</p>}
                  </div>
                )}
                {!checked ? (
                  <div>
                    <button onClick={runCode} disabled={!codeText.trim()} className="primary" style={{ marginTop: 18 }}>{codeText.trim() ? "Run tests" : "Write something first"}</button>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      {hintAvailable() && (
                        <button onClick={giveHint} className="ghost" style={{ flex: 1, padding: "10px 12px" }}>{hintLabel()} (−5 XP)</button>
                      )}
                      {attempts >= 2 && (
                        <button onClick={giveUp} className="ghost" style={{ flex: 1, padding: "10px 12px" }}>SHOW SOLUTION</button>
                      )}
                    </div>
                  </div>
                ) : (
                  <button onClick={advance} className="primary" style={{ marginTop: 18 }}>{idx + 1 >= lesson.steps.length ? "Finish" : "Continue"}</button>
                )}
              </div>
            )}

            {sharedControls && (
              <div>
                {hintText && !checked && <div className="hintbox">{hintText}</div>}
                {checked && !correct && !revealed && (
                  <div>
                    <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid var(--margin)" }}>
                      <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: "var(--margin)", margin: 0 }}>✗ NOT QUITE</p>
                      <p style={{ margin: "6px 0 0", fontSize: 14, lineHeight: 1.5 }}>
                        Have another look. A correct retry is still worth {Math.max(3, 15 - 5 * hintN - 5 * (retries + 1))} XP.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                      <button onClick={retryStep} className="primary" style={{ flex: 1 }}>Try again</button>
                      <button onClick={revealStep} className="ghost" style={{ padding: "10px 12px" }}>SHOW ANSWER</button>
                    </div>
                  </div>
                )}
                {checked && (correct || revealed) && (
                  <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 6, background: "var(--paper-2)", border: `1.5px solid ${correct ? "var(--pen)" : "var(--margin)"}` }}>
                    <p className="mono" style={{ fontSize: 13, fontWeight: 600, color: correct ? "var(--pen)" : "var(--margin)" }}>
                      {correct ? "✓ CORRECT" : "✗ NOT THIS TIME"}
                      {correct && <span className="hi" style={{ marginLeft: 8, padding: "1px 6px" }}>+{lastGain} XP</span>}
                    </p>
                    {!correct && step.type === "numeric" && <p style={{ marginTop: 6, fontSize: 14, fontWeight: 600 }}>Answer: {step.answer}</p>}
                    {!correct && step.type === "output" && <p className="mono" style={{ marginTop: 6, fontWeight: 600, fontSize: 13 }}>Output: {String(step.expect)}</p>}
                    {!correct && step.type === "order" && (
                      <div style={{ marginTop: 6 }}>
                        {step.items.map((it, i) => (
                          <p key={i} style={{ fontSize: 14, fontFamily: step.codeItems ? "var(--mono)" : "var(--sans)" }}>{i + 1}. {it}</p>
                        ))}
                      </div>
                    )}
                    <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>{step.explain}</p>
                    {!correct && aiKey().trim() && (
                      <button className="ghost" style={{ marginTop: 10 }} onClick={askTutor} disabled={tutorBusy}>
                        {tutorBusy ? "TUTOR THINKING…" : "WHY DID I MISS THIS?"}
                      </button>
                    )}
                    {tutorNote && <p style={{ marginTop: 10, fontSize: 14, lineHeight: 1.55, fontStyle: "italic" }}>{tutorNote}</p>}
                  </div>
                )}
                {!checked ? (
                  <div>
                    <button
                      onClick={check}
                      disabled={step.type === "mcq" ? sel === null : step.type === "order" ? orderSeq.length !== step.items.length : !num.trim()}
                      className="primary"
                      style={{ marginTop: 24 }}
                    >
                      Check
                    </button>
                    {hintAvailable() && (
                      <button onClick={giveHint} className="ghost" style={{ width: "100%", marginTop: 10, padding: "10px 12px" }}>{hintLabel()} (−5 XP)</button>
                    )}
                  </div>
                ) : (correct || revealed) ? (
                  <button onClick={advance} className="primary" style={{ marginTop: 24 }}>{idx + 1 >= lesson.steps.length ? "Finish" : "Continue"}</button>
                ) : null}
              </div>
            )}
          </div>
        )}

        {screen === "done" && (
          <div style={{ paddingTop: 90, textAlign: "center" }}>
            <p className="kicker">{lessonSource && lessonSource.review ? "REVIEW COMPLETE · DECK RESCHEDULED" : "LESSON COMPLETE"}</p>
            <h2 className="display" style={{ fontWeight: 700, fontSize: 48, letterSpacing: "-0.03em", margin: "12px 0 0" }}>
              <span className="hi">+{sXp} XP</span>
            </h2>
            <p className="mono" style={{ fontSize: 13, color: "var(--pencil)", marginTop: 14 }}>SCORE {sRight}/{sTotal}</p>
            {!(lessonSource && lessonSource.review) && sTotal - sRight > 0 && (
              <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", marginTop: 8, letterSpacing: ".06em" }}>
                {sTotal - sRight} MISS{sTotal - sRight > 1 ? "ES" : ""} ADDED TO SMART REVIEW · DUE TOMORROW
              </p>
            )}
            {lesson && sTotal > 0 && (
              <div style={{ marginTop: 26, textAlign: "left", maxWidth: 340, marginLeft: "auto", marginRight: "auto" }}>
                <p className="kicker">XP LEDGER</p>
                {lesson.steps.map((s, i) => {
                  if (!["mcq", "numeric", "order", "output", "code", "build", "write", "draft"].includes(s.type)) return null;
                  const m = marks[i];
                  const assists = hintMarks[i] || 0;
                  const label = (s.prompt || s.heading || s.type).slice(0, 36);
                  return (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px dashed var(--box)" }}>
                      <span style={{ fontSize: 13, lineHeight: 1.4 }}>{label}{(s.prompt || "").length > 36 ? "…" : ""}</span>
                      <span className="mono" style={{ fontSize: 11, whiteSpace: "nowrap", color: m === "right" ? "var(--pen)" : "var(--margin)" }}>
                        {m === "right" ? "+" + (stepGains[i] || 0) + " XP" : "✗ +0"}
                        {assists > 0 ? " · " + assists + " ASSIST" + (assists > 1 ? "S" : "") : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {todayXp >= prefs.goal && (
              <p className="mono" style={{ fontSize: 12, color: "var(--pen)", marginTop: 10 }}>★ DAILY GOAL HIT · {todayXp}/{prefs.goal}</p>
            )}
            <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 22 }}>
              <span className="pill">STREAK {learner.streak || 0}</span>
              <span className="pill">{learner.xp || 0} XP TOTAL</span>
            </div>
            <button
              className="primary"
              style={{ marginTop: 44 }}
              onClick={() => { setScreen(lessonSource && lessonSource.courseId !== undefined && lessonSource.via !== "quick" ? "course" : "home"); setLesson(null); }}
            >
              {lessonSource && lessonSource.courseId !== undefined && lessonSource.via !== "quick" ? "Back to course" : "New lesson"}
            </button>
          </div>
        )}

        {tab === "style" && screen === "home" && (
          <div>
            <p style={{ marginTop: 24, fontSize: 14, color: "var(--pencil)", lineHeight: 1.55 }}>
              Prexis adapts its brain to how you answer. This tab adapts its body to how you like to read.
            </p>

            <div style={{ marginTop: 20 }}>
              <p className="kicker">LOOK</p>
              <SkinPicker current={prefs.skin || document.documentElement.getAttribute("data-skin")} onPick={(id) => persistPrefs({ ...prefs, skin: id })} />
            </div>

            <div style={{ marginTop: 24 }}>
              <p className="kicker">TEXT SIZE</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                {[["s", "SMALL"], ["m", "REGULAR"], ["l", "LARGE"]].map(([v, name]) => (
                  <button key={v} className={"ghost" + (prefs.size === v ? " on" : "")} onClick={() => persistPrefs({ ...prefs, size: v })}>{name}</button>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 24 }}>
              <p className="kicker">PAGE WIDTH</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className={"ghost" + (!prefs.wide ? " on" : "")} onClick={() => persistPrefs({ ...prefs, wide: false })}>FOCUS</button>
                <button className={"ghost" + (prefs.wide ? " on" : "")} onClick={() => persistPrefs({ ...prefs, wide: true })}>WIDE</button>
              </div>
            </div>

            <div style={{ marginTop: 24 }}>
              <p className="kicker">HEADINGS</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className={"ghost" + (prefs.heads === "serif" ? " on" : "")} onClick={() => persistPrefs({ ...prefs, heads: "serif" })}>SERIF</button>
                <button className={"ghost" + (prefs.heads === "sans" ? " on" : "")} onClick={() => persistPrefs({ ...prefs, heads: "sans" })}>SANS</button>
              </div>
            </div>

            <div style={{ marginTop: 24 }}>
              <p className="kicker">FEEDBACK</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className={"ghost" + (prefs.sound ? " on" : "")} onClick={() => persistPrefs({ ...prefs, sound: !prefs.sound })}>SOUND {prefs.sound ? "ON" : "OFF"}</button>
                <button className={"ghost" + (prefs.haptics ? " on" : "")} onClick={() => persistPrefs({ ...prefs, haptics: !prefs.haptics })}>VIBRATION {prefs.haptics ? "ON" : "OFF"}</button>
              </div>
            </div>

            <div style={{ marginTop: 24 }}>
              <p className="kicker">DAILY GOAL</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                {[30, 60, 90].map((g) => (
                  <button key={g} className={"ghost" + (prefs.goal === g ? " on" : "")} onClick={() => persistPrefs({ ...prefs, goal: g })}>{g} XP</button>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 34 }}>
              <p className="kicker">PROFILES</p>
              <p style={{ marginTop: 8, fontSize: 13, color: "var(--pencil)", lineHeight: 1.5 }}>
                Sharing this device? Each profile keeps its own XP, streaks, courses and review deck. Switching is instant.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {profiles.profiles.map((p) => (
                  <button key={p.id} className={"ghost" + (p.id === profiles.activeId ? " on" : "")} onClick={() => switchProfile(p.id)}>
                    {p.name.toUpperCase()}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && newProfileName.trim()) { addProfile(newProfileName); setNewProfileName(""); } }}
                  placeholder="New profile name"
                  style={{ flex: 1, background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 6, padding: "8px 10px", fontSize: 14 }}
                />
                <button className="ghost" disabled={!newProfileName.trim()} onClick={() => { addProfile(newProfileName); setNewProfileName(""); }}>+ ADD</button>
              </div>
            </div>

            <div style={{ marginTop: 34 }}>
              <p className="kicker">BACKUP</p>
              <p style={{ marginTop: 8, fontSize: 13, color: "var(--pencil)", lineHeight: 1.5 }}>
                Progress lives only in this browser. Export a backup to move your XP, mastery, review deck and courses to another device. API keys are never included.
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className="ghost" onClick={doExport}>EXPORT BACKUP</button>
                <button className="ghost" onClick={doImport} disabled={!backupText.trim()}>IMPORT FROM TEXT BELOW</button>
              </div>
              <textarea
                className="mono"
                value={backupText}
                onChange={(e) => setBackupText(e.target.value)}
                placeholder="Export fills this box, copy it somewhere safe. To restore, paste a backup here and tap import."
                spellCheck={false} autoCapitalize="off" autoCorrect="off"
                style={{ marginTop: 10, width: "100%", minHeight: 72, fontSize: 11, lineHeight: 1.5, padding: "8px 10px", borderRadius: 6, background: "var(--paper-2)", border: "1.5px solid var(--box)", resize: "vertical" }}
              />
              {backupMsg && <p className="mono" style={{ marginTop: 6, fontSize: 11, color: "var(--pen)" }}>{backupMsg}</p>}
            </div>

            <div style={{ marginTop: 34 }}>
              <p className="kicker">DANGER</p>
              <button
                className="ghost"
                style={{ marginTop: 10, color: "var(--margin)", borderColor: "var(--margin)", padding: "10px 12px" }}
                onClick={() => {
                  if (!confirmReset) { setConfirmReset(true); return; }
                  persistLearner({ xp: 0, streak: 0, lastDay: null, history: [], courseProgress: {}, dayXp: null });
                  persistSkills({});
                  persistDeck([]);
                  setConfirmReset(false);
                }}
              >
                {confirmReset ? "SURE? THIS WIPES XP, MASTERY AND THE REVIEW DECK" : "RESET ALL PROGRESS"}
              </button>
              {confirmReset && (
                <span>
                  <button className="ghost" style={{ marginTop: 10, marginLeft: 8 }} onClick={() => setConfirmReset(false)}>CANCEL</button>
                  <button className="ghost" style={{ marginTop: 10, marginLeft: 8 }} onClick={() => { doExport(); }}>EXPORT FIRST</button>
                </span>
              )}
            </div>
          </div>
        )}

        {tab === "studio" && screen === "home" && (
          <div>
            <p style={{ marginTop: 24, fontSize: 14, color: "var(--pencil)", lineHeight: 1.55 }}>
              Your chosen AI engine writes real lessons on any subject, verified before they ship: generated code runs against its own tests, quiz answers get independently re-solved, and your mastery record shapes every prompt. Without a key, the local teacher covers the 49 library lessons fully, but custom subjects only get a generic practice shell, so a key is what unlocks truly new topics.
            </p>

            <div style={{ marginTop: 20 }}>
              <button className="ghost" onClick={() => setGuideOpen((o) => !o)} style={{ width: "100%", textAlign: "left", padding: "10px 12px" }}>
                {guideOpen ? "▾ " : "▸ "}HOW THE AI ENGINE WORKS
              </button>
              {guideOpen && (
                <div className="card" style={{ marginTop: 8, padding: "12px 14px", boxShadow: "none", fontSize: 13.5, lineHeight: 1.55 }}>
                  <p style={{ margin: 0 }}><b>Providers.</b> Claude (Anthropic) is the default. Opus 5 writes the strongest lessons, Sonnet 5 is faster and cheaper, Haiku 4.5 is the budget pick. Grok (xAI) is the alternative engine.</p>
                  <p style={{ margin: "10px 0 0" }}><b>Your key stays here.</b> It is saved only in this browser, sent only to the provider you chose, and never included in backups. Each visitor uses their own key.</p>
                  <p style={{ margin: "10px 0 0" }}><b>Cost.</b> A generated lesson is a few thousand tokens, typically under ten cents with Opus 5, a cent or two with Haiku 4.5. Answer-verification passes add a little more.</p>
                  <p style={{ margin: "10px 0 0" }}><b>Speed.</b> Expect roughly 10-30 seconds per lesson. Generate all works through lessons one at a time, and you can cancel between them.</p>
                  <p style={{ margin: "10px 0 0" }}><b>No key?</b> All 67 library lessons work fully offline. Custom subjects need a key to get real lessons instead of a generic practice shell.</p>
                </div>
              )}
            </div>

            <div style={{ marginTop: 20 }}>
              <p className="kicker">AI ENGINE</p>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className={"ghost" + (provider === "claude" ? " on" : "")} onClick={() => persistProvider("claude")}>CLAUDE · ANTHROPIC</button>
                <button className={"ghost" + (provider === "grok" ? " on" : "")} onClick={() => persistProvider("grok")}>GROK · XAI</button>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
                <input
                  className="field"
                  type={showKey ? "text" : "password"}
                  value={provider === "claude" ? claudeKey : apiKey}
                  onChange={(e) => (provider === "claude" ? persistClaudeKey(e.target.value) : persistKey(e.target.value))}
                  placeholder={provider === "claude" ? "sk-ant-…" : "xai-…"}
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  style={{ fontFamily: "var(--mono)", fontSize: 14, fontWeight: 500 }}
                />
                <button className="ghost" onClick={() => setShowKey((s) => !s)} type="button">{showKey ? "HIDE" : "SHOW"}</button>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                {(provider === "claude" ? CLAUDE_MODELS : MODELS).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => (provider === "claude" ? persistClaudeModel(m.id) : persistModel(m.id))}
                    className={"ghost" + ((provider === "claude" ? claudeModel : modelId) === m.id ? " on" : "")}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="mono" style={{ fontSize: 11, color: aiKey().trim() ? "var(--pen)" : "var(--pencil)", marginTop: 10 }}>
                {aiKey().trim()
                  ? "● " + ((provider === "claude" ? CLAUDE_MODELS.find((m) => m.id === claudeModel) : MODELS.find((m) => m.id === modelId)) || {}).label + (provider === "claude" ? " · api.anthropic.com" : " · api.x.ai")
                  : "○ No key, local teacher only"}
              </p>
              <p style={{ fontSize: 12, color: "var(--pencil)", lineHeight: 1.5, marginTop: 6 }}>
                {provider === "claude"
                  ? "Create a key at console.anthropic.com. It stays in this browser. Opus 5 writes the best lessons; Haiku 4.5 is the budget option."
                  : "Create a key at console.x.ai. It stays in this browser. Default model is grok-code-fast-1."}
              </p>
            </div>

            <div style={{ marginTop: 20 }}>
              <p className="kicker">SUBJECT</p>
              <input
                className="field"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") draftCourse(); }}
                placeholder="e.g. JavaScript fundamentals"
              />
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                {["Beginner", "Intermediate", "Advanced"].map((l) => (
                  <button key={l} onClick={() => setSLevel(l)} className={"ghost" + (sLevel === l ? " on" : "")}>{l.toUpperCase()}</button>
                ))}
              </div>
              <button onClick={draftCourse} disabled={drafting} className="primary" style={{ marginTop: 18 }}>{drafting ? "Drafting…" : "Draft course"}</button>
              {studioErr && <p style={{ marginTop: 10, fontSize: 13, color: "var(--margin)" }}>{studioErr}</p>}
            </div>

            <div style={{ marginTop: 30 }}>
              <p className="kicker">CONTENT LIBRARY</p>
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 12 }}>
                {library.courses.filter((c) => !c.master).map((c) => {
                  const p = lessonProgressOf(c);
                  const open = expandedId === c.id;
                  const busyCourse = genState && genState.courseId === c.id;
                  return (
                    <div key={c.id} className="card">
                      <button onClick={() => setExpandedId(open ? null : c.id)} style={{ width: "100%", textAlign: "left", background: "none", border: "none", padding: "13px 14px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span style={{ fontWeight: 800, fontSize: 15 }}>{c.title}</span>
                          <span className="mono" style={{ fontSize: 11, color: "var(--pencil)" }}>{open ? "−" : "+"}</span>
                        </div>
                        <p className="mono" style={{ fontSize: 11, color: "var(--pencil)", margin: "4px 0 0" }}>{c.level.toUpperCase()} · {p.ready}/{p.total} GENERATED · {p.done}/{p.total} COMPLETED</p>
                      </button>
                      {open && (
                        <div style={{ padding: "0 14px 14px" }}>
                          {editCourseId === c.id && (
                            <div style={{ marginTop: 4, marginBottom: 6 }}>
                              <p className="kicker" style={{ fontSize: 10 }}>COURSE TITLE</p>
                              <input className="field" style={{ fontSize: 15 }} value={c.title} onChange={(e) => renameCourse(c.id, e.target.value)} />
                            </div>
                          )}
                          {c.units.map((u, ui) => (
                            <div key={ui} style={{ marginTop: 8 }}>
                              <p className="kicker" style={{ fontSize: 10 }}>UNIT {ui + 1} · {u.title.toUpperCase()}</p>
                              {editCourseId === c.id && u.lessons.map((l, li) => (
                                <div key={"e" + li} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 0", borderBottom: "1px dashed var(--rule)" }}>
                                  <button className="ghost" style={{ padding: "3px 7px" }} aria-label="Move up" disabled={li === 0} onClick={() => moveLesson(c.id, ui, li, -1)}>↑</button>
                                  <button className="ghost" style={{ padding: "3px 7px" }} aria-label="Move down" disabled={li === u.lessons.length - 1} onClick={() => moveLesson(c.id, ui, li, 1)}>↓</button>
                                  <input
                                    value={l.title}
                                    onChange={(e) => renameLesson(c.id, ui, li, e.target.value)}
                                    style={{ flex: 1, background: "var(--paper-2)", border: "1.5px solid var(--box)", borderRadius: 4, padding: "6px 8px", fontSize: 13 }}
                                  />
                                  <span className="mono" style={{ fontSize: 9, color: "var(--pencil)" }}>{l.status === "ready" ? "GEN" : "TODO"}</span>
                                </div>
                              ))}
                              {editCourseId === c.id && (
                                <button className="ghost" style={{ marginTop: 8, fontSize: 10 }} onClick={() => addLessonTo(c.id, ui)}>+ ADD LESSON</button>
                              )}
                              {editCourseId !== c.id && u.lessons.map((l, li) => {
                                const key = c.id + ":" + ui + ":" + li;
                                const busy = genState && genState.courseId === c.id && genState.u === ui && genState.l === li;
                                const queued = genQueue.includes(key);
                                const failed = !!genErrors[key];
                                const running = !!genState || genQueue.length > 0;
                                return (
                                  <div key={li} style={{ padding: "8px 0", borderBottom: "1px dashed var(--rule)" }}>
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                    <span style={{ fontSize: 13.5, fontWeight: 500, flex: 1 }}>{l.title}</span>
                                    {busy ? (
                                      <span className="mono" style={{ fontSize: 10, color: "var(--pencil)", display: "flex", alignItems: "center", gap: 8 }}>
                                        {genState.phase === "writing" ? "WRITING…" : genState.phase === "retrying" ? "RETRYING…" : genState.phase === "verifying" ? "VERIFYING ANSWERS…" : "CHECKING…"}
                                        <button onClick={cancelGeneration} className="mono" style={{ background: "none", border: "none", padding: 0, color: "var(--margin)", fontSize: 10, fontWeight: 600 }}>CANCEL</button>
                                      </span>
                                    ) : queued ? (
                                      <span className="mono" style={{ fontSize: 10, color: "var(--pencil)" }}>QUEUED</span>
                                    ) : failed ? (
                                      <span className="mono" title={genErrors[key]} style={{ fontSize: 10, color: "var(--margin)" }}>✗ FAILED</span>
                                    ) : cancelledKey === key && l.status !== "ready" ? (
                                      <span className="mono" style={{ fontSize: 10, color: "var(--pencil)" }}>CANCELLED · NOT SAVED</span>
                                    ) : l.status === "ready" ? (
                                      <span className="mono" style={{ fontSize: 10, color: l.flagged ? "var(--margin)" : "var(--pen)" }}>{l.flagged ? l.flagged + " FLAG" : "✓ VERIFIED"}</span>
                                    ) : (
                                      <span className="mono" style={{ fontSize: 10, color: "var(--pencil)" }}>TODO</span>
                                    )}
                                    {!busy && !queued && (
                                      <button onClick={() => generateOne(c.id, ui, li)} disabled={running} className="ghost" style={{ opacity: running ? 0.4 : 1 }}>
                                        {failed ? "RETRY" : l.status === "ready" ? "REDO" : "GEN"}
                                      </button>
                                    )}
                                  </div>
                                  {failed && !busy && !queued && (
                                    <p className="mono" style={{ margin: "4px 0 0", fontSize: 10, color: "var(--margin)", lineHeight: 1.5 }}>
                                      {String(genErrors[key]).slice(0, 90)}
                                    </p>
                                  )}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                          {editCourseId === c.id && (
                            <button
                              className="ghost"
                              style={{ marginTop: 12, width: "100%", padding: "10px 12px", opacity: aiKey().trim() ? 1 : 0.5 }}
                              disabled={!aiKey().trim() || !!genState || genQueue.length > 0}
                              title={aiKey().trim() ? "Rewrites the lesson you scored lowest on" : "Needs an AI key"}
                              onClick={() => regenerateWeakest(c.id)}
                            >
                              REGENERATE MY WEAKEST LESSON{aiKey().trim() ? "" : " (NEEDS A KEY)"}
                            </button>
                          )}
                          {(busyCourse || genQueue.some((k) => k.startsWith(c.id + ":"))) && p.total > 0 && (
                            <div style={{ marginTop: 12 }}>
                              <p className="mono" style={{ fontSize: 10, color: "var(--pencil)", letterSpacing: ".08em", margin: 0 }}>
                                {p.ready}/{p.total} WRITTEN · {Math.round((p.ready / p.total) * 100)}% DONE
                                {busyCourse ? " · " + (genState.phase === "writing" ? "WRITING" : genState.phase === "retrying" ? "RETRYING" : genState.phase === "verifying" ? "VERIFYING" : "CHECKING") + " \u201c" + ((c.units[genState.u] || { lessons: [] }).lessons[genState.l] || { title: "" }).title + "\u201d" : ""}
                              </p>
                              <div className="bar" style={{ marginTop: 6 }}>
                                <i style={{ width: Math.round((p.ready / p.total) * 100) + "%", background: "var(--pen)" }} />
                              </div>
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                            <button className="ghost" style={{ padding: "10px 12px" }} onClick={() => setEditCourseId(editCourseId === c.id ? null : c.id)}>
                              {editCourseId === c.id ? "DONE" : "EDIT"}
                            </button>
                            {busyCourse || genQueue.length > 0 ? (
                              <button onClick={cancelGeneration} className="ghost" style={{ fontSize: 14, padding: "10px 12px", flex: 1, color: "var(--margin)", borderColor: "var(--margin)" }}>
                                Cancel · {genQueue.filter((k) => k.startsWith(c.id + ":")).length + (busyCourse ? 1 : 0)} left
                              </button>
                            ) : (
                              <button onClick={() => generateAll(c.id)} disabled={!!genState || genQueue.length > 0} className="primary" style={{ fontSize: 14, padding: "10px 12px", flex: 1 }}>
                                {Object.keys(genErrors).some((k) => k.startsWith(c.id + ":")) ? "Retry failed" : "Generate all"}
                              </button>
                            )}
                            <button
                              onClick={() => {
                                if (confirmDel === c.id) {
                                  const next = deep(libRef.current);
                                  next.courses = next.courses.filter((x) => x.id !== c.id);
                                  if (CONTENT.courses.some((cc) => cc.id === c.id)) {
                                    next.hiddenBuiltins = [...(next.hiddenBuiltins || []), c.id];
                                  }
                                  persistLib(next);
                                  setConfirmDel(null);
                                } else setConfirmDel(c.id);
                              }}
                              className="ghost"
                              style={{ color: "var(--margin)", borderColor: "var(--margin)", padding: "10px 12px" }}
                            >
                              {confirmDel === c.id ? "SURE?" : "DELETE"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<Prexis />);
