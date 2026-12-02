const { programmes, courses } = window.DATA;
const nameOf = (c) => (LANG === "da" && courses[c]?.nameDa) || courses[c]?.name;
// A programme's id is its name, prefixed with its level for bachelors, as BSc and BEng share some names.
for (const p of programmes) p.id = p.level === "MSc" ? p.name : `${p.level} ${p.name}`;
const EDUCATIONS = { MSc: "MSc (civilingeniør)", BSc: "BSc (civilbachelor)", BEng: "BEng (diplomingeniør)" };

// MSc: two main categories, each split into sub-groups; free electives and outside prerequisites sit below.
const MSC_LANES = [
  { kind: "innovation1", group: "Polytechnical foundation", title: "Innovation I" },
  { kind: "foundation", group: "Polytechnical foundation", title: "Sustainability" },
  { kind: "innovation", group: "Programme specific", title: "Innovation II" },
  { kind: "core", group: "Programme specific", title: "Core competences" },
  { kind: "specific", group: "Programme specific", title: "Programme electives" },
  { kind: "elective", group: "Free electives", title: "Free electives", note: "Any MSc course counts as an elective. Add one with the search above" },
  { kind: "outside", group: "Outside the programme", title: "Builds on", note: "Prerequisites from outside the programme" },
];
// Bachelors: each group is its own category. BEng plans list their courses by semester.
const BACHELOR_LANES = [
  { kind: "foundation", group: "Polytechnical foundation", title: "Polytechnical foundation" },
  { kind: "plan", group: "Study plan", title: "Study plan" },
  { kind: "specific", group: "Programme specific", title: "Programme specific" },
  { kind: "project", group: "Projects", title: "Projects" },
  { kind: "elective", group: "Electives", title: "Electives" },
  MSC_LANES.at(-1),
];
// DTU's teaching periods in calendar order: a 13-week period each semester plus 3-week periods
// in January, June, July and August.
const PERIODS = ["Autumn", "January", "Spring", "June", "July", "August"];
const PERIOD_ORDER = { Autumn: 0, January: 1, Spring: 2, June: 3, July: 4, August: 5 };

const $ = (id) => document.getElementById(id);
const els = {
  programme: $("programme"), search: $("search"), list: $("all-courses"), periods: $("periods"),
  outside: $("outside"), board: $("board"), scroller: $("scroller"), tip: $("tip"), spec: $("spec-link"),
  theme: $("theme"), focus: $("focus"), focusBody: $("focus-body"),
  mine: $("mine"), mineOpen: $("mine-open"), mineBody: $("mine-body"), mineOrder: $("mine-order"), mineTotal: $("mine-total"),
};

const saved = JSON.parse(localStorage.getItem("dtu-course-map") || "{}");
const state = {
  programme: programmes.some((p) => p.id === saved.programme)
    ? saved.programme
    : (programmes.find((p) => p.name.startsWith("Computer Science")) || programmes[0]).id,
  lastBy: saved.lastBy || {}, // education -> the programme last picked in it
  added: saved.added || {}, // programme name -> course codes added as electives
  status: saved.status || {}, // course code -> "done" | "taking" | "planned", shared across programmes
  term: saved.term || {}, // course code -> semester it is taken in, such as "E26" for Autumn 2026
  hover: null, // card under the pointer, for the D/T/P keys
  outside: saved.outside ?? true,
  browse: saved.browseBy || {}, // programme name -> { dept, level } listed under Free electives, once changed
  hideOff: saved.hideOff ?? false, // leave courses that miss a filter off the map instead of dimming them
  collapsed: saved.collapsed ?? false, // filters row of the bar hidden
  periods: new Set(),
  statuses: new Set(), // status filter; "none" stands for courses not marked
  topics: new Set(), // topic filter, by label
  myTopics: saved.myTopics || {}, // label -> comma-separated keywords added by the user
  spec: "", // specialization filter, by name; "" shows all
  focus: null, // course shown in the focus view
};
let graph = null; // { nodes: Map(code -> {kind, rule}), preds, succs }

const save = () => localStorage.setItem("dtu-course-map", JSON.stringify({
  programme: state.programme, added: state.added, outside: state.outside, status: state.status, term: state.term,
  myTopics: state.myTopics, hideOff: state.hideOff, browseBy: state.browse, lastBy: state.lastBy,
  collapsed: state.collapsed,
}));

// Closes a dialog after the exit transition its CSS runs on .closing; inert so clicks during the fade do nothing.
const shut = (d) => {
  if (!d.open || d.classList.contains("closing")) return;
  d.classList.add("closing");
  d.inert = true;
  Promise.race([
    Promise.allSettled(d.getAnimations({ subtree: true }).map((a) => a.finished)),
    new Promise((r) => setTimeout(r, 2000)), // closes anyway if an animation never finishes
  ]).then(() => {
    d.classList.remove("closing");
    d.inert = false;
    d.close();
  });
};

// The close and remove icon, drawn like the bar's other line icons.
const xIcon = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const periodsOf = (c) => (courses[c]?.period || "").split(" + ").filter((p) => p in PERIOD_ORDER);
const shortSlot = (s) => s.match(/\b[EF]\d[AB]?\b/)?.[0] || (s.startsWith("3-week") ? s.slice(7, 10) : s.startsWith("Special") ? "Special" : "");
const prereqs = (c) => [...(courses[c]?.pre || []), ...(courses[c]?.rec || [])];
const fmt = (n, digits = 1) => (n == null ? null : n.toFixed(digits));

const programme = () => programmes.find((p) => p.id === state.programme);
const lanesOf = (p) => (p.level === "MSc" ? MSC_LANES : BACHELOR_LANES);

function buildGraph() {
  const p = programme();
  // An MSc foundation block holds the Innovation I courses and the sustainability courses.
  const kindOf = (c, g) => (p.level === "MSc" && g.kind === "foundation" && /innovation/i.test(courses[c]?.name || "") ? "innovation1" : g.kind);
  const nodes = new Map(Object.entries(p.courses).map(([c, g]) => [c, { kind: kindOf(c, g), rule: g.rule }]));
  for (const c of state.added[p.id] || []) if (!nodes.has(c)) nodes.set(c, { kind: "elective", rule: t("Added by you"), added: true });
  if (state.outside) {
    for (const c of [...nodes.keys()]) {
      for (const q of prereqs(c)) if (courses[q] && !nodes.has(q)) nodes.set(q, { kind: "outside", rule: "" });
    }
  }
  // Courses listed from a department under Free electives; unlike added courses, their prerequisites aren't pulled in.
  // A course already on the map is skipped, and so is another version of it under a different code and the same name.
  const { dept, level } = browsing();
  if (dept) {
    const key = (c) => (courses[c]?.name || c).trim().toLowerCase();
    const onMap = new Set([...nodes.keys()].map(key));
    for (const [c, k] of Object.entries(courses)) {
      if (k.institute === dept && (!level || k.level === level) && !onMap.has(key(c))) nodes.set(c, { kind: "elective", rule: "" });
    }
  }
  const preds = new Map(), succs = new Map();
  for (const c of nodes.keys()) { preds.set(c, []); succs.set(c, []); }
  for (const c of nodes.keys()) {
    for (const q of prereqs(c)) {
      if (!nodes.has(q) || q === c) continue;
      preds.get(c).push(q);
      succs.get(q).push(c);
    }
  }
  // Depth = longest prerequisite chain inside the map; the guard breaks cycles.
  const depth = new Map(), visiting = new Set();
  const depthOf = (c) => {
    if (depth.has(c)) return depth.get(c);
    if (visiting.has(c)) return 0;
    visiting.add(c);
    const d = Math.max(-1, ...preds.get(c).map(depthOf)) + 1;
    visiting.delete(c);
    depth.set(c, d);
    return d;
  };
  for (const c of nodes.keys()) nodes.get(c).depth = depthOf(c);
  // Map columns follow prerequisite depth, except in BEng plans, which set each course's semester. There a plan
  // course sits in its semester and any other course in the first semester after everything it builds on.
  // The focus view keeps using depth, so a course's chain always reads left to right there.
  const sem = new Map();
  const semOf = (c) => {
    if (sem.has(c)) return sem.get(c);
    const n = nodes.get(c), fixed = n.kind === "plan" && /(\d+)\.\s*semester/i.exec(n.rule);
    sem.set(c, 1); // breaks cycles
    sem.set(c, fixed ? +fixed[1] : Math.max(0, ...preds.get(c).map(semOf)) + 1);
    return sem.get(c);
  };
  for (const [c, n] of nodes) n.col = p.level === "BEng" ? semOf(c) - 1 : n.depth;
  return { programme: p, nodes, preds, succs };
}


