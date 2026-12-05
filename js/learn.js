/* Day Trade Trainer (/learn) — client-side only, no data fetching.
   Position-size calculator, illustrative trade chart, 8-step skill
   line, a simplified Monte Carlo "Time Machine" demo, NYSE hours in
   the viewer's local time, and a glossary. Ported from the standalone
   "Day Trade Trainer.html" page into this project's /learn route. */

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
      ["Cost", money(q * E)],
      ["Stop-loss", money(stop)],
      ["Target", money(target)],
      ["Risk per share", money(Math.max(0, risk))],
      ["Lose at the stop", money(q * Math.max(0, risk))],
      ["Win at the target", money(q * tm * Math.max(0, risk))],
      ["Limit that decided it", lim[0][0]],
    ];
    $("rows").innerHTML = rows.map((r) => `<span>${r[0]}</span><span>${r[1]}</span>`).join("");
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
    const items = [["Market opens", 9, 30], ["Earliest entry (skill rule)", 9, 45], ["Sell everything by", 15, 55], ["Market closes", 16, 0]];
    $("clock").innerHTML =
      items
        .map((i) => `<div><span class="note">${i[0]}</span><b>${f(at(i[1], i[2]))}</b><span class="note">${i[1] > 12 ? i[1] - 12 : i[1]}:${String(i[2]).padStart(2, "0")} ${i[1] >= 12 ? "pm" : "am"} in New York</span></div>`)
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

  const calcForm = $("calc");
  if (calcForm) {
    calcForm.addEventListener("input", calc);
    calcForm.addEventListener("submit", (e) => e.preventDefault());
  }

  renderLine();
  calc();
  clock();
  sim();
})();
