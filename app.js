const { programmes, courses } = window.DATA;

const LANES = [
  { kind: "foundation", title: "Polytechnical foundation" },
  { kind: "core", title: "Core competence" },
  { kind: "innovation", title: "Innovation course II" },
  { kind: "specific", title: "Programme specific choice" },
  { kind: "elective", title: "Electives", note: "Any MSc course counts as an elective. Add one with the search above" },
  { kind: "outside", title: "Builds on", note: "Prerequisites from outside the programme" },
];
const PERIODS = ["Autumn", "Spring", "January", "June", "Summer"];
const PERIOD_ORDER = { Autumn: 0, January: 1, Spring: 2, June: 3, July: 4, August: 4 };

const $ = (id) => document.getElementById(id);
const els = {
  programme: $("programme"), search: $("search"), list: $("all-courses"), periods: $("periods"),
  outside: $("outside"), board: $("board"), scroller: $("scroller"), tip: $("tip"), spec: $("spec-link"),
  theme: $("theme"), focus: $("focus"), focusBody: $("focus-body"),
};

const saved = JSON.parse(localStorage.getItem("dtu-course-map") || "{}");
const state = {
  programme: programmes.some((p) => p.name === saved.programme)
    ? saved.programme
    : (programmes.find((p) => p.name.startsWith("Computer Science")) || programmes[0]).name,
  added: saved.added || {}, // programme name -> course codes added as electives
  outside: saved.outside ?? true,
  periods: new Set(),
  focus: null, // course shown in the focus view
};
let graph = null; // { nodes: Map(code -> {kind, rule}), preds, succs }

const save = () => localStorage.setItem("dtu-course-map", JSON.stringify({
  programme: state.programme, added: state.added, outside: state.outside,
}));

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const periodsOf = (c) => (courses[c]?.period || "").split(" + ").filter((p) => p in PERIOD_ORDER);
const shortSlot = (s) => s.match(/\b[EF]\d[AB]?\b/)?.[0] || (s.startsWith("3-week") ? s.slice(7, 10) : s.startsWith("Special") ? "Special" : "");
const prereqs = (c) => [...(courses[c]?.pre || []), ...(courses[c]?.rec || [])];
const fmt = (n, digits = 1) => (n == null ? null : n.toFixed(digits));

function buildGraph() {
  const p = programmes.find((x) => x.name === state.programme);
  const nodes = new Map(Object.entries(p.courses).map(([c, g]) => [c, { kind: g.kind, rule: g.rule }]));
  for (const c of state.added[p.name] || []) if (!nodes.has(c)) nodes.set(c, { kind: "elective", rule: "Added by you", added: true });
  if (state.outside) {
    for (const c of [...nodes.keys()]) {
      for (const q of prereqs(c)) if (courses[q] && !nodes.has(q)) nodes.set(q, { kind: "outside", rule: "" });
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
  return { programme: p, nodes, preds, succs };
}


const laneTitle = (kind) => (kind === "outside" ? "Outside the programme" : LANES.find((l) => l.kind === kind).title);

function cardHtml(c, node, withGroup = false) {
  const k = courses[c] || {};
  const dots = periodsOf(c).map((p) => `<span class="dot ${p}" title="${p}"></span>`).join("");
  const slot = [...new Set((k.slots || []).map(shortSlot).filter(Boolean))].join(" ");
  const facts = [k.ects != null ? `${k.ects} ECTS` : "", k.rating != null ? `rated ${fmt(k.rating)}` : ""].filter(Boolean);
  return `<div class="card" role="button" tabindex="0" data-code="${c}">
    <div class="top"><span class="code">${c}</span>${dots}<span class="slot">${esc(slot)}</span>${
      node.added && !withGroup ? `<button class="remove" data-remove="${c}" aria-label="Remove ${c}">×</button>` : ""}</div>
    <div class="name">${esc(k.name || "Unknown course")}</div>
    <div class="facts">${facts.map((f) => `<span>${f}</span>`).join("")}</div>
    ${withGroup ? `<div class="kind">${laneTitle(node.kind)}</div>` : ""}
  </div>`;
}

const subCols = (n) => Math.min(4, Math.max(1, Math.ceil(n / 6)));
const byPeriod = (a, b) => (PERIOD_ORDER[periodsOf(a)[0]] ?? 9) - (PERIOD_ORDER[periodsOf(b)[0]] ?? 9) || a.localeCompare(b);

function render() {
  graph = buildGraph();
  const { nodes, programme } = graph;
  els.spec.href = programme.url;
  const cols = Math.max(0, ...[...nodes.values()].map((n) => n.depth)) + 1;
  const lanes = LANES.filter((l) => l.kind === "elective" || [...nodes.values()].some((n) => n.kind === l.kind));
  // Cards per lane and depth; wide columns wrap into sub-columns so lanes stay short.
  const cells = lanes.map(() => Array.from({ length: cols }, () => []));
  for (const [c, n] of nodes) {
    const li = lanes.findIndex((l) => l.kind === n.kind);
    if (li >= 0) cells[li][n.depth].push(c);
  }
  const sub = Array.from({ length: cols }, (_, d) => subCols(Math.max(...cells.map((r) => r[d].length))));

  let html = `<div class="colhead corner"></div>`;
  for (let d = 0; d < cols; d++) html += `<div class="colhead">${d === 0 ? "Start" : `Step ${d + 1}`}</div>`;
  lanes.forEach((l, li) => {
    const codes = cells[li].flat();
    const rules = [...new Set(codes.map((c) => nodes.get(c).rule).filter(Boolean))];
    const note = l.note || (rules.length === 1 ? rules[0] : "");
    html += `<div class="lanehead"><h2>${l.title}</h2><div class="meta">${codes.length} ${codes.length === 1 ? "course" : "courses"}</div>${note ? `<p>${esc(note)}</p>` : ""}</div>`;
    for (let d = 0; d < cols; d++) {
      const list = cells[li][d].sort(byPeriod);
      html += `<div class="cell" style="--sub:${sub[d]}">${list.map((c) => cardHtml(c, nodes.get(c))).join("")}</div>`;
    }
  });
  els.board.style.gridTemplateColumns = `256px repeat(${cols}, auto)`;
  els.board.innerHTML = html + `<svg class="edges" id="edges"></svg>`;
  applyPeriods();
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
      const dx = Math.max(24, (x2 - x1) / 2);
      const rec = !courses[c].pre.includes(q);
      out += `<path data-from="${q}" data-to="${c}" class="${rec ? "rec" : ""}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}"/>`;
    }
  }
  return out;
}