const lane = (kind) => lanesOf(programme()).find((l) => l.kind === kind);
const laneTitle = (kind) => t(kind === "outside" ? "Outside the programme" : lane(kind).title);
const fullTitle = (kind) => (lane(kind).group === lane(kind).title || kind === "outside" ? laneTitle(kind) : `${t(lane(kind).group)} · ${t(lane(kind).title)}`);

const STATUSES = { done: "Done", taking: "Taking", planned: "Planned" };
const nCourses = (n) => `${n} ${t(n === 1 ? "course" : "courses")}`;

// Semesters per DTU study rules: Autumn runs September to January, Spring runs February to August.
const TERMS = (() => {
  const y = new Date().getFullYear(), out = [];
  for (let a = y - 5; a <= y + 3; a++) {
    const yy = String(a % 100).padStart(2, "0");
    out.push([`F${yy}`, `Spring ${a} + June–August`], [`E${yy}`, `Autumn ${a} + January`]);
  }
  return out;
})();
const termLabel = (term) => vocab(TERMS.find(([v]) => v === term)?.[1] || "");

// The semester running today: September to January is Autumn (January counts with the Autumn before it),
// February to August is Spring.
function currentTerm(now = new Date()) {
  const m = now.getMonth() + 1, y = now.getFullYear();
  const yy = (n) => String(n % 100).padStart(2, "0");
  return m >= 9 ? `E${yy(y)}` : m === 1 ? `E${yy(y - 1)}` : `F${yy(y)}`;
}
console.assert(currentTerm(new Date(2026, 11, 1)) === "E26" && currentTerm(new Date(2027, 0, 15)) === "E26"
  && currentTerm(new Date(2027, 1, 2)) === "F27" && currentTerm(new Date(2027, 7, 20)) === "F27", "currentTerm");

// Can the course be taken in this semester? Autumn covers January, Spring covers June to August.
// Courses without a known study period fit anywhere.
function fits(c, t) {
  const ps = periodsOf(c);
  const ok = t[0] === "E" ? ["Autumn", "January"] : ["Spring", "June", "July", "August"];
  return !ps.length || ps.some((p) => ok.includes(p));
}

// Default semester: the current one if the course runs then, otherwise the nearest one it runs in,
// looking back for done courses and forward for the rest.
function defaultTerm(c, st) {
  const cur = TERMS.findIndex(([v]) => v === currentTerm()), step = st === "done" ? -1 : 1;
  for (let i = cur; i >= 0 && i < TERMS.length; i += step) if (fits(c, TERMS[i][0])) return TERMS[i][0];
  return currentTerm();
}

// Done courses sit in the current or an earlier semester; taking and planned in the current or a later one.
const allowedTerms = (st) => {
  const cur = TERMS.findIndex(([v]) => v === currentTerm());
  return st === "done" ? TERMS.slice(0, cur + 1) : TERMS.slice(cur);
};
const allowed = (st, t) => allowedTerms(st).some(([v]) => v === t);

// Saved marks with no semester, one outside their status's range, or one the course doesn't run in get a default.
for (const [c, st] of Object.entries(state.status)) {
  const t = state.term[c];
  if (!t || !allowed(st, t) || !fits(c, t)) state.term[c] = defaultTerm(c, st);
}

// Ctrl or Cmd marks done, Shift marks planned, both mark taking.
const shortcut = (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  return ctrl && e.shiftKey ? "taking" : ctrl ? "done" : e.shiftKey ? "planned" : null;
};

// Setting the status a course already has clears it.
function setStatus(code, st) {
  if (!st || state.status[code] === st) { delete state.status[code]; delete state.term[code]; }
  else {
    state.status[code] = st;
    if (!allowed(st, state.term[code])) state.term[code] = defaultTerm(code, st);
  }
  save();
  render();
  if (state.focus) openFocus(state.focus);
  if (els.mine.open) renderMine();
}

// "10 ECTS done · 5 taking" for a list of courses; empty when nothing is marked.
function progress(codes) {
  const sum = (st) => codes.filter((c) => state.status[c] === st).reduce((n, c) => n + (courses[c]?.ects || 0), 0);
  const parts = Object.keys(STATUSES).map((st) => [st, sum(st)]).filter(([, n]) => n);
  return parts.map(([st, n], i) => `${n}${i === 0 ? "\u00a0ECTS" : ""}\u00a0${t(STATUSES[st]).toLowerCase()}`).join(" · "); // wrap only between parts
}

function cardHtml(c, node, withGroup = false) {
  const k = courses[c] || {};
  const dots = periodsOf(c).map((p) => `<span class="dot ${p}" title="${vocab(p)}"><span class="sr">${vocab(p)}</span></span>`).join("");
  const slot = [...new Set((k.slots || []).map(shortSlot).filter(Boolean))].join(" ");
  const facts = [k.ects != null ? `${k.ects} ECTS` : "", k.rating != null ? t("rated {n}", { n: fmt(k.rating) }) : ""].filter(Boolean);
  const st = state.status[c];
  if (st) facts.push(`<span class="st">${t(STATUSES[st])}</span>`);
  // The remove button sits beside the open button, not inside it, as buttons must not nest.
  return `<div class="card" data-code="${c}"${st ? ` data-st="${st}"` : ""}><button class="open">
    <span class="top"><span class="code">${c}</span>${dots}<span class="slot">${esc(slot)}</span></span>
    <span class="name">${esc(nameOf(c) || t("Unknown course"))}</span>
    <span class="facts">${facts.map((f) => (f.startsWith("<") ? f : `<span>${f}</span>`)).join("")}</span>
    ${withGroup ? `<span class="kind">${laneTitle(node.kind)}</span>` : ""}</button>${
      node.added && !withGroup ? `<button class="remove" data-remove="${c}" aria-label="${t("Remove {c}", { c })}">${xIcon}</button>` : ""}
  </div>`;
}

