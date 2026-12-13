// Live data for the bot pages and the project list.
// Each bot's repo publishes history.json, positions.json and trades.json after every run;
// this script reads them straight from GitHub, so the site updates without being redeployed.

const money = (v) =>
  (v < 0 ? "-" : "") + "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (v) => (v > 0 ? "+" : "") + money(v);
const price = (v) =>
  v == null ? "—" : "$" + (+v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(+v) >= 100 ? 2 : 5 });
const tone = (el, v) => {
  el.classList.toggle("gain", v > 0.005);
  el.classList.toggle("loss", v < -0.005);
};
const fmtDay = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short" });
const fmtDate = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });
const fmtStamp = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function loadProjects(root) {
  const res = await fetch(root + "projects.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("projects.json: HTTP " + res.status);
  return res.json();
}

async function loadBot(project) {
  const get = async (name) => {
    const res = await fetch(project.data + name + "?t=" + Date.now());
    if (!res.ok) throw new Error(name + ": HTTP " + res.status);
    return (await res.json()).rows;
  };
  const [history, positions, trades] = await Promise.all([get("history.json"), get("positions.json"), get("trades.json")]);
  const last = history[history.length - 1] || null;
  const realized = trades.reduce((s, t) => s + +t.pnl, 0);
  const unrealized = positions.reduce((s, p) => s + +(p.unrealized_pnl ?? 0), 0);
  return {
    history,
    positions,
    trades,
    last,
    born: project.launched ? new Date(project.launched + "T12:00:00") : history.length ? new Date(history[0].ts) : null,
    pnl: realized + unrealized,
    vsSpy: last && last.spy_value != null ? last.net_worth - last.spy_value : null,
    vsHf: last && last.hf_value != null ? last.net_worth - last.hf_value : null,
  };
}

function setState(el, bot) {
  const dead = bot.last && bot.last.phase === "dead";
  el.classList.toggle("dead", dead);
  el.textContent = dead
    ? "Died on " + fmtDate.format(new Date(bot.last.ts))
    : "Paper trading, live since " + fmtDate.format(bot.born);
}

/* ---------------- home page ---------------- */

async function renderHome() {
  const list = document.getElementById("projects");
  let projects;
  try {
    projects = await loadProjects("");
  } catch (e) {
    list.innerHTML = "";
    const li = document.createElement("li");
    li.className = "project";
    li.textContent = "The project list didn't load. Refresh the page to try again.";
    list.append(li);
    return;
  }
  list.innerHTML = "";
  for (const p of projects) {
    const li = document.createElement("li");
    li.className = "project";
    const left = document.createElement("div");
    const h = document.createElement("h3");
    const a = document.createElement("a");
    a.href = p.page;
    a.textContent = p.name;
    h.append(a);
    const sum = document.createElement("p");
    sum.textContent = p.summary;
    const st = document.createElement("span");
    st.className = "state";
    st.textContent = "Loading live data";
    st.style.marginTop = "12px";
    left.append(h, sum, st);
    const right = document.createElement("div");
    right.className = "live num";
    const big = document.createElement("strong");
    big.textContent = "—";
    const vs = document.createElement("span");
    vs.className = "small";
    right.append(big, vs);
    li.append(left, right);
    list.append(li);
    loadBot(p)
      .then((bot) => {
        setState(st, bot);
        big.textContent = bot.last ? money(bot.last.net_worth) : "—";
        if (bot.vsSpy != null) {
          vs.textContent = signed(bot.vsSpy) + " vs SPY";
          tone(vs, bot.vsSpy);
        }
      })
      .catch(() => {
        st.classList.add("off");
        st.textContent = "Live data unavailable right now";
      });
  }
}

/* ---------------- bot page ---------------- */

function drawChart(el, history, rangeDays) {
  el.innerHTML = "";
  let pts = history.map((d) => ({
    t: new Date(d.ts),
    v: +d.net_worth,
    spy: d.spy_value == null ? null : +d.spy_value,
    hf: d.hf_value == null ? null : +d.hf_value,
  }));
  if (rangeDays && pts.length) {
    const from = +pts[pts.length - 1].t - rangeDays * 86400e3;
    pts = pts.filter((d) => +d.t >= from);
  }
  if (!pts.length) {
    const p = document.createElement("div");
    p.className = "empty";
    p.textContent = "No runs yet.";
    el.append(p);
    return;
  }
  const W = Math.max(el.clientWidth, 280);
  const H = el.clientHeight || 300;
  const m = { t: 14, r: 64, b: 30, l: 4 };
  let t0 = +pts[0].t;
  let t1 = +pts[pts.length - 1].t;
  if (t0 === t1) {
    t0 -= 86400e3;
    t1 += 86400e3;
  }
  const vals = pts.flatMap((d) => [d.v, d.spy, d.hf]).filter((v) => v != null);
  let lo = Math.min(...vals, 100);
  let hi = Math.max(...vals, 100);
  const pad = Math.max((hi - lo) * 0.2, 3);
  lo -= pad;
  hi += pad;
  const x = (t) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
  const y = (v) => m.t + ((hi - v) / (hi - lo)) * (H - m.t - m.b);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `Net worth over time, now ${money(pts[pts.length - 1].v)}, against $100 held in SPY and in hedge funds`
  );
  const add = (name, attrs, parent = svg) => {
    const n = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.append(n);
    return n;
  };
  // y gridlines with labels on the right
  const grid = add("g", { class: "grid" });
  const step = niceStep((hi - lo) / 4);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    add("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
    const tx = add("text", { x: W - m.r + 10, y: y(v) + 4 });
    tx.textContent = "$" + v.toFixed(step < 1 ? 2 : 0);
  }
  // x labels: one per day at most
  const days = [];
  const d0 = new Date(t0);
  d0.setHours(0, 0, 0, 0);
  for (let d = new Date(+d0 + 86400e3); +d <= t1; d = new Date(+d + 86400e3)) if (+d >= t0) days.push(d);
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(W / 120))));
  days.forEach((d, i) => {
    if (i % every) return;
    const tx = add("text", { x: x(+d), y: H - 8, "text-anchor": "middle" });
    tx.textContent = fmtDay.format(d);
  });
  const path = (key) =>
    pts
      .filter((d) => d[key] != null)
      .map((d, i) => (i ? "L" : "M") + x(+d.t).toFixed(1) + "," + y(d[key]).toFixed(1))
      .join("");
  const css = getComputedStyle(document.documentElement);
  const series = [
    ["hf", css.getPropertyValue("--hf"), "5 5", 2],
    ["spy", css.getPropertyValue("--spy"), "", 1.5],
    ["v", css.getPropertyValue("--bot"), "", 2.75],
  ];
  for (const [key, color, dash, w] of series) {
    const d = path(key);
    if (!d) continue;
    add("path", { d, fill: "none", stroke: color, "stroke-width": w, "stroke-dasharray": dash, "stroke-linejoin": "round" });
    const lastPt = [...pts].reverse().find((p) => p[key] != null);
    add("circle", { cx: x(+lastPt.t), cy: y(lastPt[key]), r: key === "v" ? 4.5 : 3, fill: color });
  }
  el.append(svg);
  // tooltip
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  el.append(tip);
  const show = (ev) => {
    const r = svg.getBoundingClientRect();
    const sx = ((ev.clientX - r.left) / r.width) * W;
    let best = pts[0];
    for (const p of pts) if (Math.abs(x(+p.t) - sx) < Math.abs(x(+best.t) - sx)) best = p;
    const parts = [fmtStamp.format(best.t), "Bot " + money(best.v)];
    if (best.spy != null) parts.push("SPY " + money(best.spy));
    if (best.hf != null) parts.push("Hedge funds " + money(best.hf));
    tip.textContent = parts.join("   ");
    tip.hidden = false;
    const scale = r.width / W;
    tip.style.left = Math.min(Math.max(x(+best.t) * scale - tip.offsetWidth / 2, 0), el.clientWidth - tip.offsetWidth) + "px";
    tip.style.top = Math.max(y(best.v) * scale - 46, 0) + "px";
  };
  svg.addEventListener("pointermove", show);
  svg.addEventListener("pointerdown", show);
  svg.addEventListener("pointerleave", () => (tip.hidden = true));
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