function drawEdges() {
  const svg = $("edges");
  svg.setAttribute("width", els.board.scrollWidth);
  svg.setAttribute("height", els.board.scrollHeight);
  svg.innerHTML = paths(els.board);
}

function walk(start, next) {
  const seen = new Set([start]), stack = [start];
  while (stack.length) for (const n of next.get(stack.pop()) || []) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  return seen;
}

// A chain edge joins two ancestors or two descendants of the course.
const onChain = (up, down) => (f, t) => (up.has(f) && up.has(t)) || (down.has(f) && down.has(t));

function trace(code) {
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

function applyPeriods() {
  for (const e of document.querySelectorAll(".card")) {
    const ps = periodsOf(e.dataset.code).map((p) => (p === "July" || p === "August" ? "Summer" : p));
    e.classList.toggle("off", state.periods.size > 0 && !ps.some((p) => state.periods.has(p)));
  }
}

function tipHtml(c) {
  const k = courses[c] || {}, node = graph.nodes.get(c);
  const row = (label, value) => `<dt>${label}</dt><dd>${value ?? "No data"}</dd>`;
  const named = (codes) => codes.map((q) => `<span class="num">${q}</span> ${esc(courses[q]?.name || "retired course")}`).join("<br>");
  const score = (v) => (v == null ? null : `<span class="num">${v.toFixed(2)}</span> / 5`);
  const hint = c === state.focus ? "Click again or press Esc to close" : "Click to focus";
  return `<h3>${esc(k.name || "Unknown course")}</h3>
    <div class="sub">${c} · ${k.ects ?? "?"} ECTS${k.level ? ` · ${k.level}` : ""}${k.language ? ` · ${esc(k.language)}` : ""}</div>
    <dl>
      ${row("Semester", esc(k.period || null))}
      ${row("Time slot", k.slots?.length ? k.slots.map(esc).join("<br>") : null)}
      ${row("Rating", k.rating == null ? null : `${score(k.rating)} · <span class="num">${k.votes.toLocaleString("en")}</span> votes`)}
      ${row("Learning", score(k.learning))}
      ${row("Workload", k.workload == null ? null : `${score(k.workload)}, higher is heavier`)}
      ${row("Avg grade", k.grade == null ? null : `<span class="num">${fmt(k.grade)}</span>`)}
      ${row("Failed", k.failed == null ? null : `<span class="num">${fmt(k.failed)}</span> %`)}
      ${k.exam ? row("Exam", esc(k.exam)) : ""}
      ${k.pre?.length ? row("Requires", named(k.pre)) : ""}
      ${k.rec?.length ? row("Recommends", named(k.rec)) : ""}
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
function openFocus(code) {
  state.focus = code;
  const up = walk(code, graph.preds), down = walk(code, graph.succs);
  const chain = [...new Set([...up, ...down])];
  const depths = [...new Set(chain.map((c) => graph.nodes.get(c).depth))].sort((a, b) => a - b);
  const mid = graph.nodes.get(code).depth;
  const k = courses[code];
  const cols = depths.map((d, i) => {
    const list = chain.filter((c) => graph.nodes.get(c).depth === d).sort(byPeriod);
    const head = d === mid ? "Selected" : d < mid && depths[i - 1] === undefined ? "Builds on"
      : d > mid && depths[i - 1] === mid ? "Leads to" : "";
    return `<div class="fcol"><div class="fhead">${head}</div>
      <div class="fcards" style="--sub:${subCols(list.length)}">${list.map((c) => cardHtml(c, graph.nodes.get(c), true)).join("")}</div></div>`;
  });
  els.focusBody.innerHTML = `
    <header class="fbar">
      <div><div class="fcode">${code} · ${laneTitle(graph.nodes.get(code).kind)}</div><h2>${esc(k.name)}</h2></div>
      <a class="link" href="https://kurser.dtu.dk/course/${code}" target="_blank" rel="noopener">Open on kurser.dtu.dk</a>
      <button class="close" data-close>Close</button>
    </header>
    ${chain.length === 1 ? `<p class="fempty">No prerequisites or follow-up courses on this map</p>` : ""}
    <div class="fgraph" id="fgraph">${cols.join("")}<svg class="edges"></svg></div>`;
  els.tip.hidden = true;
  if (!els.focus.open) {
    els.focus.append(els.tip); // the tooltip must sit in the dialog to appear above it
    els.focus.showModal();
  }
  applyPeriods();
  const g = $("fgraph");
  g.querySelector(`.card[data-code="${code}"]`).classList.add("focus");
  g.querySelector(".edges").innerHTML = paths(g, onChain(up, down));
  for (const p of g.querySelectorAll(".edges path")) p.classList.add("on");
  g.querySelector(`.card[data-code="${code}"]`).focus({ preventScroll: true });
  els.board.querySelector(`.card[data-code="${code}"]`)?.scrollIntoView({ block: "center", inline: "center" });
}

els.focus.addEventListener("close", () => {
  state.focus = null;
  document.body.append(els.tip);
  els.tip.hidden = true;
  trace(null);
});
els.focus.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (card) return card.dataset.code === state.focus ? els.focus.close() : openFocus(card.dataset.code);
  if (e.target.closest("[data-close]") || !e.target.closest(".fpanel")) els.focus.close();
});
els.focus.addEventListener("mouseover", (e) => { const c = e.target.closest(".card"); if (c) showTip(c); });
els.focus.addEventListener("mouseout", (e) => { if (e.target.closest(".card") && !e.relatedTarget?.closest?.(".card")) els.tip.hidden = true; });
els.focus.addEventListener("keydown", (e) => {
  const card = e.target.closest(".card");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); card.click(); }
});
$("focus-scroll").addEventListener("scroll", () => { els.tip.hidden = true; }, { passive: true });

// Theme: empty means follow the system setting.
els.theme.value = localStorage.getItem("dtu-course-map-theme") || "";
els.theme.addEventListener("change", () => {
  const t = els.theme.value;
  t ? localStorage.setItem("dtu-course-map-theme", t) : localStorage.removeItem("dtu-course-map-theme");
  t ? (document.documentElement.dataset.theme = t) : delete document.documentElement.dataset.theme;
});

// Board events
els.programme.innerHTML = programmes.map((p) => `<option>${esc(p.name)}</option>`).join("");
els.programme.value = state.programme;
els.programme.addEventListener("change", () => { state.programme = els.programme.value; els.tip.hidden = true; save(); render(); });

els.list.innerHTML = Object.entries(courses).filter(([, k]) => k.name)
  .map(([c, k]) => `<option value="${c} ${esc(k.name)}">`).join("");
els.search.addEventListener("change", () => {
  const code = els.search.value.trim().slice(0, 5).toUpperCase();
  if (!courses[code]) return;
  els.search.value = "";
  if (!graph.nodes.has(code) || graph.nodes.get(code).kind === "outside") {
    (state.added[state.programme] ||= []).push(code);
    save();
    render();
  }
  requestAnimationFrame(() => openFocus(code));
});

els.periods.innerHTML = PERIODS.map((p) =>
  `<button class="chip" data-period="${p}" aria-pressed="false"><span class="dot ${p === "Summer" ? "June" : p}"></span>${p}</button>`).join("");
els.periods.addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const p = b.dataset.period;
  state.periods.has(p) ? state.periods.delete(p) : state.periods.add(p);
  b.setAttribute("aria-pressed", state.periods.has(p));
  applyPeriods();
});

els.outside.checked = state.outside;
els.outside.addEventListener("change", () => { state.outside = els.outside.checked; save(); render(); });

els.board.addEventListener("mouseover", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  showTip(card);
  trace(card.dataset.code);
});
els.board.addEventListener("mouseout", (e) => {
  if (e.target.closest(".card") && !e.relatedTarget?.closest?.(".card")) hideTip();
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
  if (card) openFocus(card.dataset.code);
});
els.board.addEventListener("keydown", (e) => {
  const card = e.target.closest(".card");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openFocus(card.dataset.code); }
});
els.scroller.addEventListener("scroll", () => { els.tip.hidden = true; }, { passive: true });
addEventListener("resize", () => {
  drawEdges();
  if (state.focus) openFocus(state.focus);
});

render();