const DEPTS = [...new Set(Object.values(courses).map((k) => k.institute).filter(Boolean))].sort();
// The department most of the programme's core and elective courses come from, or "" when it has none.
function homeDept(p) {
  const n = {};
  for (const [c, g] of Object.entries(p.courses)) {
    const d = courses[c]?.institute;
    if (d && ["core", "specific", "plan"].includes(g.kind)) n[d] = (n[d] || 0) + 1;
  }
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || "";
}
// What the programme lists under Free electives: the user's choice, or its own department's MSc courses.
function browsing() {
  const p = programme();
  const b = { dept: homeDept(p), level: p.level, ...state.browse[p.id] };
  if (!DEPTS.includes(b.dept)) b.dept = ""; // a saved department may since have been renamed
  return b;
}
const LEVELS = [...new Set(Object.values(courses).map((k) => k.level).filter(Boolean))].sort();
const option = (value, label, on) => `<option value="${esc(value)}"${on ? " selected" : ""}>${esc(label)}</option>`;
const browseHtml = ({ dept, level } = browsing()) => `<div class="browse">
  <label class="field"><span>${t("List courses from")}</span><select data-browse="dept">${option("", t("No department"), !dept)}${
    DEPTS.map((d) => option(d, d, d === dept)).join("")}</select></label>
  <label class="field"><span>${t("Level")}</span><select data-browse="level">${option("", t("All levels"), !level)}${
    LEVELS.map((l) => option(l, l, l === level)).join("")}</select></label>
</div>`;

const subCols = (n) => Math.min(4, Math.max(1, Math.ceil(n / 6)));
const byPeriod = (a, b) => (PERIOD_ORDER[periodsOf(a)[0]] ?? 9) - (PERIOD_ORDER[periodsOf(b)[0]] ?? 9) || a.localeCompare(b);

function render() {
  graph = buildGraph();
  const { nodes, programme } = graph;
  els.spec.href = programme.url;
  // With "Hide filtered out" on, courses that miss a filter are left off the map; empty columns go too.
  const shown = new Map([...nodes].filter(([c]) => !state.hideOff || !offFilter(c)));
  const depths = [...new Set([...shown.values()].map((n) => n.col))].sort((a, b) => a - b);
  const cols = depths.length;
  const lanes = lanesOf(programme).filter((l) => l.kind === "elective" || [...shown.values()].some((n) => n.kind === l.kind));
  // Cards per lane and depth; wide columns wrap into sub-columns so lanes stay short.
  const cells = lanes.map(() => Array.from({ length: cols }, () => []));
  for (const [c, n] of shown) {
    const li = lanes.findIndex((l) => l.kind === n.kind);
    if (li >= 0) cells[li][depths.indexOf(n.col)].push(c);
  }
  const sub = Array.from({ length: cols }, (_, d) => subCols(Math.max(...cells.map((r) => r[d].length))));

  const mine = progress(Object.keys(state.status));
  const n = Object.keys(state.status).length;
  els.mineOpen.innerHTML = `${t("My courses")}${n ? ` <span class="num">${n}</span>` : ""}`;
  let html = `<div class="colhead corner">${mine ? `<span class="mine">${mine}</span>` : ""}</div>`;
  const colName = (d) => (programme.level === "BEng" ? t("Semester {n}", { n: d + 1 }) : d === 0 ? t("No prerequisites") : t(d === 1 ? "{n} course before" : "{n} courses before", { n: d }));
  for (const d of depths) html += `<div class="colhead">${colName(d)}</div>`;
  lanes.forEach((l, li) => {
    const codes = cells[li].flat();
    if (l.group !== lanes[li - 1]?.group && l.group !== l.title && l.kind !== "outside") {
      const groupCodes = lanes.filter((x) => x.group === l.group).flatMap((x) => cells[lanes.indexOf(x)].flat());
      const count = groupCodes.length, done = progress(groupCodes);
      html += `<div class="grouphead"><div><h2>${t(l.group)}</h2><span class="meta">${nCourses(count)}${done ? ` · ${done}` : ""}</span></div></div>`;
    }
    const rules = [...new Set(codes.map((c) => nodes.get(c).rule).filter(Boolean))];
    const note = l.note ? t(l.note) : rules.length === 1 ? rules[0] : "";
    const solo = l.group === l.title || l.kind === "outside" ? " solo" : ""; // a lane that is its own category
    html += `<div class="lanehead${solo}"><h2>${t(l.title)}</h2><div class="meta">${nCourses(codes.length)}</div>${progress(codes) ? `<div class="meta">${progress(codes)}</div>` : ""}${note ? `<p>${esc(note)}</p>` : ""}${l.kind === "elective" ? browseHtml() : ""}</div>`;
    for (let d = 0; d < cols; d++) {
      const list = cells[li][d].sort(byPeriod);
      html += `<div class="cell${solo}" style="--sub:${sub[d]}">${list.map((c) => cardHtml(c, nodes.get(c))).join("")}</div>`;
    }
  });
  els.board.style.gridTemplateColumns = `256px repeat(${cols}, auto)`;
  els.board.innerHTML = html + `<svg class="edges" id="edges"></svg>`;
  applyFilters();
  requestAnimationFrame(drawEdges);
}

// Curved edges from the right of each prerequisite to the left of the course that needs it.
function paths(root, keep = () => true) {
  const base = root.getBoundingClientRect();
  const box = new Map([...root.querySelectorAll(".card")].map((e) => [e.dataset.code, e.getBoundingClientRect()]));
  let out = "";
  for (const [c, qs] of graph.preds) {
    const to = box.get(c);
    for (const q of qs) {
      const from = box.get(q);
      if (!from || !to || !keep(q, c)) continue;
      const x1 = from.right - base.left, y1 = from.top + from.height / 2 - base.top;
      const x2 = to.left - base.left, y2 = to.top + to.height / 2 - base.top;
      out += edgePath(q, c, curve([[x1, y1], [x2, y2]]), true);
    }
  }
  return out;
}