function fillTable(tbody, rows, cols, empty) {
  tbody.innerHTML = "";
  if (!rows.length) {
    const td = tbody.insertRow().insertCell();
    td.colSpan = cols.length;
    td.className = "note";
    td.textContent = empty;
    return;
  }
  for (const r of rows) {
    const tr = tbody.insertRow();
    for (const [fn, right, toneOf] of cols) {
      const td = tr.insertCell();
      td.textContent = fn(r);
      if (right) td.className = "r";
      if (toneOf) tone(td, toneOf(r));
    }
  }
}

function fillTicker(el, bot) {
  el.innerHTML = "";
  const tick = (label, value, sub, toneValue) => {
    const t = document.createElement("span");
    t.className = "tick";
    const b = document.createElement("b");
    b.textContent = label;
    const v = document.createElement("span");
    v.textContent = value;
    t.append(b, v);
    if (sub != null) {
      const s = document.createElement("span");
      s.textContent = sub;
      tone(s, toneValue);
      t.append(s);
    }
    el.append(t);
  };
  if (bot.last) tick("Net worth", money(bot.last.net_worth), signed(bot.pnl) + " P&L", bot.pnl);
  for (const p of bot.positions) {
    const move = p.mark != null && +p.avg_price ? (+p.mark / +p.avg_price - 1) * (p.direction === "short" ? -1 : 1) : null;
    tick(
      p.symbol,
      price(p.mark ?? p.avg_price),
      move == null ? null : (move >= 0 ? "+" : "") + (move * 100).toFixed(2) + "%",
      move ?? 0
    );
  }
  if (!bot.positions.length) tick("Positions", "none open");
}

