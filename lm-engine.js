/**
 * CLT Buyers — LM Scoreboard time-lens engine  (lm-engine.js)
 * ===========================================================
 * Pure, framework-free. Runs in the browser (dashboard) and in Node (tests).
 * Consumes the scoped payload from Code-LM.gs and computes every metric across
 * FOUR LENSES — today / week / month / quarter (+ ytd) — each as:
 *     { current, comparison, comparePct, trend[], bar, paceState }
 * where `comparison` is SAME-POINT-IN-PERIOD (WTD vs last-week-through-the-
 * same-weekday, MTD vs same-day-last-month, …), never an unfair full-period.
 *
 * Pace bar here is the TRAILING-AVERAGE bar (Part 3a). The fixed-target bar
 * (Part 3b) and streaks/PRs are layered on in Part 3 via the hooks marked TODO.
 *
 * Weeks are Monday–Sunday to match the in-sheet LM Dashboard.
 */
(function (root) {
  'use strict';

  /* ---------------- date helpers ---------------- */
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    var s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) { var iso = new Date(s); return isNaN(iso.getTime()) ? null : iso; }
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
    if (m) {
      var mo = +m[1], da = +m[2], yr = +m[3], hh = m[4] ? +m[4] : 0, mi = m[5] ? +m[5] : 0, se = m[6] ? +m[6] : 0, ap = m[7];
      if (ap) { ap = ap.toUpperCase(); if (ap === 'PM' && hh < 12) hh += 12; if (ap === 'AM' && hh === 12) hh = 0; }
      return new Date(yr, mo - 1, da, hh, mi, se);
    }
    var d = new Date(s); return isNaN(d.getTime()) ? null : d;
  }
  function sod(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function eod(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function mondayOf(d) { var x = sod(d); return addDays(x, -(((x.getDay() + 6) % 7))); } // Mon=0
  function lastDay(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function within(d, w) { return d != null && d.getTime() >= w.start.getTime() && d.getTime() <= w.end.getTime(); }

  var LENSES = ['today', 'week', 'month', 'quarter', 'ytd'];

  // Current-period window [start, asOf], capped at end-of-asOf-day.
  function lensWindow(asOf, lens) {
    var end = eod(asOf), s;
    if (lens === 'today') s = sod(asOf);
    else if (lens === 'week') s = mondayOf(asOf);
    else if (lens === 'month') s = new Date(asOf.getFullYear(), asOf.getMonth(), 1);
    else if (lens === 'quarter') s = new Date(asOf.getFullYear(), Math.floor(asOf.getMonth() / 3) * 3, 1);
    else s = new Date(asOf.getFullYear(), 0, 1); // ytd
    return { start: s, end: end };
  }

  // Shift the as-of point back k whole periods, preserving point-in-period.
  function shiftAsOf(asOf, lens, k) {
    if (lens === 'today') return addDays(asOf, -k);
    if (lens === 'week') return addDays(asOf, -7 * k);
    if (lens === 'month') { var y = asOf.getFullYear(), mo = asOf.getMonth() - k; var d = new Date(y, mo, 1); return new Date(d.getFullYear(), d.getMonth(), Math.min(asOf.getDate(), lastDay(d.getFullYear(), d.getMonth())), asOf.getHours(), asOf.getMinutes()); }
    if (lens === 'quarter') { var d2 = new Date(asOf.getFullYear(), asOf.getMonth() - 3 * k, 1); return new Date(d2.getFullYear(), d2.getMonth(), Math.min(asOf.getDate(), lastDay(d2.getFullYear(), d2.getMonth())), asOf.getHours(), asOf.getMinutes()); }
    return new Date(asOf.getFullYear() - k, asOf.getMonth(), asOf.getDate()); // ytd
  }
  function priorWindow(asOf, lens) { return lensWindow(shiftAsOf(asOf, lens, 1), lens); }

  /* ---------------- series aggregation ---------------- */
  // points: [{date:Date, value:Number}]
  function aggIn(points, w, mode) {
    var sum = 0, n = 0;
    for (var i = 0; i < points.length; i++) {
      if (within(points[i].date, w)) { sum += (+points[i].value || 0); n++; }
    }
    if (mode === 'avg') return n ? sum / n : null;
    if (mode === 'count') return n;
    return sum; // 'sum'
  }
  function dataSpan(points) {
    var lo = null, hi = null;
    for (var i = 0; i < points.length; i++) { var d = points[i].date; if (!d) continue; if (!lo || d < lo) lo = d; if (!hi || d > hi) hi = d; }
    return { lo: lo, hi: hi };
  }
  // Latest day (start-of-day) with data on or before asOf — used to anchor the
  // TODAY lens to the most recent COMPLETE day. The sheet's daily-aggregated
  // tabs (Calls) post yesterday's totals next morning, so "today" shows the
  // latest closed day; live-today is watched in GHL, not here.
  function latestDay(points, asOf) {
    var cap = sod(asOf).getTime(), best = null;
    for (var i = 0; i < points.length; i++) { var d = points[i].date; if (!d) continue; var dd = sod(d); if (dd.getTime() <= cap && (!best || dd > best)) best = dd; }
    return best;
  }
  // TODAY lens: live metrics read the ACTUAL current day (through this moment).
  // Only `lagged` metrics (calls/talk-time — posted once daily by the routine)
  // fall back to the latest posted day, flagged so the UI can label it honestly.
  function anchorFor(points, asOf, lens, lagged) {
    if (lens !== 'today') return { asOf: asOf, anchorDate: null, lagged: false };
    if (!lagged) return { asOf: asOf, anchorDate: sod(asOf), lagged: false }; // live: today, real-time
    var ld = latestDay(points, asOf);
    if (!ld) return { asOf: asOf, anchorDate: sod(asOf), lagged: false };
    return { asOf: eod(ld), anchorDate: ld, lagged: sod(ld).getTime() < sod(asOf).getTime() };
  }

  // Trailing-average bar: mean over last N comparable periods (same point-in-period),
  // skipping periods entirely outside the data span (so pre-start zeros don't drag it).
  // A null is an 'avg' period with no rows (a weekend day, an empty quarter): it has no reading, and
  // counted as 0 it would pull a lower-is-better bar under a steady LM and read them red. Same rule as ratioLens.
  function trailingBar(points, asOf, lens, mode, N) {
    var span = dataSpan(points); if (!span.lo) return null;
    var vals = [];
    for (var k = 1; k <= N; k++) {
      var w = lensWindow(shiftAsOf(asOf, lens, k), lens);
      if (w.end < span.lo || w.start > span.hi) continue; // period has no data coverage at all
      var v = aggIn(points, w, mode);
      if (v != null) vals.push(v);
    }
    if (!vals.length) return null;
    var s = 0; for (var j = 0; j < vals.length; j++) s += vals[j];
    return s / vals.length;
  }

  /* Lower is better: speed-to-lead and Jordan's AM clocks (J1 hours 5.1→offer, J6-J8 cards stuck
     or overdue, which land with the P4 scorecard). The one list: lm-gamify reads it too. */
  var LOWER_IS_BETTER = { speed: true, j1: true, j6: true, j7: true, j8: true };
  function lowerIsBetter(key) { return LOWER_IS_BETTER[String(key == null ? '' : key).toLowerCase()] === true; }

  // `lower`: beating the bar means coming in UNDER it. No current value = no read, never a colour.
  function paceState(current, bar, lower) {
    if (bar == null || !isFinite(bar) || bar === 0 || current == null) return 'none';
    var r = lower ? bar / current : current / bar;
    if (r >= 1.0) return 'ahead';   // green
    if (r >= 0.9) return 'on';      // amber
    return 'behind';                // red
  }

  // Whole calendar period containing d (week Mon-Sun, month 1st-last, quarter 3 months).
  function wholeWindow(d, lens) {
    var w = lensWindow(d, lens);
    var full = (lens === 'week') ? eod(addDays(w.start, 6))
             : (lens === 'month') ? eod(new Date(w.start.getFullYear(), w.start.getMonth() + 1, 0))
             : (lens === 'quarter') ? eod(new Date(w.start.getFullYear(), w.start.getMonth() + 3, 0))
             : w.end;
    return { start: w.start, end: full };
  }
  function daysBetween(a, b) { return Math.round((sod(b) - sod(a)) / 86400000) + 1; }

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Label one trend period by the lens granularity (uniform x-axis per lens).
  function periodLabel(s, lens) {
    if (lens === 'month') return MON[s.getMonth()];
    if (lens === 'quarter') return 'Q' + (Math.floor(s.getMonth() / 3) + 1) + " '" + String(s.getFullYear()).slice(2);
    return (s.getMonth() + 1) + '/' + s.getDate(); // week → week-of M/D ; (today handled below)
  }
  // Trend buckets: each lens plots PERIODS OF ITS OWN GRANULARITY — day lens =
  // individual days, week = each week, month = each month, quarter = each quarter.
  // With spanLo (the LM's global start date) the axis reaches back exactly to the
  // period containing it (capped), so EVERY metric's graph shares one x-axis that
  // starts at the LM's start — a partial first month/quarter still gets its bar.
  function trendBuckets(asOf, lens, spanLo) {
    var out = [], i;
    if (lens === 'today') { for (i = 13; i >= 0; i--) { var dd = addDays(asOf, -i); out.push({ label: (dd.getMonth() + 1) + '/' + dd.getDate(), start: sod(dd), end: eod(dd) }); } return out; }
    if (lens === 'ytd') { for (i = 0; i <= asOf.getMonth(); i++) { var ms = new Date(asOf.getFullYear(), i, 1); var me = new Date(asOf.getFullYear(), i + 1, 0); out.push({ label: MON[i], start: ms, end: eod(me < asOf ? me : asOf) }); } return out; }
    // week / month / quarter → WHOLE periods of that granularity, oldest→newest,
    // back to spanLo's period (or the legacy fixed N without a spanLo). lensWindow()
    // caps end at the point-in-period (right for vs-comparisons, wrong for graph
    // buckets): a prior bucket must span its FULL period or "Jun" plots June 1-3.
    var N = (lens === 'week') ? 9 : (lens === 'month') ? 6 : 5;
    var CAP = (lens === 'week') ? 12 : (lens === 'month') ? 12 : 8;
    if (spanLo) {
      for (var back = 0; back < CAP; back++) { if (wholeWindow(shiftAsOf(asOf, lens, back), lens).start <= spanLo) break; }
      N = Math.min(CAP, back + 1);
    }
    for (var k = N - 1; k >= 0; k--) {
      var w = wholeWindow(shiftAsOf(asOf, lens, k), lens);
      out.push({ label: periodLabel(w.start, lens), start: w.start, end: (k === 0 ? eod(asOf) : w.end) });
    }
    return out;
  }

  /* ---------------- a flow/avg metric across one lens ---------------- */
  function metricLens(points, asOf, lens, mode, N, lagged, spanLo, key) {
    mode = mode || 'sum'; N = N || 4;
    var a = anchorFor(points, asOf, lens, lagged), at = a.asOf, nb = (lens === 'today') ? 14 : N;
    var cur = aggIn(points, lensWindow(at, lens), mode);
    var sp = dataSpan(points);
    var lo = spanLo || sp.lo;
    // vs-period: exact point-in-period when the prior period is fully covered by
    // data. When the LM STARTED mid-prior-period (e.g. Q3 vs a Q2 begun 4/22),
    // the point-in-period window predates their start and reads a useless 0 —
    // instead compare against the prior period's PACE: its per-day rate over the
    // covered stretch × days elapsed this period. Flagged comparisonEst.
    var pw = priorWindow(at, lens), cmp, cmpEst = false;
    if (lo && pw.start < lo && lens !== 'today') {
      var fullPrior = wholeWindow(shiftAsOf(at, lens, 1), lens);
      var covStart = lo > fullPrior.start ? lo : fullPrior.start;
      if (covStart > fullPrior.end) { cmp = null; }
      else if (mode === 'sum') {
        var rate = aggIn(points, { start: covStart, end: fullPrior.end }, 'sum') / daysBetween(covStart, fullPrior.end);
        cmp = Math.round(rate * daysBetween(lensWindow(at, lens).start, at) * 10) / 10;
        cmpEst = true;
      } else { cmp = aggIn(points, { start: covStart, end: fullPrior.end }, mode); cmpEst = cmp != null; }
    } else { cmp = aggIn(points, pw, mode); }
    var bar = trailingBar(points, at, lens, mode, nb);
    var buckets = trendBuckets(at, lens, spanLo).filter(function (b) { return !lo || b.end >= lo; }).map(function (b) { return { label: b.label, value: aggIn(points, b, mode) }; });
    var pct = (cmp == null || cmp === 0) ? null : ((cur - cmp) / cmp);
    return { current: cur, comparison: cmp, comparisonEst: cmpEst, comparePct: pct, bar: bar, paceState: paceState(cur, bar, lowerIsBetter(key)), trend: buckets, anchorDate: a.anchorDate, lagged: a.lagged };
  }

  // Ratio metric (num/den) across one lens — show rate, lead→appt, appt→contract.
  // Both sides come from ONE population (the caller's job: same role tag, same tab) and the rate
  // never reads above 100%. A count can still outrun its base inside a window (the Showed lands a
  // month after its Confirmed): `capped` says so, and each trend bucket carries its own num + den,
  // so a chart of "the counts behind the %" can never show a different population from the rate.
  function ratioLens(numPts, denPts, asOf, lens, N, lagged, spanLo) {
    N = N || 4;
    var an = anchorFor(denPts, asOf, lens, lagged), at = an.asOf;
    function ratio(w) { var d = aggIn(denPts, w, 'sum'); return d ? Math.min(1, aggIn(numPts, w, 'sum') / d) : null; }
    var cw = lensWindow(at, lens), cwDen = aggIn(denPts, cw, 'sum'), capped = cwDen > 0 && aggIn(numPts, cw, 'sum') > cwDen;
    var cur = ratio(cw);
    var span = dataSpan(denPts);
    var lo = spanLo || span.lo;
    // ratios are scale-free: when the prior point-in-period predates the LM's
    // start, compare against the ratio over the covered stretch of that period.
    var pw = priorWindow(at, lens), cmp, cmpEst = false;
    if (lo && pw.start < lo && lens !== 'today') {
      var fullPrior = wholeWindow(shiftAsOf(at, lens, 1), lens);
      var covStart = lo > fullPrior.start ? lo : fullPrior.start;
      cmp = covStart > fullPrior.end ? null : ratio({ start: covStart, end: fullPrior.end });
      cmpEst = cmp != null;
    } else { cmp = ratio(pw); }
    var vals = [];
    if (span.lo) for (var k = 1; k <= N; k++) { var w = lensWindow(shiftAsOf(at, lens, k), lens); if (w.end < span.lo || w.start > span.hi) continue; var r = ratio(w); if (r != null) vals.push(r); }
    var bar = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
    var buckets = trendBuckets(at, lens, spanLo).filter(function (b) { return !lo || b.end >= lo; }).map(function (b) { return { label: b.label, value: ratio(b), num: aggIn(numPts, b, 'sum'), den: aggIn(denPts, b, 'sum') }; });
    var pct = (cmp == null || cmp === 0) ? null : ((cur - cmp) / cmp);
    return { current: cur, comparison: cmp, comparisonEst: cmpEst, comparePct: pct, bar: bar, paceState: paceState(cur, bar), capped: capped, trend: buckets, anchorDate: an.anchorDate, lagged: an.lagged };
  }

  /* ---------------- parse the scoped payload ---------------- */
  function colIndexer(header) {
    // Exact match first; then prefix match so a human-relabeled header like
    // "Conversations (75+ sec)" still resolves for 'Conversations' instead of
    // silently zeroing every metric that reads the column.
    return function (name) {
      var want = name.toLowerCase();
      for (var i = 0; i < header.length; i++) { if (String(header[i]).toLowerCase().trim() === want) return i; }
      for (var j = 0; j < header.length; j++) { if (String(header[j]).toLowerCase().trim().indexOf(want) === 0) return j; }
      return -1;
    };
  }
  function rowsOf(tab) { return (tab && tab.length > 1) ? tab.slice(1) : []; }

  /* ROLE TAGS (D1). Code-LM.gs marks every deal row with a trailing `_as`: 'LM', 'AM', 'LM,AM', on
     Closings also 'DM'. Blank = a RECORD row, someone else's on a contact the person holds a role
     on (Michael logging a Declined): it resolves the deal's status and is never counted.
     A tab with NO `_as` column is an endpoint from before D1, where every row was the LM's, so
     the nightly and the phones read old and new payloads alike. Split on the comma, never ==. */
  function tagsOf(r, col) {
    if (col < 0) return ['LM'];
    return String(r[col] == null ? '' : r[col]).split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean);
  }
  function hasRole(row, role) { return (row.as || ['LM']).indexOf(role) > -1; }

  /* THE TEAM RULE (P0d). tabs['Team Deals'] is the person's own cards, ids only: a card they are owner or follower on, and, for the day of
     the run's stamp, a brand-new lead no run has read yet that holds a row of theirs (Michael 11/3: a same-day booking counts that day). A tagged row
     off that list reads as a record row, so contractsSigned, every other count and comp() leave it out at once, and money follows
     the LM role and the team rule. The endpoint already takes the tag off such a row; this holds for any payload that reaches the
     engine, the nightly's included. null (no tab to go by) or no key (an endpoint from before P0d) tests nothing, as before. */
  function teamIds(tab) {
    if (!Array.isArray(tab) || !tab.length) return null;
    var h = colIndexer(tab[0]), cols = [h('Opp ID'), h('Contact ID')], ids = Object.create(null);
    rowsOf(tab).forEach(function (r) { cols.forEach(function (c) { if (c > -1 && r[c]) ids[r[c]] = true; }); });
    return ids;
  }

  function parse(payload) {
    var T = payload.tabs || {};
    function tab(name) { return T[name] || [['']]; }
    var team = teamIds(T['Team Deals']);
    // The row's role tags, or none on a deal off the person's cards. `opp` is Contracts alone: the row names its own card.
    function roleTags(r, col, contact, opp) { return team && !team[contact] && !(opp && team[opp]) ? [] : tagsOf(r, col); }

    // Calls. TWO SEPARATE call-answer metrics (operator directive 2026-07-09):
    // PICKUPS = the legacy duration>0 column — activity, target 43/day —
    // header renamed on the sheet to "Dials Picked Up" (fallback: 'Connected').
    // TRUE CONNECTS = two-speaker verified reach (its own column) — diagnostic.
    var c = tab('Calls'), ci = colIndexer(c[0]);
    var pkCol = ci('Dials Picked Up'); if (pkCol < 0) pkCol = ci('Connected');
    var calls = rowsOf(c).map(function (r) {
      return { date: parseDate(r[ci('Date')]), total: +r[ci('Total Calls')] || 0, inbound: +r[ci('Inbound Calls')] || 0, outbound: +r[ci('Outbound Calls')] || 0, talk: +r[ci('Total Talk Time (min)')] || 0,
        connected: +r[pkCol] || 0, conv: +r[ci('Conversations')] || 0, deep: +r[ci('Deep Conversations')] || 0, qual: +r[ci('Qualifying Conversations')] || 0,
        tconn: +r[ci('True Connects')] || 0 };
    }).filter(function (x) { return x.date; });

    // Leads
    var l = tab('Leads'), li = colIndexer(l[0]);
    var leads = rowsOf(l).map(function (r) { return { date: parseDate(r[li('Created Date')]), source: r[li('Lead Source')], name: r[li('Contact Name')], property: r[li('Property Address')] }; }).filter(function (x) { return x.date; });

    // Appointments
    var a = tab('Appointments'), ai = colIndexer(a[0]);
    var appts = rowsOf(a).map(function (r) {
      return { conf: parseDate(r[ai('Confirmed Date')]), dispo: parseDate(r[ai('Disposition Date')]), outcome: String(r[ai('Outcome')] || '').trim(), contactId: r[ai('Contact ID')], name: r[ai('Contact Name')], property: r[ai('Property Address')], as: roleTags(r, ai('_as'), r[ai('Contact ID')]) };
    });

    // Offers
    var o = tab('Offers'), oi = colIndexer(o[0]);
    var offers = rowsOf(o).map(function (r) {
      return { made: parseDate(r[oi('Offer Made Date')]), dispo: parseDate(r[oi('Disposition Date')]), outcome: String(r[oi('Outcome')] || '').trim(), contactId: r[oi('Contact ID')], name: r[oi('Contact Name')], property: r[oi('Property Address')], as: roleTags(r, oi('_as'), r[oi('Contact ID')]) };
    });

    // Contracts
    var k = tab('Contracts'), ki = colIndexer(k[0]);
    var contracts = rowsOf(k).map(function (r) {
      var g = grossCell(r[ki('Gross Assignment Fee')]);
      return { signed: parseDate(r[ki('Signed Date')]), dispo: parseDate(r[ki('Disposition Date')]), outcome: String(r[ki('Outcome')] || '').trim(), contactId: r[ki('Contact ID')], name: r[ki('Contact Name')], property: r[ki('Property Address')], gross: g.v, grossErr: g.err, as: roleTags(r, ki('_as'), r[ki('Contact ID')], r[ki('Opportunity ID')]) };
    });

    // Closings (live) — drives EARNED at actual revenue
    var cl = tab('Closings'), cli = colIndexer(cl[0]);
    var closings = rowsOf(cl).map(function (r) {
      var g = grossCell(r[cli('Gross Assignment Fee')]);
      return { date: parseDate(r[cli('Closed')]), revenue: +String(r[cli('Revenue')] == null ? '' : r[cli('Revenue')]).replace(/[^0-9.\-]/g, '') || 0, contactId: String(r[cli('Contact ID')] || ''), name: String(r[cli('Contact Name')] || ''), gross: g.v, grossErr: g.err, as: roleTags(r, cli('_as'), r[cli('Contact ID')]) };
    }).filter(function (c) { return c.contactId || c.revenue; });

    // Whose offers and contracts these are: the AM's where the Team tab gives the person AM (Jordan
    // 'AM, LM'), else the LM's. Needs the tags: an old payload stays 'LM' whatever teamRole says.
    var tagged = ai('_as') > -1 || oi('_as') > -1 || ki('_as') > -1;
    var dealRole = (tagged && /\bAM\b/i.test(String(payload.teamRole || ''))) ? 'AM' : 'LM';

    return { calls: calls, leads: leads, appts: appts, offers: offers, contracts: contracts, closings: closings,
      fees: payload.fees || {}, stages: payload.stages || {}, goals: payload.goals || {}, splitRate: payload.splitRate || 0.10, person: payload.person,
      rates: (payload.rates && typeof payload.rates === 'object') ? payload.rates : null,
      start: startOf(T.Team, payload.person),
      teamRole: String(payload.teamRole || ''), dealRole: dealRole, payPlanSet: payload.payPlanSet === true };
  }

  /* The person's own Start Date from the Team tab (Name | ... | Start Date), start of that day. null when the tab, the row or the cell is
     missing: the deck then starts at their first activity, as before. One rule for every person, whatever their role. */
  function startOf(team, person) {
    if (!Array.isArray(team) || team.length < 2) return null;
    var h = colIndexer(team[0]), ni = h('Name'), si = h('Start Date'), want = String(person == null ? '' : person).trim().toLowerCase();
    if (ni < 0 || si < 0 || !want) return null;
    for (var i = 1; i < team.length; i++) {
      if (String(team[i][ni] == null ? '' : team[i][ni]).trim().toLowerCase() !== want) continue;
      var c = team[i][si], d = null;
      if (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(c.trim())) {   // a date cell shipped as ISO: its day on the sheet's clock, not this device's
        try { var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(c)); d = new Date(+p.slice(0, 4), +p.slice(5, 7) - 1, +p.slice(8, 10)); } catch (e) { d = parseDate(c); }
      } else d = parseDate(typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.trim()) ? (+c.slice(5, 7)) + '/' + (+c.slice(8, 10)) + '/' + c.slice(0, 4) : c);
      return d && !isNaN(d.getTime()) ? sod(d) : null;
    }
    return null;
  }

  /* ---------------- opportunity resolution (latest status wins) ---------------- */
  // rank used to break ties when two rows share a date (later stage wins)
  var STAGE_RANK = { sent: 0, made: 1, confirmed: 1, signed: 2, showed: 2, accepted: 3, declined: 3, closed: 4, cancelled: 4, 'no show': 3 };
  function resolveByContact(rows, dateKeys) {
    var by = {};
    rows.forEach(function (r) { var id = r.contactId; if (!id) return; (by[id] = by[id] || []).push(r); });
    var out = {};
    Object.keys(by).forEach(function (id) {
      var best = null;
      by[id].forEach(function (r) {
        var d = null; for (var i = 0; i < dateKeys.length; i++) { if (r[dateKeys[i]]) { d = r[dateKeys[i]]; break; } }
        var rank = STAGE_RANK[(r.outcome || '').toLowerCase()]; if (rank == null) rank = 1;
        var score = (d ? d.getTime() : 0) + rank / 100; // date dominates, rank breaks ties
        if (!best || score >= best.score) best = { row: r, score: score, date: d };
      });
      out[id] = best;
    });
    return out;
  }

  /* ---------------- comp buckets (stocks, as-of now) ---------------- */
  // A deal's fee is only "earmarked" (binding) once its DISPO opp reaches the
  // "Under Contract" stage — a buyer is locked. Before that it's projected.
  function underContract(s) { return !!(s && /under\s*contract/i.test(String(s))); }
  /* GROSS vs NET. A partner channel (Cardinal) pays its rev-share ON THE HUD, so
     the money never reaches CLT Buyers and the value entered on every tab is NET.
     The LM's split is calculated on the GROSS fee. This reads the workbook's own
     derived-gross column — it never recomputes a partner rate, so the app cannot
     disagree with the sheet. A non-numeric cell is the sheet's explicit "no rate
     on file" alarm and is carried through as an ERROR, never coerced to a number. */
  function grossCell(raw) {
    if (typeof raw === 'number') return { v: raw, err: null };
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return { v: null, err: null };
    var n = Number(s.replace(/[$,\s]/g, ''));
    return isFinite(n) ? { v: n, err: null } : { v: null, err: s };
  }
  /* The contacts a tab makes the person the LM of: any row tagged LM. */
  function lmContacts(rows) {
    var mine = {};
    rows.forEach(function (r) { if (r.contactId && hasRole(r, 'LM')) mine[r.contactId] = true; });
    return mine;
  }
  /* The contacts a tab gives the person any role on: a row tagged LM or AM. */
  function roleContacts(rows) {
    var mine = {};
    rows.forEach(function (r) { if (r.contactId && (hasRole(r, 'LM') || hasRole(r, 'AM'))) mine[r.contactId] = true; });
    return mine;
  }
  /* PAY (Michael 11/4, 12/9). With `rates` (Code-LM.gs payRates_: the person's own rate per deal, by contact) a deal pays at its own rate:
     AM 20% on a deal signed from 10/30/2026, every earlier deal 10% as AM or LM, the LM 10%, never stacked. A deal is in when it has a rate AND a row tagged LM or AM on this payload, so the
     team rule still holds here for any payload. ALL its rows stay in: filtering rows by tag would drop the Closed or Cancelled someone else
     logged, and the deal would change bucket. Without `rates` (an endpoint from before 12/9) money follows the LM role at `splitRate`, as D-5 had it. */
  function comp(ds) {
    var split = ds.splitRate, avgFee = +ds.goals.avgWholesaleFee || 0, stages = ds.stages || {}, rates = ds.rates;
    var lmDeals = lmContacts(ds.contracts), lmOffers = lmContacts(ds.offers);
    var roleDeals = roleContacts(ds.contracts), roleOffers = roleContacts(ds.offers);
    function rateOf(id) { return rates ? (+rates[id] || 0) : split; }
    var contracts = ds.contracts.filter(function (r) { return rates ? (roleDeals[r.contactId] && rateOf(r.contactId) > 0) : lmDeals[r.contactId]; });
    var offers = ds.offers.filter(function (r) { return rates ? (roleOffers[r.contactId] && rateOf(r.contactId) > 0) : lmOffers[r.contactId]; });
    var resC = resolveByContact(contracts, ['dispo', 'signed']);
    var earned = 0, earmarked = 0, projected = 0, earnedDeals = [], earmarkedDeals = [], projectedDeals = [], rateErrors = [];
    // Derived GROSS per contact, straight off the Contracts tab's computed column.
    var grossBy = {};
    contracts.forEach(function (r) {
      if (!r.contactId) return;
      if (r.grossErr) grossBy[r.contactId] = { v: null, err: r.grossErr };
      else if (r.gross != null && grossBy[r.contactId] == null) grossBy[r.contactId] = { v: r.gross, err: null };
    });
    // EARNED — actual closed revenue from the LIVE Closings tab (×split on GROSS). Live on row-add.
    // An AM or DM closing keeps its place in closedIds below and adds nothing here.
    (ds.closings || []).forEach(function (c) {
      if (rates ? !((hasRole(c, 'LM') || hasRole(c, 'AM')) && rateOf(c.contactId) > 0) : !hasRole(c, 'LM')) return;
      var rev = +c.revenue || 0; if (!rev && !c.contactId) return;
      if (c.grossErr) { rateErrors.push({ name: c.name || c.contactId, stage: 'closed', msg: c.grossErr }); return; }
      var base = (c.gross != null ? c.gross : rev), cr = rateOf(c.contactId);
      var ec = base * cr; earned += ec;
      earnedDeals.push({ name: c.name || c.contactId, fee: base, net: rev, partner: base > rev, cut: ec, rate: cr, stage: 'closed' });
    });
    var closedIds = {}; (ds.closings || []).forEach(function (c) { if (c.contactId) closedIds[c.contactId] = true; });
    Object.keys(resC).forEach(function (id) {
      var st = (resC[id].row.outcome || '').toLowerCase(), nm = resC[id].row.name, stg = stages[id] || '', realFee = +ds.fees[id] || 0, dr = rateOf(id);
      if (st === 'closed' || closedIds[id]) return;      // EARNED is sourced from the Closings tab
      if (st === 'signed') {
        // The split is on GROSS: prefer the sheet's derived gross, fall back to the stashed net.
        var g = grossBy[id];
        if (g && g.err) { rateErrors.push({ name: nm, stage: stg || 'signed', msg: g.err }); return; }
        var base = (g && g.v != null) ? g.v : realFee;
        // EARMARKED — signed AND dispo "Under Contract": the one bucket that needs the nightly stash (stage + real fee).
        if (underContract(stg)) { var mc = base * dr; earmarked += mc; earmarkedDeals.push({ name: nm, fee: base, net: realFee, partner: base > realFee, cut: mc, rate: dr, stage: stg }); }
        // PROJECTED — signed, not yet locked: LIVE from the Contracts tab. Use the real fee if the routine has stashed it, else the avg fee so a just-added deal prices immediately.
        else { var pf = base || avgFee, pc = pf * dr; projected += pc; projectedDeals.push({ name: nm, fee: pf, net: realFee, partner: realFee > 0 && pf > realFee, cut: pc, rate: dr, stage: stg || 'pre-contract', est: !realFee }); }
      }
      // cancelled → 0
    });
    // Open offers: latest offer status is "Made", and the contact is not already a contract.
    var contractIds = {}; ds.contracts.forEach(function (r) { if (r.contactId) contractIds[r.contactId] = true; });
    var resO = resolveByContact(offers, ['dispo', 'made']);
    var openOffers = [];
    Object.keys(resO).forEach(function (id) {
      if ((resO[id].row.outcome || '').toLowerCase() === 'made' && !contractIds[id]) openOffers.push({ name: resO[id].row.name, property: resO[id].row.property, contactId: id, rate: rateOf(id), est: avgFee * rateOf(id) });
    });
    var potential = openOffers.reduce(function (s, o) { return s + o.est; }, 0);
    return {
      split: split, avgFee: avgFee,
      earned: earned, earmarked: earmarked, projected: projected, potential: potential,
      totalOpportunity: earmarked + projected + potential,
      earnedDeals: earnedDeals, earmarkedDeals: earmarkedDeals, projectedDeals: projectedDeals, openOffers: openOffers,
      rateErrors: rateErrors
    };
  }

  /* ---------------- top-level model ---------------- */
  function buildModel(payload, asOfInput) {
    var ds = parse(payload);
    var asOf = asOfInput ? parseDate(asOfInput) : new Date();

    var P = {
      calls: ds.calls.map(function (c) { return { date: c.date, value: c.total }; }),
      outbound: ds.calls.map(function (c) { return { date: c.date, value: c.outbound }; }),
      talk: ds.calls.map(function (c) { return { date: c.date, value: c.talk }; }),
      conversations: ds.calls.map(function (c) { return { date: c.date, value: c.conv }; }),
      connected: ds.calls.map(function (c) { return { date: c.date, value: c.connected }; }),
      deepConv: ds.calls.map(function (c) { return { date: c.date, value: c.deep }; }),
      qualifying: ds.calls.map(function (c) { return { date: c.date, value: c.qual }; }),
      trueConnects: ds.calls.map(function (c) { return { date: c.date, value: c.tconn }; }),
      leads: ds.leads.map(function (l) { return { date: l.date, value: 1 }; }),
      // COUNTED BY ROLE TAG, never by contact: booked and showed are the LM's, offers and contracts
      // the AM's in the AM view. `dealShowed` is showed for the deal role: appt→contract's base.
      booked: ds.appts.filter(function (a) { return hasRole(a, 'LM') && a.outcome.toLowerCase() === 'confirmed'; }).map(function (a) { return { date: a.conf, value: 1 }; }),
      showed: ds.appts.filter(function (a) { return hasRole(a, 'LM') && a.outcome.toLowerCase() === 'showed'; }).map(function (a) { return { date: a.dispo, value: 1 }; }),
      dealShowed: ds.appts.filter(function (a) { return hasRole(a, ds.dealRole) && a.outcome.toLowerCase() === 'showed'; }).map(function (a) { return { date: a.dispo, value: 1 }; }),
      offersMade: ds.offers.filter(function (o) { return hasRole(o, ds.dealRole) && o.outcome.toLowerCase() === 'made' && o.made; }).map(function (o) { return { date: o.made, value: 1 }; }),
      signed: ds.contracts.filter(function (c) { return hasRole(c, ds.dealRole) && c.outcome.toLowerCase() === 'signed'; }).map(function (c) { return { date: c.signed, value: 1 }; }),
      // Speed = first HUMAN touch (call OR SMS, source=app) when the synced
      // 'Speed First Touch (min)' column exists; falls back to the legacy
      // call-only 'Speed (Min)'. Blank cells are SKIPPED, never coerced to 0
      // (rows appended before a first touch would otherwise fake a 0-min speed).
      speed: (function () { var s = (payload.tabs['Speed to Lead'] || [['']]); var si = colIndexer(s[0]); var ci = si('Speed First Touch'); if (ci < 0) ci = si('Speed (Min)'); return rowsOf(s).map(function (r) { var raw = String(r[ci] == null ? '' : r[ci]).replace(/,/g, '').trim(); return { date: parseDate(r[si('Lead Created At')]), value: raw === '' ? null : +raw }; }).filter(function (x) { return x.date && x.value != null && isFinite(x.value); }); })()
    };

    // THE PERSON'S START (Michael 12/9: "Andrew should reflect his own start date, as Jordan reflects his"). Their own Team-tab Start
    // Date, the same rule for every person: no point before it counts toward any lens, average, comparison, streak or record, and no
    // bucket before it is drawn. With no Start Date, their earliest activity across ALL core series, as before. Every graph's x-axis
    // anchors here, so a metric whose first event came later (e.g. first contract in May) still plots the same periods as the rest.
    var START = ds.start, LO = START;
    if (START) Object.keys(P).forEach(function (k) { P[k] = P[k].filter(function (x) { return x.date && x.date >= START; }); });
    if (!LO) ['calls', 'leads', 'booked', 'showed', 'offersMade', 'signed'].forEach(function (k) {
      var s = dataSpan(P[k]); if (s.lo && (!LO || s.lo < LO)) LO = s.lo;
    });

    var speedRecs0 = (function () { var s = (payload.tabs['Speed to Lead'] || [['']]); var si = colIndexer(s[0]); var ci = si('Speed First Touch'); if (ci < 0) ci = si('Speed (Min)'); var chi = si('First Touch Channel'); var vi = si('Connected (Y/N)'), bi = si('Connect Basis'); return rowsOf(s).map(function (r) { var raw = String(r[ci] == null ? '' : r[ci]).replace(/,/g, '').trim(); return { date: parseDate(r[si('Lead Created At')]), name: r[si('Contact Name')], source: r[si('Lead Source')], channel: chi < 0 ? '' : (r[chi] || ''), conn: vi < 0 ? '' : (r[vi] || ''), basis: bi < 0 ? '' : (r[bi] || ''), speed: raw === '' ? null : +raw }; }).filter(function (x) { return x.date && x.speed != null && isFinite(x.speed); }); })();
    var speedRecs = START ? speedRecs0.filter(function (r) { return r.date >= START; }) : speedRecs0;
    P.attemptedLeads = speedRecs.map(function (r) { return { date: r.date, value: 1 }; });
    // Reached's base: every Speed row created in the window, touched or not. Its reaches come off
    // the same rows, so it cannot pass 100%; over the Leads tab (another writer, another scope) it read 400%.
    P.speedLeads = (function () { var s = (payload.tabs['Speed to Lead'] || [['']]); var si = colIndexer(s[0]); return rowsOf(s).map(function (r) { return { date: parseDate(r[si('Lead Created At')]), value: 1 }; }).filter(function (x) { return x.date && (!START || x.date >= START); }); })();
    P.reachedLeads = speedRecs.filter(function (r) { return r.conn === 'Y'; }).map(function (r) { return { date: r.date, value: 1 }; });

    var lenses = {};
    LENSES.forEach(function (lens) {
      lenses[lens] = {
        calls: metricLens(P.calls, asOf, lens, 'sum', 4, true, LO),       // lagged: posted once daily
        outbound: metricLens(P.outbound, asOf, lens, 'sum', 4, true, LO), // lagged
        talkTime: metricLens(P.talk, asOf, lens, 'sum', 4, true, LO),     // lagged
        conversations: metricLens(P.conversations, asOf, lens, 'sum', 4, true, LO), // lagged: ≥75s real talks
        connected: metricLens(P.connected, asOf, lens, 'sum', 4, true, LO),         // lagged: duration>0
        deepConv: metricLens(P.deepConv, asOf, lens, 'sum', 4, true, LO),           // lagged: ≥180s
        qualifying: metricLens(P.qualifying, asOf, lens, 'sum', 4, true, LO),       // lagged: ≥600s truly-qualifying
        connectRate: ratioLens(P.conversations, P.calls, asOf, lens, 4, true, LO),  // conversations ÷ dials (lagged)
        trueConnects: metricLens(P.trueConnects, asOf, lens, 'sum', 4, true, LO),   // REACH: two-speaker verified (diagnostic)
        trueConnectRate: ratioLens(P.trueConnects, P.calls, asOf, lens, 4, true, LO), // B: DIALING EFFICIENCY — true connects ÷ DIALS
        reached: ratioLens(P.reachedLeads, P.speedLeads, asOf, lens, 4, false, dataSpan(P.attemptedLeads).lo || LO),     // A: LEAD RESPONSE — reached ÷ NEW LEADS on the Speed tab; axis starts at the funnel epoch (pre-funnel weeks would fake 0%)
        attemptConnect: ratioLens(P.reachedLeads, P.attemptedLeads, asOf, lens, 4, false, dataSpan(P.attemptedLeads).lo || LO), // C: reached ÷ ATTEMPTED leads
        leads: metricLens(P.leads, asOf, lens, 'sum', 4, false, LO),
        apptsBooked: metricLens(P.booked, asOf, lens, 'sum', 4, false, LO),
        apptsShowed: metricLens(P.showed, asOf, lens, 'sum', 4, false, LO),
        offersMade: metricLens(P.offersMade, asOf, lens, 'sum', 4, false, LO),
        contractsSigned: metricLens(P.signed, asOf, lens, 'sum', 4, false, LO),
        speed: metricLens(P.speed, asOf, lens, 'avg', 4, false, LO, 'speed'),
        showRate: ratioLens(P.showed, P.booked, asOf, lens, 4, false, LO),     // showed ÷ booked
        leadToAppt: ratioLens(P.booked, P.leads, asOf, lens, 4, false, LO),    // booked ÷ leads
        apptToContract: ratioLens(P.signed, P.dealShowed, asOf, lens, 4, false, LO) // signed ÷ SHOWED (matches in-sheet), both by the deal role
      };
    });


    // REACH (diagnostic, per lens): attempt→connect from the Speed tab's
    // Connected column, split inbound vs cold-list (MLS) — connect rate is
    // heavily source-dependent, so reach is DIAGNOSED, never gamified.
    LENSES.forEach(function (lens) {
      var w = lensWindow(asOf, lens);
      var att = 0, con = 0, est = 0, ia = 0, ic2 = 0, ca = 0, cc2 = 0, never = [];
      speedRecs.forEach(function (r) {
        if (r.date < w.start || r.date > w.end || !r.conn) return;
        att++;
        var cold = (r.source === 'MLS');
        if (cold) ca++; else ia++;
        if (r.conn === 'Y') { con++; if (cold) cc2++; else ic2++; if (r.basis === 'estimated') est++; }
        else never.push(r.name);
      });
      var newLeads = lenses[lens].leads.current || 0;
      lenses[lens].reached.reach = { newLeads: newLeads, speedLeads: aggIn(P.speedLeads, w, 'sum'), touched: att, connected: con,
        estimated: est, dials: lenses[lens].calls.current, trueConnects: lenses[lens].trueConnects.current,
        inbound: { att: ia, con: ic2 }, cold: { att: ca, con: cc2 }, never: never };
    });

    // Speed BY LEAD TYPE per lens — a blended avg mixes cold MLS list-working
    // with inbound-inquiry response and reads as one overwhelming number.
    LENSES.forEach(function (lens) {
      var w = lensWindow(asOf, lens), g = {};
      speedRecs.forEach(function (r) { if (r.date >= w.start && r.date <= w.end) { var k = r.source || '—'; (g[k] = g[k] || []).push(r.speed); } });
      lenses[lens].speed.bySource = Object.keys(g).map(function (k) {
        var v = g[k]; return { source: k, n: v.length, avg: Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length * 10) / 10 };
      }).sort(function (a, b) { return a.avg - b.avg; });
      // Per-source TREND on the same buckets/labels as speed.trend, so the
      // chart can plot one line per lead source instead of one blended line.
      // Bucket set MUST mirror metricLens exactly (spanLo for generation, then
      // filter by spanLo-or-own-data-span) or the series misalign with labels.
      var spLo = null;
      speedRecs.forEach(function (r) { if (!spLo || r.date < spLo) spLo = r.date; });
      var fLo = LO || spLo;
      var bks = trendBuckets(asOf, lens, LO).filter(function (b) { return !fLo || b.end >= fLo; });
      var srcs = {};
      speedRecs.forEach(function (r) { srcs[r.source || '—'] = (srcs[r.source || '—'] || 0) + 1; });
      lenses[lens].speed.sourceTrend = Object.keys(srcs).sort(function (a, b) { return srcs[b] - srcs[a]; }).map(function (src) {
        var per = bks.map(function (b) {
          var v = speedRecs.filter(function (r) { return (r.source || '—') === src && r.date >= b.start && r.date <= b.end; }).map(function (r) { return r.speed; });
          return v.length ? { n: v.length, avg: Math.round(v.reduce(function (a, c) { return a + c; }, 0) / v.length * 10) / 10 } : null;
        });
        return { source: src, n: srcs[src],
                 data: per.map(function (p) { return p && p.avg; }),      // plotted line
                 counts: per.map(function (p) { return p ? p.n : 0; }) }; // tooltip: leads behind each point
      });
    });

    return { person: ds.person, asOf: asOf, lenses: lenses, comp: comp(ds),
      teamRole: ds.teamRole, dealRole: ds.dealRole, payPlanSet: ds.payPlanSet,
      startDate: START || null,           // their Team Start Date; lm-view falls back to first activity
      series: P,                          // raw per-metric point series (Part 3 reads these)
      records: { leads: ds.leads, appts: ds.appts, offers: ds.offers, contracts: ds.contracts, speed: speedRecs },
      lmTargets: payload.lmTargets || [] };
  }

  var API = { buildModel: buildModel, parse: parse, metricLens: metricLens, ratioLens: ratioLens, lensWindow: lensWindow, priorWindow: priorWindow, shiftAsOf: shiftAsOf, trailingBar: trailingBar, parseDate: parseDate, comp: comp, LENSES: LENSES,
    startOf: startOf, paceState: paceState, lowerIsBetter: lowerIsBetter, hasRole: hasRole,
    aggIn: aggIn, dataSpan: dataSpan, sod: sod, eod: eod, addDays: addDays, mondayOf: mondayOf, lastDay: lastDay, anchorFor: anchorFor, latestDay: latestDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.LMEngine = API;
})(typeof self !== 'undefined' ? self : this);
