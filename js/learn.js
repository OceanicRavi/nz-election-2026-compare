/* Day Trade Trainer (/learn). Position-size calculator, illustrative
   trade chart, 8-step skill line, a simplified Monte Carlo "Time
   Machine" demo, NYSE hours in the viewer's local time, a glossary,
   and a practice simulator. Ported from the standalone "Day Trade
   Trainer.html" page into this project's /learn route.

   The simulator fetches REAL (lightly delayed) prices and news via
   this project's own /api/stock-quote and /api/stock-news proxies —
   the only data fetching on this page. The calculator's illustrative
   chart and the Time Machine odds demo stay fully synthetic/client-
   side, as originally built, and are labelled as such. Trading is
   always fake money against the real price; no real order is ever
   placed. */

(function () {
  "use strict";

  const navToggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");
  if (navToggle && mobileNav) {
    navToggle.addEventListener("click", () => {
      const open = mobileNav.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", String(open));
    });
  }

  const $ = (id) => document.getElementById(id);
  const money = (v) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fl2 = (v) => Math.floor(v * 100 + 1e-9) / 100;
  const R2 = (v) => Math.round(v * 100) / 100;
  let plan = {};

  /* ---------- Tooltips: every [data-tip] button, everywhere ---------- */
  function info(tip) {
    return `<button type="button" class="info-btn" data-tip="${String(tip).replace(/"/g, "&quot;")}" aria-expanded="false" aria-label="What does this mean?">?</button>`;
  }
  function initTooltips() {
    const host = document.querySelector(".learn-app");
    if (!host) return;
    let tip = host.querySelector(".info-tip");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "info-tip";
      tip.setAttribute("role", "tooltip");
      host.appendChild(tip);
    }
    function closeAll() {
      tip.classList.remove("show");
      host.querySelectorAll('.info-btn[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
    }
    function openFor(btn) {
      tip.textContent = btn.dataset.tip;
      tip.classList.add("show");
      const r = btn.getBoundingClientRect();
      const tw = tip.offsetWidth || 280, th = tip.offsetHeight || 40;
      let left = r.left + r.width / 2 - tw / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
      let top = r.bottom + 8;
      if (top + th > window.innerHeight - 8) top = r.top - th - 8;
      tip.style.left = left + "px";
      tip.style.top = top + "px";
      btn.setAttribute("aria-expanded", "true");
    }
    host.addEventListener("click", (e) => {
      const btn = e.target.closest(".info-btn");
      if (btn) {
        const wasOpen = btn.getAttribute("aria-expanded") === "true";
        closeAll();
        if (!wasOpen) openFor(btn);
        e.stopPropagation();
        return;
      }
      if (!e.target.closest(".info-tip")) closeAll();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
    window.addEventListener("scroll", closeAll, { passive: true });
    window.addEventListener("resize", closeAll);
  }

  const stations = [
    { n: "Scanner", k: "trader-scanner", s: "Finds stocks to watch", what: "Looks through thousands of US stocks and keeps the few whose chart is doing something interesting, like breaking above its first 15 minutes of trading.", say: "/trader-scanner find opening-range breakouts", look: "A short watchlist of tickers (TSLA, AAPL…). You don't trade them all. It's a shortlist to look at." },
    { n: "News", k: "trader-news", s: "Why is it moving?", what: "Pulls headlines and official company filings for your watchlist and tags them: earnings, deals, analyst calls.", say: "/trader-news any news on TSLA", look: "Earnings reports and big headlines can flip a chart in seconds. If a company reports today, many beginners skip it." },
    { n: "Entry", k: "trader-entry", s: "Is it time to buy?", what: "Watches the stock candle by candle and says waiting, triggered or expired. \"Triggered\" means a 5-minute candle closed above the range high.", say: "/trader-entry watch TSLA", look: "Wait for the candle to close. Buying while it's still forming is the classic beginner mistake." },
    { n: "Exit", k: "trader-exit", s: "Plan the way out", what: "Sets a stop-loss (where you admit you were wrong) and a target (where you take the profit) before you buy.", say: "/trader-exit set my stop and target", look: "Your stop and target are the red and green lines on the chart above." },
    { n: "Time Machine", k: "trader-timemachine", s: "What are the odds?", what: "Replays the rest of the day 10,000 times from the stock's own recent candles, and checks every past day the same setup happened.", say: "/trader-timemachine run the time machine", look: "Treat the honest verdict seriously. A coin flip isn't an edge." },
    { n: "Budget", k: "trader-budget", s: "How many shares?", what: "Works out the whole number of shares that keeps your loss at the stop under your limit, then writes one order with the stop and target attached.", say: "/trader-budget I have $5,000 and want to risk $50 a trade", look: "It's the calculator at the top of this page." },
    { n: "Risk", k: "trader-risk", s: "PASS or BLOCK", what: "Checks the order against your rules: max loss, daily loss limit, trades per day, trading hours, cash. Anything over a limit gets blocked.", say: "/trader-risk check my order", look: "If it says BLOCK, don't argue with it. That's what it's for." },
    { n: "Broker", k: "trader-broker", s: "Send, only with your yes", what: "Shows the order in plain words. Nothing is sent until you type yes and also approve Claude's Allow card. By default it goes to a paper (pretend money) account.", say: "/trader-broker set up paper trading", look: "This needs a brokerage connector (the pack uses Alpaca). Check that the broker accepts customers in your country." },
  ];
  const extra = [
    { n: "Alerts", k: "trader-alerts", s: "", what: "Rings when the price hits your stop or target, and reminds you to sell by 3:55 pm so you never hold overnight.", say: "/trader-alerts watch my trade", look: "A day trade is closed the same day. Overnight surprises are what it's avoiding." },
    { n: "Earnings Analyst", k: "trader-analyst", s: "", what: "Reads a company's official quarterly numbers and sums up what changed: revenue, profit, margins.", say: "/trader-analyst how did Tesla's earnings look", look: "Good for learning how companies are judged, even if you never trade." },
    { n: "Pelosi Tracker", k: "trader-pelosi", s: "", what: "Reads the stock-trade reports US Congress members must publish, and turns each one into clean rows.", say: "/trader-pelosi what is Pelosi buying", look: "These reports can be filed up to 45 days after the trade, so they're old news by the time you see them." },
  ];
  let sel = "trader-exit";

  function renderLine() {
    $("metro").innerHTML = stations
      .map((s, i) => `<button type="button" class="st" data-k="${s.k}" aria-pressed="${s.k === sel}"><i></i><span><b>${i + 1}. ${s.n}</b><small>${s.s}</small></span></button>`)
      .join("");
    $("side").innerHTML =
      '<span class="note" style="align-self:center">Also useful:</span>' +
      extra.map((s) => `<button type="button" data-k="${s.k}" aria-pressed="${s.k === sel}">${s.n}</button>`).join("");
    const s = [...stations, ...extra].find((x) => x.k === sel);
    $("card").innerHTML = `<div><h3>${s.n}</h3><p>${s.what}</p><p class="note"><b>Beginner tip:</b> ${s.look}</p></div><div><div class="note" style="margin-bottom:6px">Type this to Claude</div><div class="say"><code>${s.say}</code><button type="button" class="ghost" id="copy">Copy</button></div></div>`;
    $("copy").onclick = (e) => {
      navigator.clipboard?.writeText(s.say).then(
        () => { e.target.textContent = "Copied"; },
        () => { e.target.textContent = "Select and copy"; }
      );
    };
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (b) { sel = b.dataset.k; renderLine(); }
  });

  function calc() {
    const A = +$("acct").value || 0, ML = +$("maxLoss").value || 0, H = +$("orHigh").value, L = +$("orLow").value, E = +$("entry").value, C = Math.min(90, Math.max(0, +$("cash").value || 0)), tm = +$("tgt").value, rule = $("stopRule").value;
    let stop = rule === "mid" ? fl2((H + L) / 2) : rule === "low" ? fl2(L) : fl2(E * (1 - (rule === "pct1" ? 0.01 : 0.02)));
    const risk = R2(E - stop), target = R2(E + tm * risk);
    const lim = [
      ["your max loss", risk > 0 ? Math.floor(ML / risk + 1e-9) : 0],
      ["cash after your buffer", Math.floor((A * (1 - C / 100)) / E)],
      ["the 75% position cap", Math.floor((A * 0.75) / E)],
      ["the $4,000 max order", Math.floor(4000 / E)],
    ];
    lim.sort((a, b) => a[1] - b[1]);
    const q = Math.max(0, lim[0][1]);
    const why = [];
    if (!(E > 0)) why.push("Enter a buy price.");
    if (risk <= 0) why.push("The stop must be below the buy price.");
    if (E <= H && E > 0) why.push("The buy price is not above the range high, so this isn't a breakout yet.");
    if (H <= L) why.push("Range high must be above range low.");
    if (risk > 0 && q < 1) why.push(`One share would risk ${money(risk)}, more than your ${money(ML)} limit. The stop is too far away for this budget.`);
    plan = { E, stop, target, H, L, risk, q };
    $("shares").textContent = q + (q === 1 ? " share" : " shares");
    const rows = [
      ["Cost", money(q * E), "Shares × buy price — what you'd actually spend to open this position."],
      ["Stop-loss", money(stop), "The exact price where this trade exits automatically if it goes wrong."],
      ["Target", money(target), "The exact price where this trade would take profit."],
      ["Risk per share", money(Math.max(0, risk)), "How much you lose on ONE share if the stop is hit: buy price minus stop price."],
      ["Lose at the stop", money(q * Math.max(0, risk)), "Your total dollar loss if every share sells at the stop price."],
      ["Win at the target", money(q * tm * Math.max(0, risk)), "Your total dollar profit if every share sells at the target price."],
      ["Limit that decided it", lim[0][0], "Of 4 safety limits (your max loss, your cash buffer, a 75% position cap, and a $4,000 max order), this is the tightest one — it's why you can't buy more."],
    ];
    $("rows").innerHTML = rows.map((r) => `<span>${r[0]}${info(r[2])}</span><span>${r[1]}</span>`).join("");
    const v = $("verdict");
    if (why.length) { v.className = "verdict block"; v.textContent = "BLOCK: " + why[0]; }
    else { v.className = "verdict pass"; v.textContent = `PASS: ${q} shares, worst case about ${money(q * risk)} if the stop fills at the stop.`; }
    draw();
  }

  function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  function path() {
    const r = rng(19), { E, H, L } = plan, pts = [];
    const mid = (H + L) / 2, w = Math.max(0.01, H - L);
    for (let i = 0; i < 3; i++) pts.push(L + w * (i === 0 ? 0.55 : i === 1 ? 0.92 : 0.18) + (r() - 0.5) * w * 0.1);
    let p = pts[2];
    for (let i = 3; i < 8; i++) { p = Math.min(H - w * 0.05, Math.max(L + w * 0.1, p + (r() - 0.35) * w * 0.35)); pts.push(p); }
    pts.push(E);
    p = E;
    for (let i = 9; i < 78; i++) { p += (r() - 0.49) * w * 0.16; pts.push(p); }
    return pts;
  }

  function draw() {
    const s = $("chart"), W = s.clientWidth, H = s.clientHeight;
    if (!W || !H || !(plan.E > 0)) return;
    const pts = path(), m = { l: 16, r: W < 520 ? 84 : 118, t: 28, b: 34 };
    const lo = Math.min(...pts, plan.stop, plan.L) - plan.risk * 0.3, hi = Math.max(...pts, plan.target, plan.H) + plan.risk * 0.3;
    const X = (i) => m.l + (i * (W - m.l - m.r)) / 77;
    const Y = (v) => m.t + ((hi - v) / (hi - lo || 1)) * (H - m.t - m.b);
    const line = (v, c, t, dash) =>
      `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-width="2" ${dash ? 'stroke-dasharray="6 5"' : ""}/><text x="${W - m.r + 8}" y="${Y(v) + 4}" style="fill:${c};font-weight:600">${t}</text>`;
    const d = pts.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join("");
    const ticks = [[0, "9:30"], [9, "10:15"], [30, "12:00"], [54, "2:00"], [77, "3:55"]].filter((t, i) => W >= 520 || i % 2 === 0);
    s.innerHTML = `<rect x="${X(0)}" y="${Y(plan.H)}" width="${X(2) - X(0)}" height="${Math.max(2, Y(plan.L) - Y(plan.H))}" fill="var(--amber)" opacity=".35"/>
      <rect x="${X(8)}" y="${Y(plan.target)}" width="${X(77) - X(8)}" height="${Y(plan.E) - Y(plan.target)}" fill="var(--green)" opacity=".09"/>
      <rect x="${X(8)}" y="${Y(plan.E)}" width="${X(77) - X(8)}" height="${Y(plan.stop) - Y(plan.E)}" fill="var(--red)" opacity=".09"/>
      ${line(plan.target, "var(--green)", "Target " + plan.target.toFixed(2))}${line(plan.E, "var(--blue)", "Buy " + plan.E.toFixed(2), 1)}${line(plan.stop, "var(--red)", "Stop " + plan.stop.toFixed(2))}
      <path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="${X(8)}" cy="${Y(plan.E)}" r="7" fill="var(--blue)" stroke="var(--bg)" stroke-width="3"/>
      <text x="${X(0)}" y="${Math.max(16, Y(plan.H) - 8)}">Opening range</text>
      ${ticks.map((t) => `<text x="${X(t[0])}" y="${H - 10}" text-anchor="${t[0] === 0 ? "start" : t[0] === 77 ? "end" : "middle"}" style="fill:var(--mute)">${t[1]}</text>`).join("")}
      <text x="${W - m.r}" y="18" text-anchor="end" style="fill:var(--mute)">Illustrative price path, New York time</text>`;
  }
  const chartEl = $("chart");
  if (chartEl) new ResizeObserver(draw).observe(chartEl);

  function sim() {
    const v = (+$("vol").value || 0.35) / 100, r = rng(7 + Math.floor(Math.random() * 1e6)), { E, stop, target } = plan;
    let t = 0, st = 0, n = 0;
    const N = 5000;
    if (!(plan.risk > 0)) { $("simText").textContent = "Fix the plan above first: the stop must be below the buy price."; return; }
    for (let k = 0; k < N; k++) {
      let p = E, res = 0;
      for (let i = 0; i < 69 && !res; i++) {
        const z = (r() + r() + r() - 1.5) * 2;
        p *= 1 + z * v;
        if (p <= stop) res = 2;
        else if (p >= target) res = 1;
      }
      res === 1 ? t++ : res === 2 ? st++ : n++;
    }
    const pc = (x) => Math.round((x / N) * 1000) / 10;
    const seg = [[pc(t), "var(--green)"], [pc(st), "var(--red)"], [pc(n), "#9a978c"]];
    $("simBar").innerHTML = seg.map((s) => `<div style="width:${s[0]}%;background:${s[1]}">${s[0] >= 9 ? s[0] + "%" : ""}</div>`).join("");
    $("simText").innerHTML = `Out of 5,000 pretend days: target first <b>${pc(t)}%</b>, stop first <b>${pc(st)}%</b>, still open at 3:55 pm <b>${pc(n)}%</b>. ${Math.abs(pc(t) - pc(st)) < 8 ? "Verdict: close to a coin flip." : pc(t) > pc(st) ? "The target came first more often, but random walks are not real markets." : "The stop came first more often. Think twice."}`;
  }
  const runSimBtn = $("runSim");
  if (runSimBtn) runSimBtn.onclick = sim;

  function nyOffset(d) {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(d)
      .reduce((a, x) => ((a[x.type] = x.value), a), {});
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - d.getTime();
  }
  function clock() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .reduce((a, x) => ((a[x.type] = x.value), a), {});
    const at = (h, mi) => {
      const g = Date.UTC(+parts.year, +parts.month - 1, +parts.day, h, mi);
      return new Date(g - nyOffset(new Date(g)));
    };
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const f = (d) => d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
    const items = [
      ["Market opens", 9, 30, "This is the only time you can buy or sell at all — nothing works before this on a real exchange."],
      ["Earliest entry (skill rule)", 9, 45, "The skill waits a full 15 minutes after the open before looking for a breakout, so the first wild swings settle down first."],
      ["Sell everything by", 15, 55, "Day traders close every position before this time so nothing is held overnight, where news or other markets could cause a gap."],
      ["Market closes", 16, 0, "After this, the stock can't be bought or sold again until the next trading day (ignoring riskier, thinner after-hours trading)."],
    ];
    $("clock").innerHTML =
      items
        .map((i) => `<div><span class="note">${i[0]}${info(i[3])}</span><b>${f(at(i[1], i[2]))}</b><span class="note">${i[1] > 12 ? i[1] - 12 : i[1]}:${String(i[2]).padStart(2, "0")} ${i[1] >= 12 ? "pm" : "am"} in New York</span></div>`)
        .join("") +
      `<p class="note" style="grid-column:1/-1;margin:0">Your time zone: ${tz}. Closed on weekends and US holidays.</p>`;
  }

  const words = [
    ["Ticker", "A stock's short code. TSLA is Tesla, AAPL is Apple."],
    ["Candle", "One block of time on the chart (here 5 minutes) showing where the price opened, closed, and its high and low."],
    ["Opening range", "The highest and lowest price in the first 15 minutes of the day. The yellow box."],
    ["Breakout", "When a candle closes above that range. That's the signal these skills watch for."],
    ["Stop-loss", "A price where you sell automatically to cap your loss. The red line."],
    ["Target", "A price where you sell to take the profit. The green line."],
    ["R (risk)", "Buy price minus stop: what you lose per share if wrong. A 2R target aims to win twice that."],
    ["Bracket order", "One order that buys and also places the stop and the target, so the exit is automatic."],
    ["Day trade", "Buying and selling the same stock on the same day. Nothing is held overnight."],
    ["Paper trading", "Trading with pretend money in a real market to practise. Always start here."],
    ["Spread", "The small gap between the buy and sell price. It's a hidden cost on every trade."],
    ["Watchlist", "Your shortlist of stocks to keep an eye on today."],
  ];
  const glossEl = $("gloss");
  if (glossEl) glossEl.innerHTML = words.map((w) => `<div><dt>${w[0]}</dt><dd>${w[1]}</dd></div>`).join("");

  /* ---------- Pattern-spotting gallery (hand-drawn, deterministic
     textbook shapes — not real stocks, just clear illustrations) ---------- */
  const patterns = [
    {
      tag: "good", tagLabel: "Promising",
      title: "Clean opening-range breakout",
      points: Array.from({ length: 40 }, (_, i) => (i < 24 ? 0.42 + Math.sin(i * 0.8) * 0.04 : 0.42 + (i - 23) * 0.022)),
      why: "Price sits quietly in a range, then breaks clearly above it. That gives an obvious entry (just above the range) and an obvious stop (back inside it) — exactly what the Scanner and Entry skills watch for.",
    },
    {
      tag: "good", tagLabel: "Promising",
      title: "Flag after a strong move",
      points: Array.from({ length: 40 }, (_, i) => (i < 10 ? 0.15 + i * 0.065 : i < 28 ? 0.8 - Math.sin((i - 10) * 0.5) * 0.05 : 0.78 + (i - 28) * 0.018)),
      why: "A sharp rise, then a small calm pause or drift sideways (the 'flag'), before continuing. The pause shows buyers catching their breath, not fleeing — often a safer entry than chasing the first spike.",
    },
    {
      tag: "caution", tagLabel: "Tempting but risky",
      title: "Oversold bounce",
      points: Array.from({ length: 40 }, (_, i) => (i < 20 ? 0.8 - i * 0.027 : 0.26 + (i - 20) * 0.012)),
      why: "A sharp drop followed by a small bounce. It's tempting to buy because it \"feels cheap\" — but catching a falling stock is one of the riskiest beginner mistakes. There's no level yet that says the fall is actually over.",
    },
    {
      tag: "bad", tagLabel: "Avoid",
      title: "Choppy, no clear direction",
      points: Array.from({ length: 40 }, (_, i) => 0.5 + Math.sin(i * 0.9) * 0.14 + Math.sin(i * 2.4) * 0.06),
      why: "Price just wanders sideways with no real trend. There's no sensible place to put a stop that isn't right in the middle of the noise — if you can't draw a clean line, there's no edge here.",
    },
    {
      tag: "bad", tagLabel: "Avoid",
      title: "Gap down at the open",
      points: Array.from({ length: 40 }, (_, i) => (i === 0 ? 0.7 : i < 3 ? 0.4 : 0.4 - (i - 3) * 0.004 + Math.sin(i) * 0.02)),
      why: "The stock opens sharply below yesterday's close (the break in the line) — usually news-driven and unpredictable. Many experienced traders skip gapped stocks entirely rather than guess which way they'll keep moving.",
    },
    {
      tag: "bad", tagLabel: "Avoid",
      title: "Meme-style vertical spike",
      points: Array.from({ length: 40 }, (_, i) => (i < 24 ? 0.25 + Math.sin(i * 0.6) * 0.03 : i < 29 ? 0.25 + (i - 23) * 0.14 : 0.95 - (i - 28) * 0.06)),
      why: "A sudden vertical jump, almost always followed by an equally sudden crash. Buying into a spike like this is pure FOMO — by the time it looks exciting, the move that made it exciting is usually already over.",
    },
  ];

  function miniSparkline(points, colorVar) {
    const W = 300, H = 110, pad = 6;
    const lo = Math.min(...points), hi = Math.max(...points);
    const X = (i) => pad + (i * (W - pad * 2)) / (points.length - 1);
    const Y = (v) => pad + ((hi - v) / (hi - lo || 1)) * (H - pad * 2);
    const d = points.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join(" ");
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${colorVar}" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
  }

  function renderPatternGallery() {
    const el = $("patternGrid");
    if (!el) return;
    const colorByTag = { good: "var(--green)", caution: "var(--amber)", bad: "var(--red)" };
    el.innerHTML = patterns
      .map(
        (p) => `
        <div class="pattern-card">
          <span class="pattern-tag ${p.tag}">${p.tagLabel}</span>
          <h3 style="margin:0;">${p.title}</h3>
          <div class="fig2">${miniSparkline(p.points, colorByTag[p.tag])}</div>
          <p class="note">${p.why}</p>
        </div>`
      )
      .join("");
  }

  /* ---------- Practice simulator: real prices + news, fake cash.
     The only fetching on this page — everything else stays synthetic. ---------- */
  const tickers = [
    { id: "TSLA", desc: "Tesla — electric vehicles & energy" },
    { id: "AAPL", desc: "Apple — consumer electronics" },
    { id: "NVDA", desc: "Nvidia — AI chips & GPUs" },
    { id: "MSFT", desc: "Microsoft — software & cloud" },
    { id: "AMZN", desc: "Amazon — e-commerce & cloud" },
    { id: "GOOGL", desc: "Alphabet (Google) — search & ads" },
    { id: "META", desc: "Meta — social media & ads" },
    { id: "AMD", desc: "Advanced Micro Devices — chips" },
  ];
  let simTickerId = null;
  let simState = null;
  let simPollId = null;

  function renderTickerGrid() {
    const el = $("tickerGrid");
    if (!el) return;
    el.innerHTML = tickers
      .map((t) => `<button type="button" class="ticker-btn" data-tk="${t.id}" aria-pressed="${t.id === simTickerId}"><b>${t.id}</b><span>${t.desc}</span></button>`)
      .join("");
    el.querySelectorAll("[data-tk]").forEach((btn) => {
      btn.addEventListener("click", () => {
        simTickerId = btn.dataset.tk;
        el.querySelectorAll("[data-tk]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tk === simTickerId)));
        $("simPickNote").textContent = `${simTickerId} picked. Set your cash and go.`;
      });
    });
  }

  async function fetchQuote(symbol) {
    const res = await fetch(`/api/stock-quote?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Couldn't load that stock's price.");
    return data;
  }

  async function fetchNews(symbol) {
    const el = $("newsPanel");
    try {
      const res = await fetch(`/api/stock-news?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't load news.");
      if (!data.items.length) { el.innerHTML = `<p class="note">No recent headlines turned up for ${symbol}.</p>`; return; }
      el.innerHTML = data.items
        .map((n) => {
          const when = n.date ? new Date(n.date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
          return `<div class="news-item"><a href="${n.link}" target="_blank" rel="noopener">${n.title}</a><span class="src">${n.source}${when ? " · " + when : ""}</span></div>`;
        })
        .join("");
    } catch (err) {
      el.innerHTML = `<p class="note">Couldn't load news right now (${err.message}).</p>`;
    }
  }

  function simDrawChart() {
    const svg = $("simChart");
    if (!svg || !simState || !simState.history.length) return;
    const W = svg.clientWidth || 600, H = svg.clientHeight || 220;
    if (!W || !H) return;
    const prices = simState.history.map((p) => p.c);
    const lo = Math.min(...prices) * 0.998, hi = Math.max(...prices) * 1.002;
    const pad = { l: 10, r: 10, t: 14, b: 14 };
    const n = Math.max(1, simState.history.length - 1);
    const X = (i) => pad.l + (i * (W - pad.l - pad.r)) / n;
    const Y = (v) => pad.t + ((hi - v) / (hi - lo || 1)) * (H - pad.t - pad.b);
    const d = simState.history.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.c).toFixed(1)).join(" ");
    const avgLine = simState.shares > 0
      ? `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(simState.avgCost)}" y2="${Y(simState.avgCost)}" stroke="var(--blue)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${pad.l + 4}" y="${Y(simState.avgCost) - 5}" style="fill:var(--blue);font-weight:600;font-size:12px">your avg cost ${simState.avgCost.toFixed(2)}</text>`
      : "";
    svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="${X(simState.history.length - 1)}" cy="${Y(prices[prices.length - 1])}" r="4.5" fill="var(--blue)"/>
      ${avgLine}`;
  }

  function simUpdateStats() {
    if (!simState) return;
    const price = simState.livePrice;
    const equity = simState.cash + simState.shares * price;
    const unreal = simState.shares * (price - simState.avgCost);
    const ret = ((equity - simState.startCash) / simState.startCash) * 100;
    const stats = [
      ["Price", "$" + price.toFixed(2)],
      ["Shares held", String(simState.shares)],
      ["Cash left", money(simState.cash)],
      ["Unrealized P&L", (unreal >= 0 ? "+" : "") + money(unreal)],
      ["Total equity", money(equity)],
      ["Return so far", (ret >= 0 ? "+" : "") + ret.toFixed(1) + "%"],
    ];
    $("simStats").innerHTML = stats.map((s) => `<div><span class="note">${s[0]}</span><b>${s[1]}</b></div>`).join("");
    $("simClock").textContent = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function simLog(text) {
    const el = $("simLog");
    const row = document.createElement("div");
    row.innerHTML = `<span>${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span><b>${text}</b>`;
    el.prepend(row);
  }

  function renderMarketBanner() {
    const el = $("marketBanner");
    if (!el || !simState) return;
    if (simState.isOpen) {
      el.className = "market-banner open";
      el.textContent = "Market is open right now — this price is live (and lightly delayed).";
    } else {
      el.className = "market-banner closed";
      el.textContent = "Market is closed right now — showing the most recent price and today's session. It won't move again until the next US market open (9:30am–4:00pm ET, weekdays).";
    }
  }

  async function startSession() {
    if (!simTickerId) { $("simPickNote").textContent = "Pick a stock above first."; return; }
    const startCash = Math.max(100, +$("simCash").value || 5000);
    $("simPickNote").textContent = "";
    $("simStart").disabled = true;
    $("simStart").textContent = "Loading real price…";
    try {
      const quote = await fetchQuote(simTickerId);
      simState = {
        symbol: simTickerId, startCash, cash: startCash, shares: 0, avgCost: 0, realized: 0,
        tradeCount: 0, wins: 0, losses: 0,
        history: quote.candles, livePrice: quote.price, isOpen: quote.isOpen,
      };
      $("simTickerName").textContent = `${quote.symbol} — ${quote.name}`;
      $("simLive").classList.add("running");
      $("simSummary").style.display = "none";
      $("simLog").innerHTML = "";
      $("simMsg").textContent = "";
      $("simQty").value = 1;
      $("simBuy").disabled = false;
      $("simSell").disabled = false;
      $("simQty").disabled = false;
      renderMarketBanner();
      simUpdateStats();
      simDrawChart();
      fetchNews(simTickerId);
      if (simPollId) clearInterval(simPollId);
      simPollId = setInterval(simPoll, 20000);
    } catch (err) {
      $("simPickNote").textContent = `Couldn't start: ${err.message}`;
    } finally {
      $("simStart").disabled = false;
      $("simStart").textContent = "Start watching →";
    }
  }

  async function simPoll() {
    if (!simState) return;
    try {
      const quote = await fetchQuote(simState.symbol);
      simState.livePrice = quote.price;
      simState.isOpen = quote.isOpen;
      const lastKnown = simState.history[simState.history.length - 1];
      const freshCandles = quote.candles.filter((c) => !lastKnown || c.t > lastKnown.t);
      if (freshCandles.length) simState.history.push(...freshCandles);
      renderMarketBanner();
      simUpdateStats();
      simDrawChart();
    } catch {
      /* a single missed poll isn't worth interrupting the session for */
    }
  }

  function simBuy() {
    if (!simState) return;
    const qty = Math.max(1, Math.floor(+$("simQty").value || 1));
    const price = simState.livePrice;
    const cost = qty * price;
    if (cost > simState.cash) { $("simMsg").textContent = `Not enough cash — that would cost ${money(cost)}.`; return; }
    simState.avgCost = (simState.avgCost * simState.shares + price * qty) / (simState.shares + qty);
    simState.shares += qty;
    simState.cash -= cost;
    simState.tradeCount++;
    $("simMsg").textContent = "";
    simLog(`Bought ${qty} @ $${price.toFixed(2)}`);
    simUpdateStats();
    simDrawChart();
  }

  function simSellAll() {
    if (!simState || simState.shares <= 0) { $("simMsg").textContent = "You don't hold any shares to sell."; return; }
    const price = simState.livePrice;
    const proceeds = simState.shares * price;
    const gain = simState.shares * (price - simState.avgCost);
    if (gain >= 0) simState.wins++; else simState.losses++;
    simState.realized += gain;
    simLog(`Sold ${simState.shares} @ $${price.toFixed(2)} (${gain >= 0 ? "+" : ""}${money(gain)})`);
    simState.cash += proceeds;
    simState.shares = 0;
    simState.avgCost = 0;
    $("simMsg").textContent = "";
    simUpdateStats();
    simDrawChart();
  }

  function endSession() {
    if (!simState) return;
    if (simPollId) { clearInterval(simPollId); simPollId = null; }
    if (simState.shares > 0) {
      simLog(`Sold to end the session`);
      simSellAll();
    }
    $("simBuy").disabled = true;
    $("simSell").disabled = true;
    $("simQty").disabled = true;
    const equity = simState.cash;
    const retDollar = equity - simState.startCash;
    const retPct = (retDollar / simState.startCash) * 100;
    const lessons = [];
    if (simState.tradeCount === 0) lessons.push("You watched without trading at all — that's a perfectly good first practice run. Not trading is itself a valid decision.");
    if (simState.tradeCount > 0 && retPct < 0) lessons.push("You finished down this round — that happens, including on setups that looked fine going in. This is exactly why position sizing (the calculator above) matters more than any single trade's outcome.");
    if (simState.tradeCount > 0 && retPct >= 0) lessons.push("A winning pretend session is a nice feeling, but one lucky run on one real stock proves very little. Compare this to the odds you saw in the Time Machine demo — a strategy needs an edge over many trades, not one good result.");
    if (simState.tradeCount >= 4) lessons.push("You traded quite a few times in one short session — in real trading, each trade usually carries a real cost (the spread), which eats into results exactly like rule 5 in the lessons below.");
    $("simSummary").style.display = "block";
    $("simSummary").innerHTML = `
      <h3>Session over — here's how it went</h3>
      <div class="rows">
        <span>Started with</span><span>${money(simState.startCash)}</span>
        <span>Ended with</span><span>${money(equity)}</span>
        <span>Return</span><span>${retDollar >= 0 ? "+" : ""}${money(retDollar)} (${retPct >= 0 ? "+" : ""}${retPct.toFixed(1)}%)</span>
        <span>Trades made</span><span>${simState.tradeCount}</span>
        <span>Wins / losses</span><span>${simState.wins} / ${simState.losses}</span>
      </div>
      <p class="note" style="margin-top:10px;"><b>What to take from this:</b></p>
      ${lessons.map((l) => `<p class="note">• ${l}</p>`).join("")}
      <button type="button" class="ghost" id="simAgain" style="margin-top:10px;">Run it again</button>
    `;
    $("simAgain").onclick = () => { $("simSummary").style.display = "none"; startSession(); };
  }

  const simStartBtn = $("simStart");
  if (simStartBtn) simStartBtn.addEventListener("click", startSession);
  const simEndBtn = $("simEnd");
  if (simEndBtn) simEndBtn.addEventListener("click", endSession);
  const simBuyBtn = $("simBuy");
  if (simBuyBtn) simBuyBtn.addEventListener("click", simBuy);
  const simSellBtn = $("simSell");
  if (simSellBtn) simSellBtn.addEventListener("click", simSellAll);
  const simChartEl = $("simChart");
  if (simChartEl) new ResizeObserver(() => simDrawChart()).observe(simChartEl);

  const calcForm = $("calc");
  if (calcForm) {
    calcForm.addEventListener("input", calc);
    calcForm.addEventListener("submit", (e) => e.preventDefault());
  }

  initTooltips();
  renderLine();
  renderTickerGrid();
  renderPatternGallery();
  calc();
  clock();
  sim();
})();