async function renderBot(id) {
  // Missing elements get a detached stand-in, so a page cached from an older version can't stop the script.
  const $ = (s) => document.getElementById(s) || document.createElement("span");
  let bot;
  try {
    const project = (await loadProjects("../")).find((p) => p.id === id);
    bot = await loadBot(project);
  } catch (e) {
    $("state").classList.add("off");
    $("state").textContent = "Live data unavailable right now";
    $("updated").textContent = "The bot's numbers couldn't be loaded from GitHub. Refresh the page to try again.";
    return;
  }
  setState($("state"), bot);
  fillTicker($("ticker"), bot);
  if (bot.last) {
    $("hero-nw").textContent = money(bot.last.net_worth);
    if (bot.last.spy_value != null) $("v-spy").textContent = money(+bot.last.spy_value);
    if (bot.last.hf_value != null) $("v-hf").textContent = money(+bot.last.hf_value);
    if ($("h-nw")) $("h-nw").textContent = money(bot.last.net_worth);
    if (bot.vsSpy == null) {
      $("h-vs").textContent = "Level with";
    } else {
      const d = bot.vsSpy;
      $("h-vs").textContent = Math.abs(d) < 0.005 ? "Level with" : money(Math.abs(d)) + (d > 0 ? " ahead of" : " behind");
      tone($("h-vs"), d);
    }
    $("updated").textContent =
      "Last run " + fmtStamp.format(new Date(bot.last.ts)) + " (your time). Updates every 4 hours, straight from the bot's GitHub repo.";
  }
  $("f-pnl").textContent = signed(bot.pnl);
  tone($("f-pnl"), bot.pnl);
  $("f-hf").textContent = bot.vsHf == null ? "—" : signed(bot.vsHf);
  if (bot.vsHf != null) tone($("f-hf"), bot.vsHf);
  $("f-costs").textContent = bot.last ? money(bot.last.costs) : "—";
  $("f-open").textContent = String(bot.positions.length);
  if (bot.born) $("f-days").textContent = String(Math.max(1, Math.ceil((Date.now() - bot.born) / 86400e3)));

  let range = 0;
  const chart = document.getElementById("chart");
  if (!chart) return;
  const redraw = () => drawChart(chart, bot.history, range);
  redraw();
  new ResizeObserver(redraw).observe(chart);
  for (const b of document.querySelectorAll(".ranges button")) {
    b.addEventListener("click", () => {
      range = +b.dataset.days;
      for (const o of document.querySelectorAll(".ranges button")) o.setAttribute("aria-pressed", String(o === b));
      redraw();
    });
  }

  fillTable(
    document.getElementById("positions") || document.createElement("tbody"),
    bot.positions,
    [
      [(r) => r.symbol],
      [(r) => r.group],
      [(r) => r.direction],
      [(r) => price(r.avg_price), true],
      [(r) => price(r.mark), true],
      [(r) => price(r.stop), true],
      [(r) => (r.unrealized_pnl == null ? "—" : signed(+r.unrealized_pnl)), true, (r) => +(r.unrealized_pnl ?? 0)],
    ],
    "No open positions right now."
  );
  fillTable(
    document.getElementById("trades") || document.createElement("tbody"),
    [...bot.trades].sort((a, b) => +b.id - +a.id).slice(0, 20),
    [
      [(r) => fmtDate.format(new Date(r.closed_at))],
      [(r) => r.symbol],
      [(r) => r.direction],
      [(r) => price(r.entry), true],
      [(r) => price(r.exit), true],
      [(r) => signed(+r.pnl), true, (r) => +r.pnl],
      [(r) => r.reason],
    ],
    "No closed trades yet. The first ones show up here when a position is sold."
  );
}