// Smooth curve through points, leaving and entering each point horizontally.
function curve(pts) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    const dx = Math.max(24, (x2 - x1) / 2);
    d += ` C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  }
  return d;
}

// A halo path under the line keeps it readable where it crosses cards.
const edgePath = (q, c, d, halo = false) => {
  const cls = courses[c].pre.includes(q) ? "" : "rec";
  return (halo ? `<path data-from="${q}" data-to="${c}" class="halo" d="${d}"/>` : "")
    + `<path data-from="${q}" data-to="${c}" class="line ${cls}" d="${d}"/>`;
};

function drawEdges() {
  const svg = $("edges");
  svg.setAttribute("width", els.board.scrollWidth);
  svg.setAttribute("height", els.board.scrollHeight);
  svg.innerHTML = paths(els.board);
  trace(state.traced);
}

function walk(start, next) {
  const seen = new Set([start]), stack = [start];
  while (stack.length) for (const n of next.get(stack.pop()) || []) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  return seen;
}

// A chain edge joins two ancestors or two descendants of the course.
const onChain = (up, down) => (f, t) => (up.has(f) && up.has(t)) || (down.has(f) && down.has(t));

function trace(code) {
  state.traced = code;
  els.board.classList.toggle("tracing", !!code);
  const up = code ? walk(code, graph.preds) : new Set();
  const down = code ? walk(code, graph.succs) : new Set();
  const chain = onChain(up, down);
  for (const e of els.board.querySelectorAll(".card")) {
    const c = e.dataset.code;
    e.classList.toggle("on", up.has(c) || down.has(c));
    e.classList.toggle("focus", c === code);
  }
  for (const p of els.board.querySelectorAll(".edges path")) p.classList.toggle("on", chain(p.dataset.from, p.dataset.to));
}

// Built-in topics: comma-separated keywords matched in course names and descriptions.
const TOPICS = {
  "AI & ML": "machine learning, deep learning, artificial intelligence, neural network, reinforcement learning, computer vision, natural language",
  "Data & statistics": "statistic, data science, data analysis, data mining, big data, bayesian, analytics",
  "Software": "software, programming, compiler, database, distributed system, operating system, algorithm",
  "Security": "security, cryptograph, privacy, cyber",
  "Robotics & control": "robot, control system, control theory, autonomous, drone, mechatronic",
  "Energy & climate": "energy, climate, renewable, wind turbine, solar, battery, fuel cell, carbon",
  "Health & bio": "biomedic, medical, health, clinical, disease, drug, protein, genom",
  "Business": "business, entrepreneur, management, economic, finance, supply chain, marketing",
  "Electronics": "electronic, circuit, signal processing, wireless, antenna, communication system, photonic",
  "Math & optimization": "optimization, optimisation, operations research, numerical, stochastic, linear algebra, differential equation",
};
const allTopics = () => ({ ...TOPICS, ...state.myTopics });
const count = (s, k) => s.split(k).length - 1;
// A keyword in the name, or two keyword hits in the description, which loads with details.js.
function onTopic(c, label) {
  const keys = allTopics()[label].toLowerCase().split(",").map((k) => k.trim()).filter(Boolean);
  const name = `${courses[c]?.name || ""} ${courses[c]?.nameDa || ""}`.toLowerCase();
  if (keys.some((k) => name.includes(k))) return true;
  const about = (window.DETAILS?.[c]?.about || "").toLowerCase();
  return keys.reduce((n, k) => n + count(about, k), 0) >= 2;
}

// A course misses the filters when it misses any active one; within one filter, any picked chip matches.
function offFilter(c) {
  const spec = graph.programme.specs.find((s) => s.name === state.spec);
  const offPeriod = state.periods.size > 0 && !periodsOf(c).some((p) => state.periods.has(p));
  const offStatus = state.statuses.size > 0 && !state.statuses.has(state.status[c] || "none");
  const offTopic = state.topics.size > 0 && ![...state.topics].some((t) => onTopic(c, t));
  const offSpec = !!spec && !spec.courses.includes(c);
  return offPeriod || offStatus || offTopic || offSpec;
}

// Dim cards that miss the filters.
function applyFilters() {
  for (const e of document.querySelectorAll(".card")) e.classList.toggle("off", offFilter(e.dataset.code));
}
// After a filter changes: hidden courses need a new layout, dimmed ones only new classes.
const refilter = () => (state.hideOff ? render() : applyFilters());

function tipHtml(c) {
  const k = courses[c] || {}, node = graph.nodes.get(c);
  const row = (label, value) => `<dt>${t(label)}</dt><dd>${value ?? t("No data")}</dd>`;
  const score = (v) => (v == null ? null : `<span class="num">${v.toFixed(2)}</span> / 5`);
  const hint = t(c === state.focus ? "Click again or press Esc to close" : "Click to focus");
  return `<h3>${esc(nameOf(c) || t("Unknown course"))}</h3>
    <div class="sub">${c} · ${k.ects ?? "?"} ECTS${k.level ? ` · ${k.level}` : ""}${k.language ? ` · ${esc(vocab(k.language))}` : ""}</div>
    <dl>
      ${state.status[c] ? row("Status", t(STATUSES[state.status[c]])) : ""}
      ${row("Semester", k.period ? esc(vocab(k.period)) : null)}
      ${row("Time slot", k.slots?.length ? k.slots.map((s) => esc(vocab(s))).join("<br>") : null)}
      ${row("Rating", k.rating == null ? null : `${score(k.rating)} · <span class="num">${k.votes.toLocaleString(LANG)}</span> ${t("votes")}`)}
      ${row("Learning", score(k.learning))}
      ${row("Workload", k.workload == null ? null : `${score(k.workload)}, ${t("higher is heavier")}`)}
      ${row("Avg grade", k.grade == null ? null : `<span class="num">${fmt(k.grade)}</span>`)}
      ${row("Failed", k.failed == null ? null : `<span class="num">${fmt(k.failed)}</span> %`)}
      ${k.exam ? row("Exam", esc(vocab(k.exam))) : ""}
    </dl>
    ${node.rule ? `<p class="group">${esc(node.rule)}</p>` : ""}
    <div class="hint">${hint}</div>`;
}

function showTip(card) {
  els.tip.innerHTML = tipHtml(card.dataset.code);
  els.tip.hidden = false;
  const r = card.getBoundingClientRect(), t = els.tip.getBoundingClientRect();
  let x = r.right + 8;
  if (x + t.width > innerWidth - 8) x = r.left - t.width - 8;
  els.tip.style.left = `${Math.max(8, x)}px`;
  els.tip.style.top = `${Math.max(8, Math.min(r.top, innerHeight - t.height - 8))}px`;
}

function hideTip() {
  els.tip.hidden = true;
  if (!state.focus) trace(null);
}

// Focus view: the course in the middle, what it builds on to the left, what it leads to on the right.
const F = { colGap: 64, gap: 12, laneGap: 4, lane: 8, top: 28 }; // lane: height reserved for a line passing a column

// Long course texts and contacts live in details.js, loaded the first time someone opens one of their tabs.
// The Danish texts sit in details.da.js, loaded only in Danish, where they replace the English ones they cover.
let tab = "map";
const scripts = {};
const loadScript = (src) => (scripts[src] ??= new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = src;
  s.onload = ok;
  s.onerror = () => { delete scripts[src]; s.remove(); fail(); }; // allow a retry on the next open
  document.head.append(s);
}));
const loadDetails = () => loadScript("details.js");
const loadTexts = () => Promise.all([loadDetails(), LANG === "da" && loadScript("details.da.js")]);

const part = (label, text) => (text ? `<h3>${t(label)}</h3><p>${esc(text)}</p>` : "");
const person = (p) => `<div class="person">
  ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<div class="nophoto"></div>`}
  <div>
    <h3>${esc(p.name)}</h3>${(p.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}
    ${p.email ? `<p><a class="link" href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>` : ""}
    ${p.phone ? `<p>${t("Phone")} <span class="num">${esc(p.phone)}</span></p>` : ""}
  </div>
</div>`;
const PANELS = {
  details: (d) => `${part("Description", d.about)}${part("Learning objectives", d.goals)}${part("Content", d.content)}`,
  staff: (d) => (d.staff?.length ? d.staff.map(person).join("") : `<p class="fempty">${t("No responsibles listed")}</p>`),
};

function fillTab(name, code) {
  const body = $(`f${name}`);
  if (!window.DETAILS || (LANG === "da" && !window.DETAILS_DA)) body.innerHTML = `<p class="fempty">${t("Loading…")}</p>`;
  return loadTexts().then(() => {
    const d = window.DETAILS[code] && { ...window.DETAILS[code], ...window.DETAILS_DA?.[code] };
    body.innerHTML = d ? PANELS[name](d) : `<p class="fempty">${t("No details for this course")}</p>`;
  }, () => { body.innerHTML = `<p class="fempty">${t("Could not load course details")}</p>`; });
}

function openFocus(code) {
  state.focus = code;
  const up = walk(code, graph.preds), down = walk(code, graph.succs);
  const chain = [...new Set([...up, ...down])];
  const k = courses[code];
  els.focusBody.innerHTML = `
    <header class="fbar">
      <div><div class="fcode">${code} · ${fullTitle(graph.nodes.get(code).kind)}</div><h2>${esc(nameOf(code))}</h2></div>
      <div class="chips" role="group" aria-label="${t("My status")}">${Object.entries(STATUSES).map(([st, label]) =>
        `<button class="chip" data-status="${st}" aria-pressed="${state.status[code] === st}">${t(label)}</button>`).join("")}</div>
      <button class="row-remove fclose" data-close aria-label="${t("Close")}">${xIcon}</button>
    </header>
    <div class="ftabs">
      <div role="tablist" aria-label="${t("Course view")}">
        <button role="tab" id="tab-map" data-tab="map" aria-controls="fmap">${t("Map")}</button>
        <button role="tab" id="tab-details" data-tab="details" aria-controls="fdetails">${t("Course details")}</button>
        <button role="tab" id="tab-staff" data-tab="staff" aria-controls="fstaff">${t("Responsibles")}</button>
      </div>
      ${[[k.home, t("Home page")], [`https://kurser.dtu.dk/course/${code}${LANG === "da" ? "?lang=da-DK" : ""}`, "kurser.dtu.dk"]].filter(([url]) => url).map(([url, label]) =>
        `<a href="${esc(url)}" target="_blank" rel="noopener">${label} <span aria-hidden="true">↗</span><span class="sr">${t("(opens in a new tab)")}</span></a>`).join("")}
    </div>
    <div role="tabpanel" id="fmap" aria-labelledby="tab-map">
      ${chain.length === 1 ? `<p class="fempty">${t("No prerequisites or follow-up courses on this map")}</p>` : ""}
      <div class="fgraph" id="fgraph">${chain.map((c) => cardHtml(c, graph.nodes.get(c), true)).join("")}<svg class="edges"></svg></div>
    </div>
    <div role="tabpanel" class="finfo" id="fdetails" aria-labelledby="tab-details"></div>
    <div role="tabpanel" class="fstaff" id="fstaff" aria-labelledby="tab-staff"></div>`;
  els.tip.hidden = true;
  if (!els.focus.open) {
    els.focus.append(els.tip); // the tooltip must sit in the dialog to appear above it
    els.focus.showModal();
  }
  applyFilters();
  const g = $("fgraph");
  layoutFocus(g, code, chain, onChain(up, down), up);
  g.querySelector(`.card[data-code="${code}"]`).classList.add("focus");
  const selected = g.querySelector(`.card[data-code="${code}"]`);
  selected.querySelector(".open").focus({ preventScroll: true });
  selected.scrollIntoView({ block: "center", inline: "center" });
  els.board.querySelector(`.card[data-code="${code}"]`)?.scrollIntoView({ block: "center", inline: "center" });
  showTab(tab); // after the layout, which needs the map visible to measure cards
}

function showTab(name) {
  tab = name;
  for (const t of els.focusBody.querySelectorAll("[role=tab]")) {
    const on = t.dataset.tab === name;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
  }
  if (name !== "map") { $(`tab-${name}`).focus({ preventScroll: true }); return fillTab(name, state.focus); }
}

// Switch tabs and ease the panel from its old size to the new one.
async function switchTab(name) {
  const p = els.focusBody, a = p.getBoundingClientRect();
  await showTab(name);
  const b = p.getBoundingClientRect();
  if ((a.width === b.width && a.height === b.height) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  p.animate([
    { width: `${a.width}px`, height: `${a.height}px`, overflow: "hidden" },
    { width: `${b.width}px`, height: `${b.height}px`, overflow: "hidden" },
  ], { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" });
}

// Layered layout: a line that skips columns gets a reserved lane in every column it crosses,
// placed between cards, so it never runs behind one. Barycentre sweeps reduce crossings.
function layoutFocus(g, code, chain, keep, up) {
  const inChain = new Set(chain);
  const depths = [...new Set(chain.map((c) => graph.nodes.get(c).depth))].sort((a, b) => a - b);
  const layerOf = (c) => depths.indexOf(graph.nodes.get(c).depth);
  const layers = depths.map(() => []);
  for (const c of chain.toSorted(byPeriod)) layers[layerOf(c)].push(c);

  const edges = [], nbr = new Map(chain.map((c) => [c, { prev: [], next: [] }]));
  for (const c of chain) {
    for (const q of graph.preds.get(c)) {
      if (!inChain.has(q) || !keep(q, c)) continue;
      // Lines share a lane with others from the same course (right side) or into the same course
      // (left side), so a fan-out reads as one trunk with branches.
      const owner = up.has(c) ? `<${c}` : `>${q}`;
      const route = [q];
      for (let l = layerOf(q) + 1; l < layerOf(c); l++) {
        const v = `${owner}@${l}`;
        if (!nbr.has(v)) { layers[l].push(v); nbr.set(v, { prev: [], next: [] }); }
        route.push(v);
      }
      route.push(c);
      for (let i = 1; i < route.length; i++) {
        const a = nbr.get(route[i - 1]), b = nbr.get(route[i]);
        if (!b.prev.includes(route[i - 1])) b.prev.push(route[i - 1]);
        if (!a.next.includes(route[i])) a.next.push(route[i]);
      }
      edges.push({ q, c, route });
    }
  }

  const pos = new Map();
  const index = () => layers.forEach((layer) => layer.forEach((n, i) => pos.set(n, i)));
  const sweep = (l, side) => {
    const bary = (n) => {
      const ns = nbr.get(n)[side];
      return ns.length ? ns.reduce((s, m) => s + pos.get(m), 0) / ns.length : pos.get(n);
    };
    layers[l].sort((a, b) => bary(a) - bary(b));
    layers[l].forEach((n, i) => pos.set(n, i));
  };
  index();
  for (let it = 0; it < 6; it++) {
    for (let l = 1; l < layers.length; l++) sweep(l, "prev");
    for (let l = layers.length - 2; l >= 0; l--) sweep(l, "next");
  }

  // Place cards; lanes take a thin slot in the column's stack.
  const cardW = g.querySelector(".card").offsetWidth;
  const h = (n) => (inChain.has(n) ? g.querySelector(`.card[data-code="${n}"]`).offsetHeight : F.lane);
  const gapAfter = (layer, i) => (i === layer.length - 1 ? 0 : inChain.has(layer[i]) || inChain.has(layer[i + 1]) ? F.gap : F.laneGap);
  const colH = layers.map((layer) => layer.reduce((s, n, i) => s + h(n) + gapAfter(layer, i), 0));
  const maxH = Math.max(...colH);
  const box = new Map();
  layers.forEach((layer, l) => {
    let y = F.top + (maxH - colH[l]) / 2;
    const x = l * (cardW + F.colGap);
    layer.forEach((n, i) => {
      box.set(n, { x, y, h: h(n) });
      if (inChain.has(n)) Object.assign(g.querySelector(`.card[data-code="${n}"]`).style, { left: `${x}px`, top: `${y}px` });
      y += h(n) + gapAfter(layer, i);
    });
  });
  const width = layers.length * cardW + (layers.length - 1) * F.colGap;
  Object.assign(g.style, { width: `${width}px`, height: `${F.top + maxH}px` });

  // Column labels.
  const mid = layerOf(code);
  g.insertAdjacentHTML("afterbegin", [[0, "Builds on"], [mid, "Selected"], [mid + 1, "Leads to"]]
    .filter(([l], i) => l < layers.length && (i === 1 || l !== mid))
    .map(([l, label]) => `<div class="fhead" style="left:${l * (cardW + F.colGap)}px">${t(label)}</div>`).join(""));

  // Spread line ends along each card's side, ordered by where the line comes from.
  const centre = (n) => box.get(n).y + box.get(n).h / 2;
  const ports = (n, others) => {
    const b = box.get(n), sorted = others.toSorted((a, c) => centre(a) - centre(c));
    return new Map(sorted.map((o, i) => [o, b.y + b.h * (0.3 + (0.4 * (i + 1)) / (sorted.length + 1))]));
  };
  const outPorts = new Map(chain.map((c) => [c, ports(c, nbr.get(c).next)]));
  const inPorts = new Map(chain.map((c) => [c, ports(c, nbr.get(c).prev)]));

  let svg = "";
  for (const { q, c, route } of edges) {
    const pts = [[box.get(q).x + cardW, outPorts.get(q).get(route[1])]];
    for (const v of route.slice(1, -1)) {
      const b = box.get(v), y = b.y + F.lane / 2;
      pts.push([b.x, y], [b.x + cardW, y]);
    }
    pts.push([box.get(c).x, inPorts.get(c).get(route[route.length - 2])]);
    svg += edgePath(q, c, curve(pts));
  }
  const s = g.querySelector(".edges");
  s.setAttribute("width", width);
  s.setAttribute("height", F.top + maxH);
  s.innerHTML = svg;
}

els.focus.addEventListener("close", () => {
  state.focus = null;
  document.body.append(els.tip);
  els.tip.hidden = true;
  trace(null);
});
els.focus.addEventListener("click", (e) => {
  const pick = e.target.closest("[data-tab]");
  if (pick) return switchTab(pick.dataset.tab);
  const set = e.target.closest("[data-status]");
  if (set) return setStatus(state.focus, set.dataset.status);
  const card = e.target.closest(".card");
  if (card && shortcut(e)) return setStatus(card.dataset.code, shortcut(e));
  if (card) return card.dataset.code === state.focus ? shut(els.focus) : openFocus(card.dataset.code);
  if (e.target.closest("[data-close]") || !e.target.closest(".fpanel")) shut(els.focus);
});
// Hovering a card in the focus view lights its own lines and fades the rest.
const light = (code) => {
  const g = $("fgraph");
  if (!g) return;
  g.classList.toggle("hot", !!code);
  for (const p of g.querySelectorAll(".edges path")) p.classList.toggle("lit", p.dataset.from === code || p.dataset.to === code);
};
els.focus.addEventListener("mouseover", (e) => {
  const c = e.target.closest(".card");
  if (c) { state.hover = c.dataset.code; showTip(c); light(c.dataset.code); }
});
els.focus.addEventListener("mouseout", (e) => {
  if (e.target.closest(".card") && !e.relatedTarget?.closest?.(".card")) { state.hover = null; els.tip.hidden = true; light(null); }
});
els.focus.addEventListener("keydown", (e) => {
  // Arrow keys move between the tabs, as in the ARIA tabs pattern.
  if (e.target.matches("[role=tab]") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    const names = [...els.focusBody.querySelectorAll("[role=tab]")].map((t) => t.dataset.tab);
    switchTab(names[(names.indexOf(tab) + (e.key === "ArrowRight" ? 1 : -1) + names.length) % names.length]);
    $(`tab-${tab}`).focus(); // showTab sets tab synchronously
  }
});
$("focus-scroll").addEventListener("scroll", () => { els.tip.hidden = true; }, { passive: true });

// Theme: follows the system setting until the button picks light or dark, which is then saved.
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme || (systemDark.matches ? "dark" : "light")) === "dark";
const showTheme = () => els.theme.setAttribute("aria-pressed", isDark());
showTheme();
systemDark.addEventListener("change", showTheme);
els.theme.addEventListener("click", () => {
  const theme = isDark() ? "light" : "dark";
  // Picking the system's own theme drops the override, so the page follows the system again.
  if (theme === (systemDark.matches ? "dark" : "light")) {
    localStorage.removeItem("dtu-course-map-theme");
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem("dtu-course-map-theme", theme);
    document.documentElement.dataset.theme = theme;
  }
  showTheme();
});

// Language: shows the one in use, from the browser until one is picked. Switching saves it and reloads the page.
els.lang = $("lang");
els.lang.value = LANG;
els.lang.addEventListener("change", () => {
  localStorage.setItem("dtu-course-map-lang", els.lang.value);
  location.reload();
});

// About: the legend, shortcuts and sources. Closes on its close button or a click outside the panel.
els.about = $("about");
$("about-open").addEventListener("click", () => els.about.showModal());
els.about.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]") || !e.target.closest(".fpanel")) shut(els.about);
});
// Esc animates the close too. The browser may skip cancel's preventDefault and close at once, which is fine.
for (const d of [els.focus, els.about, els.mine]) d.addEventListener("cancel", (e) => { e.preventDefault(); shut(d); });

// Board events
// Education picks the level; Programme lists that level's programmes and remembers the last one picked.
els.education = $("education");
els.education.innerHTML = Object.entries(EDUCATIONS).filter(([l]) => programmes.some((p) => p.level === l))
  .map(([l, label]) => `<option value="${l}">${t(label)}</option>`).join("");
function renderProgrammes() {
  const level = programme().level;
  els.education.value = level;
  els.programme.innerHTML = programmes.filter((p) => p.level === level)
    .sort((a, b) => a.name.localeCompare(b.name, "da")) // Danish order, as bachelor names are Danish
    .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  els.programme.value = state.programme;
}
renderProgrammes();
function pickProgramme(id) {
  state.programme = id;
  state.lastBy[programme().level] = id;
  els.tip.hidden = true;
  save();
  renderSpecs();
  render();
}
els.programme.addEventListener("change", () => pickProgramme(els.programme.value));
els.education.addEventListener("change", () => {
  const level = els.education.value;
  const last = programmes.find((p) => p.id === state.lastBy[level] && p.level === level);
  pickProgramme((last || programmes.find((p) => p.level === level)).id);
  renderProgrammes();
});

// Put a course on the current map as a free elective, so it can be shown and focused.
const addElective = (code) => {
  (state.added[state.programme] ||= []).push(code);
  save();
  render();
};

els.list.innerHTML = Object.entries(courses).filter(([, k]) => k.name)
  .map(([c]) => `<option value="${c} ${esc(nameOf(c))}">`).join("");
els.search.addEventListener("keydown", (e) => { if (e.key === "Escape") els.search.blur(); });
els.search.addEventListener("change", () => {
  const code = els.search.value.trim().slice(0, 5).toUpperCase();
  if (!courses[code]) return;
  els.search.value = "";
  if (!graph.nodes.has(code) || graph.nodes.get(code).kind === "outside") addElective(code);
  requestAnimationFrame(() => openFocus(code));
});

els.periods.innerHTML = PERIODS.map((p) =>
  `<button class="chip" data-period="${p}" aria-pressed="false"><span class="dot ${p}"></span>${vocab(p)}</button>`).join("");
els.periods.addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const p = b.dataset.period;
  state.periods.has(p) ? state.periods.delete(p) : state.periods.add(p);
  b.setAttribute("aria-pressed", state.periods.has(p));
  refilter();
});

els.statuses = $("statuses");
els.statuses.innerHTML = [...Object.entries(STATUSES), ["none", "Not marked"]].map(([st, label]) =>
  `<button class="chip" data-filter-status="${st}" aria-pressed="false"><span class="swatch ${st}"></span>${t(label)}</button>`).join("");
els.statuses.addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const st = b.dataset.filterStatus;
  state.statuses.has(st) ? state.statuses.delete(st) : state.statuses.add(st);
  b.setAttribute("aria-pressed", state.statuses.has(st));
  refilter();
});

function renderTopics() {
  els.topics.innerHTML = Object.keys(allTopics()).map((label) => {
    const mine = label in state.myTopics;
    return `<button class="chip${mine ? " mine" : ""}" data-topic="${esc(label)}" aria-pressed="${state.topics.has(label)}"${mine ? ' aria-keyshortcuts="Delete Backspace"' : ""} title="${esc(allTopics()[label])}">${esc(mine ? label : t(label))}${
      mine ? `<span class="x" data-drop-topic aria-hidden="true">${xIcon}</span>` : ""}</button>`;
  }).join("") + `<input class="topic-add" id="topic-add" placeholder="${t("Add topic: keywords")}" aria-label="${t("Add a topic, keywords separated by commas")}">`;
}
els.topics = $("topics");
renderTopics();
els.topics.addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const t = b.dataset.topic;
  if (e.target.closest("[data-drop-topic]")) {
    delete state.myTopics[t];
    state.topics.delete(t);
    save();
    renderTopics();
    return refilter();
  }
  state.topics.has(t) ? state.topics.delete(t) : state.topics.add(t);
  b.setAttribute("aria-pressed", state.topics.has(t));
  refilter();
  if (state.topics.size) loadDetails().then(refilter, () => {}); // descriptions sharpen the match; names work meanwhile
});
// Delete on a focused custom topic removes it, for keyboard users.
els.topics.addEventListener("keydown", (e) => {
  const b = e.target.closest(".chip.mine");
  if (b && (e.key === "Delete" || e.key === "Backspace")) b.querySelector("[data-drop-topic]").click();
  if (e.target.id !== "topic-add" || e.key !== "Enter") return;
  const keys = e.target.value.trim();
  if (!keys) return;
  const label = keys.split(",")[0].trim().slice(0, 24);
  state.myTopics[label] = keys;
  state.topics.add(label);
  save();
  renderTopics();
  $("topic-add").focus();
  refilter();
  loadDetails().then(refilter, () => {});
});

// Specializations are suggested course sets within the programme; the list changes with the programme.
els.specSel = $("spec");
function renderSpecs() {
  const specs = programme().specs;
  state.spec = "";
  els.specSel.disabled = !specs.length;
  els.specSel.innerHTML = specs.length
    ? `<option value="">${t("All courses")}</option>` + specs.map((s) => `<option>${esc(s.name)}</option>`).join("")
    : `<option value="">${t("No specializations")}</option>`;
}
renderSpecs();
els.specSel.addEventListener("change", () => { state.spec = els.specSel.value; refilter(); });

els.outside.checked = state.outside;
els.outside.addEventListener("change", () => { state.outside = els.outside.checked; save(); render(); });
els.hideOff = $("hide-off");
els.hideOff.checked = state.hideOff;
els.hideOff.addEventListener("change", () => { state.hideOff = els.hideOff.checked; save(); render(); });

// Collapse: hides the filters row so the bar keeps only its top row; the filters still apply.
els.collapse = $("collapse");
const showCollapsed = () => {
  $("filters").hidden = state.collapsed;
  els.collapse.setAttribute("aria-expanded", !state.collapsed);
};
showCollapsed();
const toggleCollapsed = () => { state.collapsed = !state.collapsed; save(); showCollapsed(); };
// Animated with a view transition where the browser has one; otherwise the bar just snaps.
els.collapse.addEventListener("click", () => document.startViewTransition?.(toggleCollapsed) ?? toggleCollapsed());

els.board.addEventListener("mouseover", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  state.hover = card.dataset.code;
  showTip(card);
  trace(card.dataset.code);
});
els.board.addEventListener("mouseout", (e) => {
  if (e.target.closest(".card") && !e.relatedTarget?.closest?.(".card")) { state.hover = null; hideTip(); }
});
els.board.addEventListener("focusin", (e) => {
  const card = e.target.closest(".card");
  if (card && !state.focus) { showTip(card); trace(card.dataset.code); }
});
els.board.addEventListener("click", (e) => {
  const remove = e.target.closest("[data-remove]");
  if (remove) {
    const list = state.added[state.programme] || [];
    state.added[state.programme] = list.filter((c) => c !== remove.dataset.remove);
    els.tip.hidden = true;
    save();
    render();
    return;
  }
  const card = e.target.closest(".card");
  if (card && shortcut(e)) setStatus(card.dataset.code, shortcut(e));
  else if (card) openFocus(card.dataset.code);
});
els.board.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-browse]");
  if (!sel) return;
  state.browse[state.programme] = { ...browsing(), [sel.dataset.browse]: sel.value };
  save();
  render();
  els.board.querySelector(`[data-browse="${sel.dataset.browse}"]`).focus(); // the re-render replaced it
});
els.scroller.addEventListener("scroll", () => { els.tip.hidden = true; }, { passive: true });
// D, T and P mark the hovered or keyboard-focused course as done, taking or planned.
document.addEventListener("keydown", (e) => {
  const st = { d: "done", t: "taking", p: "planned" }[e.key.toLowerCase()];
  if (!st || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, select, textarea, dialog.sheet")) return;
  const code = document.activeElement?.closest?.(".card")?.dataset.code || state.hover;
  if (code) setStatus(code, st);
});
// Ctrl+M toggles My courses. Ctrl+K toggles focus on search, first closing any open dialog, since it would block the search box.
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "m") {
    e.preventDefault();
    if (els.mine.open) shut(els.mine);
    else { renderMine(); els.mine.showModal(); }
  } else if (key === "k") {
    e.preventDefault();
    if (document.activeElement === els.search) return els.search.blur();
    for (const d of [els.focus, els.about, els.mine]) if (d.open) d.close();
    els.search.focus();
  }
});

// My courses: every marked course, grouped and ordered by semester, study period or status.
const termIndex = (c) => { const i = TERMS.findIndex(([v]) => v === state.term[c]); return i < 0 ? 1e6 : i; };
const periodIndex = (c) => PERIOD_ORDER[periodsOf(c)[0]] ?? 9;
const ORDERS = {
  term: { key: (c) => [termIndex(c), periodIndex(c)], group: (c) => termLabel(state.term[c]) || t("No semester set") },
  period: { key: (c) => [periodIndex(c), termIndex(c)], group: (c) => vocab(periodsOf(c)[0]) || t("No study period") },
  status: { key: (c) => [Object.keys(STATUSES).indexOf(state.status[c]), termIndex(c), periodIndex(c)], group: (c) => t(STATUSES[state.status[c]]) },
};
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

function mineSorted() {
  const { key } = ORDERS[els.mineOrder.value];
  return Object.keys(state.status).sort((a, b) => cmp(key(a), key(b)) || a.localeCompare(b));
}

const category = (c) => (graph.nodes.has(c) ? fullTitle(graph.nodes.get(c).kind) : t("Not in this programme"));
const slotsOf = (c) => [...new Set((courses[c]?.slots || []).map(shortSlot).filter(Boolean))].join(" ");

// Warn when the chosen semester can't hold the course: Autumn covers January, Spring covers June to August.
function clash(c) {
  const term = state.term[c];
  return !term || fits(c, term) ? "" : t("Runs in {p}, not {s}", { p: periodsOf(c).map(vocab).join(t(" and ")), s: vocab(term[0] === "E" ? "Autumn" : "Spring") });
}

function renderMine() {
  const codes = mineSorted(), { group } = ORDERS[els.mineOrder.value];
  els.mineTotal.textContent = progress(codes);
  if (!codes.length) {
    els.mineBody.innerHTML = `<p class="fempty">${t("No courses marked yet. Ctrl+click a course to mark it done, Shift+click to plan it, or press D, T or P while hovering it")}</p>`;
    return;
  }
  const opt = (value, label, current) => `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`;
  let rows = "", last = null;
  for (const c of codes) {
    const g = group(c);
    if (g !== last) {
      const ects = codes.filter((x) => group(x) === g).reduce((n, x) => n + (courses[x]?.ects || 0), 0);
      rows += `<tr class="ghead"><th colspan="8">${esc(g)} <span class="meta">${ects} ECTS</span><button class="openlink gclear" data-clear-group="${esc(g)}">${t("clear")}</button></th></tr>`;
      last = g;
    }
    const k = courses[c] || {};
    rows += `<tr data-code="${c}" data-st="${state.status[c]}">
      <td><select data-set="status" aria-label="${t("Status of {c}", { c })}">${Object.entries(STATUSES).map(([v, l]) => opt(v, t(l), state.status[c])).join("")}</select></td>
      <td class="num">${c}</td>
      <td><button class="openlink" data-open>${esc(nameOf(c) || t("Unknown course"))}</button><div class="cat">${esc(category(c))}${clash(c) ? ` · <span class="warn">${clash(c)}</span>` : ""}</div></td>
      <td class="num">${k.ects ?? ""}</td>
      <td>${esc(vocab(k.period || ""))}</td>
      <td class="num">${esc(slotsOf(c))}</td>
      <td><select data-set="term" aria-label="${t("Semester for {c}", { c })}">${allowedTerms(state.status[c]).map(([v, l]) => opt(v, vocab(l), state.term[c])).join("")}</select></td>
      <td><button class="row-remove" data-remove-mark aria-label="${t("Remove {c} from my courses", { c })}">${xIcon}</button></td>
    </tr>`;
  }
  els.mineBody.innerHTML = `<table class="mine-table"><thead><tr>${["Status", "Code", "Course", "ECTS", "Study period", "Slot", "Semester", ""].map((h) => `<th scope="col">${t(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
}

function exportCsv() {
  const head = ["Status", "Semester", "Study period", "Code", "Name", "ECTS", "Time slot", "Category", "Rating"].map((h) => t(h));
  const rows = mineSorted().map((c) => {
    const k = courses[c] || {};
    return [t(STATUSES[state.status[c]]), termLabel(state.term[c]), vocab(k.period), c, nameOf(c), k.ects, (k.slots || []).map(vocab).join("; "), category(c), k.rating];
  });
  const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })); // BOM so Excel reads æøå
  a.download = t("my-dtu-courses.csv");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Rows of fields from CSV text. Quoted fields may hold the separator, "" and line breaks.
function parseCsv(text, sep = ",") {
  const rows = [[]];
  let f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { rows.at(-1).push(f); f = ""; }
    else if (ch === "\n") { rows.at(-1).push(f.replace(/\r$/, "")); f = ""; rows.push([]); }
    else f += ch;
  }
  rows.at(-1).push(f.replace(/\r$/, ""));
  return rows;
}
console.assert(JSON.stringify(parseCsv('"a","b, ""c"""\r\n"x\ny",2\r\n')) === JSON.stringify([["a", 'b, "c"'], ["x\ny", "2"], [""]]), "parseCsv");

// Reads back a CSV from Export CSV, in either language. Its rows replace the marks of the same courses; other marks stay.
function importCsv(text) {
  text = text.replace(/^﻿/, "");
  const first = text.slice(0, text.indexOf("\n"));
  // Excel in a Danish locale saves with semicolons.
  const [head, ...rows] = parseCsv(text, first.includes(";") && !first.includes(",") ? ";" : ",");
  const col = (name) => head.findIndex((h) => [name, DA[name]].includes(h.trim()));
  const iStatus = col("Status"), iCode = col("Code"), iTerm = col("Semester");
  if (iStatus < 0 || iCode < 0) return alert(t("This file has no Status and Code columns. Choose a CSV made with Export CSV."));
  let n = 0, skipped = 0;
  for (const r of rows) {
    if (r.every((v) => !v.trim())) continue;
    let c = (r[iCode] || "").trim().toUpperCase();
    if (/^\d{1,4}$/.test(c)) c = c.padStart(5, "0"); // Excel drops leading zeros
    const label = (r[iStatus] || "").trim().toLowerCase();
    const st = Object.keys(STATUSES).find((k) => [k, DA[STATUSES[k]].toLowerCase()].includes(label));
    if (!courses[c] || !st) { skipped++; continue; }
    const term = TERMS.find(([, l]) => [l, vocabDa(l)].includes((r[iTerm] || "").trim()))?.[0];
    state.status[c] = st;
    state.term[c] = term && allowed(st, term) && fits(c, term) ? term : defaultTerm(c, st);
    n++;
  }
  save();
  render();
  if (state.focus) openFocus(state.focus);
  renderMine();
  alert(t("Imported {n}.", { n: nCourses(n) }) + (skipped ? t(" Skipped {n} with an unknown course code or status.", { n: `${skipped} ${t(skipped === 1 ? "row" : "rows")}` }) : ""));
}

els.mineOpen.addEventListener("click", () => { renderMine(); els.mine.showModal(); });
$("mine-import").addEventListener("click", () => $("mine-file").click());
$("mine-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = ""; // so picking the same file again fires change
  if (file) importCsv(await file.text());
});
els.mineOrder.addEventListener("change", renderMine);
$("mine-export").addEventListener("click", exportCsv);
$("mine-clear").addEventListener("click", () => {
  const n = Object.keys(state.status).length;
  if (!n || !confirm(t("Remove all {n} from My courses? This can't be undone. Export the CSV first if you want a copy.", { n: nCourses(n) }))) return;
  state.status = {};
  state.term = {};
  save();
  render();
  renderMine();
});
els.mine.addEventListener("click", (e) => {
  if (e.target === els.mine || e.target.closest("[data-close]")) return shut(els.mine);
  const clear = e.target.closest("[data-clear-group]");
  if (clear) {
    const g = clear.dataset.clearGroup, codes = mineSorted().filter((c) => ORDERS[els.mineOrder.value].group(c) === g);
    if (!confirm(t("Remove all {n} in {g} from My courses? This can't be undone.", { n: nCourses(codes.length), g }))) return;
    for (const c of codes) { delete state.status[c]; delete state.term[c]; }
    save();
    render();
    if (state.focus) openFocus(state.focus);
    return renderMine();
  }
  const remove = e.target.closest("[data-remove-mark]");
  if (remove) return setStatus(remove.closest("tr").dataset.code, null);
  const open = e.target.closest("[data-open]");
  if (open) {
    const code = open.closest("tr").dataset.code;
    shut(els.mine);
    // Marks are shared across programmes, so the course may not be on this map yet.
    if (!graph.nodes.has(code)) addElective(code);
    openFocus(code);
  }
});
els.mineBody.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-set]"), code = sel?.closest("tr").dataset.code;
  if (!sel) return;
  if (sel.dataset.set === "term") {
    sel.value ? (state.term[code] = sel.value) : delete state.term[code];
    save();
    renderMine();
  } else setStatus(code, sel.value);
});

addEventListener("resize", () => {
  drawEdges();
  if (state.focus) openFocus(state.focus);
});

render();
