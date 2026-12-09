/* 12/9: pay per person, the two phones mirrored, each person's own start date.
 * Runs the REAL apps-script/Code-LM.gs on an in-memory workbook, feeds each person's payload to the REAL engine and to lm.html on a
 * stub DOM, and checks:
 *   - the rate rule (Michael 11/4, 12/9): the AM's 20% starts with the deal signed 10/30/2026; every earlier deal, as AM or as LM,
 *     stays at 10%; a closing with no signed date is an earlier deal; the LM gets 10%; never stacked;
 *   - no leak: Andrew's payload carries no rate, share or fee of Jordan's, and the reverse; no fee on a deal the person is not paid on;
 *   - Today & tomorrow: each phone lists only that person's own board rows for today and tomorrow;
 *   - start dates: two people with different Team Start Dates each count and draw from their own date only;
 *   - Role Scorecard history: each person's chart reads only their own rows;
 *   - the click-throughs: A13 / A8 open a graph and the list behind the number, as J13 / J10 do;
 *   - role parity: both phones carry the same screens.
 * Every name past the two Team names, every id, date and dollar here is FAKE. Run: node deck-pay-mirror.test.js */
const fs = require('fs'), vm = require('vm');
const ENG = require('./lm-engine.js');
const J = 'Jordan Mathis', A = 'Andrew Estrada', MF = 'Michael Fichman';
const TOK = { jordan: 'SET-IN-DEPLOYED-EDITOR-JORDAN', andrew: 'SET-IN-DEPLOYED-EDITOR-ANDREW' };

/* Tue 12/8/2026, 10 AM Eastern */
const RealDate = Date, NOW = RealDate.UTC(2026, 11, 8, 15, 0, 0);
const Pinned = class extends RealDate { constructor(...a) { if (a.length === 0) super(NOW); else super(...a); } static now() { return NOW; } };

function fakeSheet(values) {
  return { _v: values, getDataRange() { const v = this._v; return { getValues: () => v.map(r => r.slice()) }; }, getLastRow() { return this._v.length; },
    getRange(r, c, nr, nc) { const v = this._v; return { getValues() { const out = []; for (let i = 0; i < nr; i++) out.push(v[r - 1 + i].slice(c - 1, c - 1 + nc)); return out; } }; } };
}
function endpoint(raw) {
  const sheets = {}; Object.keys(raw).forEach(k => { sheets[k] = fakeSheet(raw[k]); });
  const ss = { getSheetByName: n => sheets[n] || null };
  const ctx = { SpreadsheetApp: { openById: () => ss }, ContentService: { createTextOutput(s) { return { _s: s, setMimeType() { return this; } }; }, MimeType: { JSON: 'json' } },
    console, Date: Pinned, Math, JSON, Object, Array, String, Number, RegExp, parseInt, parseFloat, isNaN, isFinite };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/apps-script/Code-LM.gs', 'utf8'), ctx);
  ctx.GET = tok => JSON.parse(ctx.doGet({ parameter: { token: tok } })._s);
  return ctx;
}

const AH = ['Confirmed Date', 'Disposition Date', 'Outcome', 'Booker (LM)', 'AM', 'Contact Name', 'Property Address', 'Contact ID'];
const OH = ['Offer Made Date', 'Disposition Date', 'Outcome', 'Booker (LM)', 'AM', 'Contact Name', 'Property Address', 'Contact ID'];
const KH = ['Sent Date', 'Signed Date', 'Disposition Date', 'Outcome', 'Booker (LM)', 'AM', 'Contact Name', 'Property Address', 'Contact ID', 'Opportunity ID', 'Gross Assignment Fee (derived)'];
const CH = ['Closed Date', 'Revenue', 'Booker (LM)', 'AM', 'DM', 'Contact Name', 'Property Address', 'Contact ID', 'Gross Assignment Fee (derived)'];
const SH = ['Date', 'Person', 'Role', 'KPI', 'Label', 'Value', 'N', 'Target', 'Target Status', 'Vs Last Week', 'Source', 'Stale', 'Note'];
const BH = ['Opp ID', 'Lead', 'Pipeline', 'Stage', 'Days', 'Red', 'LM', 'AM', 'DM', 'Next Contact', 'Appt At', 'Value', '', 'As Of'];
const STAMP = '2026-12-08T10:40:00.000Z';
const sc = (date, person, role, kpi, value, target) => [date, person, role, kpi, '', value, 3, target == null ? '' : target, 'on_track', '', 'test', false, ''];
const pad = o => { const r = new Array(26).fill(''); Object.keys(o).forEach(k => { r[+k] = o[k]; }); return r; };
/* fake gross fees: each a distinct number so a leak is a plain substring */
const FEE = { k1: 41001, k2: 23002, k3: 52003, k4: 41004, k5: 41005, k6: 41006, k7: 41007, c9: 41009 };

function raw() {
  const days = (who, list) => list.map(([d, n]) => [d, who, n, 0, n, n, Math.ceil(n / 4)]);
  return {
    /* two people, two start dates (fake): Jordan's in the spring, Andrew's in the fall */
    Team: [['Name', 'Role', 'Active', 'Start Date'], [J, 'AM, LM', 'Yes', '3/2/2026'], [MF, 'Owner, DM', 'Yes', ''], [A, 'LM', 'Yes', '9/14/2026']],
    Calls: [['Date', 'User', 'Total Calls', 'Inbound Calls', 'Outbound Calls', 'Total Talk Time (min)', 'Conversations'],
      ...days(A, [['8/3/2026', 70], ['9/1/2026', 60], ['9/15/2026', 11], ['12/7/2026', 13]]),          // two days before Andrew's start
      ...days(J, [['1/12/2026', 90], ['3/3/2026', 7], ['12/7/2026', 5]])],                               // one day before Jordan's
    Leads: [['Created Date', 'Lead Source', 'Contact Name', 'Phone', 'Email', 'Property Address', 'Assigned User', 'Contact ID'],
      ['9/2/2026', 'MLS', 'Lead Early', '', '', '', A, 'l0'], ['12/7/2026', 'MLS', 'Lead Late', '', '', '', A, 'l1']],
    Appointments: [AH, ['12/1/2026', '', 'Confirmed', A, J, 'Seller K1', 'P1', 'k1'], ['', '12/3/2026', 'Showed', A, J, 'Seller K1', 'P1', 'k1'],
      ['12/2/2026', '', 'Confirmed', A, J, 'Seller K8', 'P8', 'k8']],
    Offers: [OH, ['11/2/2026', '', 'Made', A, J, 'Seller K1', 'P1', 'k1'], ['12/4/2026', '', 'Made', A, J, 'Seller K8', 'P8', 'k8']],
    Contracts: [KH,
      ['', '11/5/2026', '', 'Signed', A, J, 'Seller K1', 'P1', 'k1', 'op1', FEE.k1],    // after the cutoff: Andrew 10%, Jordan 20%
      ['', '10/20/2026', '', 'Signed', A, J, 'Seller K2', 'P2', 'k2', 'op2', FEE.k2],   // before it: Andrew 10%, Jordan (AM) the 10% owed on it
      ['', '6/10/2026', '', 'Signed', J, MF, 'Seller K3', 'P3', 'k3', 'op3', FEE.k3],   // Jordan's LM deal before the reorg: 10%
      ['', '11/12/2026', '', 'Signed', J, J, 'Seller K4', 'P4', 'k4', 'op4', FEE.k4],   // Jordan both LM and AM, after: 20%, never 30%
      ['', '10/30/2026', '', 'Signed', MF, J, 'Seller K5', 'P5', 'k5', 'op5', FEE.k5],  // the cutoff day itself: 20%
      ['', '11/20/2026', '', 'Signed', MF, MF, 'Seller K6', 'P6', 'k6', 'op6', FEE.k6], // nobody's here
      ['', '10/29/2026', '', 'Signed', J, J, 'Seller K7', 'P7', 'k7', 'op7', FEE.k7]],  // both, the day before: the LM's 10%
    Closings: [CH, ['7/20/2026', FEE.k3, J, MF, MF, 'Seller K3', 'P3', 'k3', FEE.k3],
      ['11/25/2026', FEE.c9, MF, J, MF, 'Seller C9', 'P9', 'c9', FEE.c9]],                // AM on a closing with no signed date: an earlier deal, 10%
    Pipeline: [pad({ 23: 'Stage', 24: 'id', 25: 'Fee' }), ...['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].map(k => pad({ 23: k === 'k4' ? 'Under Contract' : '', 24: k, 25: FEE[k] }))],
    'Goals & Assumptions': [['Average Wholesale Profit Per Deal ($)', 10000]],
    'LM Targets': [['Metric', 'Lens', 'Person', 'Target', 'Note']],
    'Role Scorecard': [SH,
      ...['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((d, i) => sc(d, A, 'lm', 'A13', 0.5 + i / 10, 1)),
      ...['2026-12-05', '2026-12-06', '2026-12-07'].map((d, i) => sc(d, A, 'lm', 'A8', 2 + i)),
      ...['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((d, i) => sc(d, J, 'am', 'J13', 0.25 * (i + 1), 1)),
      ...['2026-12-06', '2026-12-07'].map((d, i) => sc(d, J, 'am', 'J10', 4 + i)),
      sc('2026-12-07', A, 'lm', 'A1', 0.8, 0.8), sc('2026-12-07', J, 'am', 'J1', 12, 24)],
    'Deal Board': [BH,
      ['b1', 'Lead B1', 'Acquisitions', '5.2: Offer Sent', 4, 'TRUE', A, J, MF, '12/10/2026', '12/8/2026 2:30 PM', 70001, '', STAMP],
      ['b2', 'Lead B2', 'Acquisitions', '4: Lead Appointment', 1, '', A, J, MF, '', '12/9/2026 11:00 AM', 70002, '', ''],
      ['b3', 'Lead B3', 'Acquisitions', '4: Lead Appointment', 2, '', A, J, MF, '', '12/15/2026 9:00 AM', 70003, '', ''],  // next week
      ['b4', 'Lead B4', 'Acquisitions', '5.1: Offer Details', 3, '', MF, J, MF, '', '12/8/2026 4:00 PM', 70004, '', ''],    // Jordan's alone
      ['b5', 'Lead B5', 'Dispositions', '6: Under Contract', 9, '', MF, MF, MF, '', '12/8/2026 1:00 PM', 70005, '', '']]    // nobody's
  };
}

/* lm.html on a stub DOM, as phone-roles.test.js does */
function phone(payload) {
  const els = {}, charts = [];
  const el = id => (els[id] = els[id] || { id, style: {}, innerHTML: '', textContent: '', className: '', value: '', hidden: false, classList: { add() {}, remove() {}, contains() { return false; } }, scrollIntoView() {}, querySelectorAll: () => [] });
  const ctx = { on: {} };
  Object.assign(ctx, { window: ctx, self: ctx, console, Date: Pinned, Math, JSON, isFinite, isNaN, parseInt, parseFloat, Number, String, Object, Array, RegExp, Promise, URLSearchParams, Error, Intl,
    setInterval: () => 0, clearInterval: () => {}, setTimeout, scrollTo: () => {}, addEventListener: (t, f) => { ctx.on[t] = f; }, getComputedStyle: () => ({ getPropertyValue: () => '#3FD0FF' }),
    Chart: function (e, conf) { charts.push(conf); return { destroy() {} }; },
    localStorage: { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } },
    location: { hash: '#e=https://script.google.com/macros/s/AKx/exec&t=tok&r=lm' }, history: { replaceState() {} }, navigator: {},
    document: { getElementById: el, addEventListener: () => {}, documentElement: { classList: { add() {}, remove() {} } }, createElement: () => el('_tmp'), body: { appendChild() {} } } });
  ctx.fetch = () => Promise.resolve({ json: () => Promise.resolve(JSON.parse(JSON.stringify(payload))) });
  vm.createContext(ctx);
  ['lm-engine.js', 'lm-gamify.js', 'lm-view.js'].forEach(f => vm.runInContext(fs.readFileSync(__dirname + '/' + f, 'utf8'), ctx, { filename: f }));
  const html = fs.readFileSync(__dirname + '/lm.html', 'utf8');
  vm.runInContext(html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')), ctx, { filename: 'lm.html#boot' });
  return { ctx, charts, view: () => els.view.innerHTML, go(m, lens) { ctx.window.lmGo(payload.person, lens || 'week', m || ''); return els.view.innerHTML; }, run: c => vm.runInContext(c, ctx) };
}
const boot = async p => { const P = phone(p); await new Promise(r => setTimeout(r, 30)); return P; };
/* run code against the phone's own model of a payload: lm.html keeps its M in a closure */
const withM = (P, payload, code) => P.run('(function(p){var M=lmRoleAttach(LMGamify.gamify(LMEngine.buildModel(p)),p);' + code + '})')(JSON.parse(JSON.stringify(payload)));

let pass = 0, fail = 0;
const ok = (l, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + l); c ? pass++ : fail++; };
const has = (h, x) => h.indexOf(x) > -1;
const col = (t, n) => t[0].indexOf(n);
const rowOf = (t, id) => t.slice(1).find(r => r[col(t, 'Contact ID')] === id);
const AS_OF = '12/8/2026 10:00:00';

(async function () {
  const E = endpoint(raw()), ag = E.GET(TOK.andrew), jg = E.GET(TOK.jordan);
  const awire = JSON.stringify(ag), jwire = JSON.stringify(jg);

  console.log('THE RATE RULE (Michael 12/9, 11/4)');
  {
    ok('pay is on for both', ag.payPlanSet === true && jg.payPlanSet === true);
    ok('each person\'s rate on a new deal: Andrew 10%, Jordan 20%', ag.splitRate === 0.1 && jg.splitRate === 0.2);
    ok('Andrew: LM 10% on every deal he is the LM of, before and after the cutoff', JSON.stringify(ag.rates) === JSON.stringify({ k1: 0.1, k8: 0.1, k2: 0.1 }) || (ag.rates.k1 === 0.1 && ag.rates.k2 === 0.1 && ag.rates.k8 === 0.1 && Object.keys(ag.rates).length === 3));
    ok('Jordan: AM 20% on a deal signed after 10/30 (k1)', jg.rates.k1 === 0.2);
    ok('...and on the cutoff day itself (k5)', jg.rates.k5 === 0.2);
    ok('...and on an open offer not signed yet: it can only sign past the cutoff (k8)', jg.rates.k8 === 0.2);
    ok('an AM deal signed before the cutoff stays at the 10% owed on it (k2)', jg.rates.k2 === 0.1);
    ok('his pre-reorg LM deal stays at the 10% owed on it (k3)', jg.rates.k3 === 0.1);
    ok('no stacking: LM and AM after the cutoff is 20%, not 30% (k4)', jg.rates.k4 === 0.2);
    ok('LM and AM the day before the cutoff is the LM\'s 10% (k7)', jg.rates.k7 === 0.1);
    ok('a closing he is AM of with no signed date is an earlier deal: 10%, never 20% (c9)', jg.rates.c9 === 0.1);
    ok('nobody\'s deal is in either (k6)', !('k6' in jg.rates) && !('k6' in ag.rates));
    const r = E.payRate_;
    ok('payRate_: the rule on its own', r({ lm: true, am: false, signed: '2026-11-01' }) === 0.1 && r({ lm: false, am: true, signed: '2026-10-30' }) === 0.2 && r({ lm: false, am: true, signed: '2026-10-29' }) === 0.1 &&
      r({ lm: true, am: true, signed: '2026-10-29' }) === 0.1 && r({ lm: true, am: true, signed: '2026-12-01' }) === 0.2 && r({ lm: false, am: true, signed: '' }) === 0.2 && r({ lm: false, am: true, signed: '', closed: true }) === 0.1 && r({ lm: false, am: false, signed: '2026-12-01' }) === 0);
    const off = endpoint(raw()); off.PAY_PLAN_SET = false;
    const og = off.GET(TOK.jordan);
    ok('kill switch: no rates, no split, and money only on his LM deals', og.payPlanSet === false && og.rates === null && og.splitRate === null && Object.keys(og.fees).sort().join() === 'k3,k4,k7');
  }

  console.log('NO LEAK: each payload holds its own pay and nothing of the other\'s');
  {
    ok('Andrew\'s rates are all 10%: no 20% anywhere in his wire', Object.values(ag.rates).every(v => v === 0.1) && !/"[^"]*":0\.2\b/.test(awire));
    ok('Andrew\'s fees are his deals only', Object.keys(ag.fees).sort().join() === 'k1,k2');
    ok('Andrew\'s wire holds no fee of a deal he is not on (k3 k4 k5 k6 k7 c9)', ['k3', 'k4', 'k5', 'k6', 'k7', 'c9'].every(k => !has(awire, String(FEE[k]))));
    ok('Jordan\'s fees are the deals he is LM or AM on, never k6', Object.keys(jg.fees).sort().join() === 'k1,k2,k3,k4,k5,k7');
    ok('Jordan\'s wire holds no fee of k6, the deal he is not on', !has(jwire, String(FEE.k6)));
    ok('...his k2 row ships tagged AM with its gross: he is paid on it', rowOf(jg.tabs.Contracts, 'k2')[col(jg.tabs.Contracts, '_as')] === 'AM' && rowOf(jg.tabs.Contracts, 'k2')[col(jg.tabs.Contracts, 'Gross Assignment Fee (derived)')] === FEE.k2);
    ok('...and the c9 closing ships with its money', rowOf(jg.tabs.Closings, 'c9')[col(jg.tabs.Closings, 'Revenue')] === FEE.c9);
    ok('...and Andrew\'s wire holds no row of c9 or k6 at all', !has(awire, 'Seller C9') && !has(awire, 'Seller K6'));
    ok('no payload names a rate key for anyone else', ['rates', 'splitRate'].every(k => k in ag && k in jg) && !/amRate|lmRate|otherRate|AM_RATE|LM_RATE/.test(awire + jwire));
    ok('Deal Board Value never ships', !has(awire, '7000') && !has(jwire, '7000'));
    ok('Role Scorecard: each payload has its own rows only', ag.tabs['Role Scorecard'].slice(1).every(r => r[1] === A) && jg.tabs['Role Scorecard'].slice(1).every(r => r[1] === J));
    const am = ENG.buildModel(ag, AS_OF), jm = ENG.buildModel(jg, AS_OF);
    ok('the engine prices each deal at its own rate: Jordan\'s k4 earmarked at 20%, his k3 earned at 10%', jm.comp.earmarkedDeals.some(d => d.name === 'Seller K4' && d.cut === FEE.k4 * 0.2) && jm.comp.earnedDeals.some(d => d.name === 'Seller K3' && d.cut === FEE.k3 * 0.1));
    ok('...Andrew\'s k1 and k2 at 10%; Jordan\'s k1 at 20%, his k2 (before the cutoff) at 10%; c9 earned at 10%', am.comp.projectedDeals.map(d => d.name + ':' + d.cut).sort().join() === 'Seller K1:' + FEE.k1 * 0.1 + ',Seller K2:' + FEE.k2 * 0.1 &&
      jm.comp.projectedDeals.some(d => d.name === 'Seller K1' && d.cut === FEE.k1 * 0.2) && jm.comp.projectedDeals.some(d => d.name === 'Seller K2' && d.cut === FEE.k2 * 0.1) && jm.comp.earnedDeals.some(d => d.name === 'Seller C9' && d.rate === 0.1));
    ok('Potential: the open offer at each person\'s own rate', am.comp.potential === 10000 * 0.1 && jm.comp.potential === 10000 * 0.2);
  }

  console.log('TODAY & TOMORROW, EACH PERSON\'S OWN');
  const a = await boot(ag), j = await boot(jg);
  {
    const strip = h => h.slice(h.indexOf('Today &amp; tomorrow'), h.indexOf('<h2>Scorecard'));
    const as = strip(a.view()), js = strip(j.view());
    ok('Andrew: his LM rows today and tomorrow, soonest first', has(as, '(2)') && has(as, 'Lead B1') && has(as, 'Lead B2') && as.indexOf('Lead B1') < as.indexOf('Lead B2') && has(as, 'Today 2:30 PM') && has(as, 'Tomorrow 11:00 AM'));
    ok('...never next week, never Jordan\'s alone, never nobody\'s', !has(as, 'Lead B3') && !has(as, 'Lead B4') && !has(as, 'Lead B5'));
    ok('...and his payload holds no row of Jordan\'s alone', !has(awire, 'Lead B4') && !has(awire, 'Lead B5'));
    ok('...stage in words', has(as, '5.2: Offer Sent') && has(as, '4: Lead Appointment'));
    ok('Jordan: his AM rows today and tomorrow', has(js, '(3)') && has(js, 'Lead B4') && has(js, 'Lead B1') && has(js, 'Lead B2') && !has(js, 'Lead B5'));
  }

  console.log('START DATES: each person from their own');
  {
    const am = ENG.buildModel(ag, AS_OF), jm = ENG.buildModel(jg, AS_OF);
    ok('the engine reads each one\'s own Start Date', am.startDate.getTime() === new RealDate(2026, 8, 14).getTime() && jm.startDate.getTime() === new RealDate(2026, 2, 2).getTime());
    ok('Andrew\'s YTD dials leave out his two days before 9/14', am.lenses.ytd.calls.current === 11 + 13);
    ok('Jordan\'s YTD dials leave out his day before 3/2', jm.lenses.ytd.calls.current === 7 + 5);
    ok('each series starts on or after its own start', am.series.calls.every(p => p.date >= am.startDate) && jm.series.calls.every(p => p.date >= jm.startDate) && am.series.leads.length === 1);
    const months = m => m.lenses.ytd.calls.trend.map(b => b.label);
    ok('the YTD chart draws no month before each start: Andrew from Sep, Jordan from Mar', months(am)[0] === 'Sep' && months(jm)[0] === 'Mar');
    ok('...and no week bucket ends before it', am.lenses.quarter.calls.trend.length >= 1 && am.lenses.week.calls.trend.length <= 13);
    ok('the trailing average has nothing from before it: Andrew\'s monthly bar is built from Sep on', am.lenses.month.calls.bar === null || am.lenses.month.calls.bar <= 24);
    ok('the view reads each one\'s own date (M.startDate)', withM(a, ag, 'return M.startDate.getMonth();') === 8 && withM(j, jg, 'return M.startDate.getMonth();') === 2);
    const noStart = raw(); noStart.Team[3][3] = '';
    const nm = ENG.buildModel(endpoint(noStart).GET(TOK.andrew), AS_OF);
    ok('no Start Date: the first activity, as before, with every day counted', nm.startDate === null && nm.lenses.ytd.calls.current === 70 + 60 + 11 + 13);
    const recs = withM(a, ag, 'return lmWin(M,"leads","ytd").start.getTime();');
    ok('a record list never reaches before his start either', recs === new RealDate(2026, 8, 14).getTime());
  }

  console.log('SCORECARD HISTORY: a chart of the person\'s own rows');
  {
    const h = withM(a, ag, 'return lmScoreHist(lmTabsNow(M).score,M.person,"A13");');
    ok('Andrew\'s A13: his 5 dates, oldest first, with the target', h.length === 5 && h[0].date === '2026-12-03' && h[4].value === 0.9 && h.every(p => p.target === 1));
    ok('he has no J13 history on his phone: his payload carries none', withM(a, ag, 'return lmScoreHist(lmTabsNow(M).score,"Jordan Mathis","J13");').length === 0);
    const jh = withM(j, jg, 'return lmScoreHist(lmTabsNow(M).score,M.person,"J13");');
    ok('Jordan\'s J13: his 4 dates', jh.length === 4 && jh[3].value === 1);
    const n = a.charts.length; a.go('kpi-A13');
    const c = a.charts[a.charts.length - 1];
    ok('A13\'s page mounts the chart: his line and the target line, one point per date', a.charts.length === n + 1 && c.data.labels.join() === '12/3,12/4,12/5,12/6,12/7' && c.data.datasets.length === 2 && c.data.datasets[0].data[0] === 0.5);
    const m = j.charts.length; j.go('kpi-J13');
    ok('J13\'s page the same for Jordan', j.charts.length === m + 1 && j.charts[j.charts.length - 1].data.labels.length === 4);
    ok('the cap is 30 dates', a.run('LM_SCORE_HIST') === 30);
  }

  console.log('THE CLICK-THROUGHS: a graph and the people behind the number, both phones');
  {
    const a13 = a.go('kpi-A13', 'quarter'), a8 = a.go('kpi-A8', 'month'), j13 = j.go('kpi-J13', 'quarter'), j10 = j.go('kpi-J10', 'quarter');
    ok('A13 (Contracts Signed): graph, his contracts listed by seller, and his Contracts and Deals pages', has(a13, 'id="lmchart"') && has(a13, 'RECORDS') && has(a13, 'Seller K1') && has(a13, "'contractsSigned'") && has(a13, "'deals'"));
    ok('...his own only: no deal of Jordan\'s', !has(a13, 'Seller K4') && !has(a13, 'Seller K3'));
    ok('A8 (Appts Set): graph, his booked appointments listed, his booked and showed pages', has(a8, 'id="lmchart"') && has(a8, 'RECORDS') && has(a8, 'Seller K8') && has(a8, "'apptsBooked'") && has(a8, "'apptsShowed'"));
    ok('A11 and A12 open his Offers Made', has(a.go('kpi-A11'), "'offersMade'") && has(a.go('kpi-A12'), "'offersMade'"));
    ok('J13: graph and his contracts as AM', has(j13, 'id="lmchart"') && has(j13, 'RECORDS') && has(j13, 'Seller K4') && has(j13, "'contractsSigned'"));
    ok('J10: graph and his offers as AM', has(j10, 'id="lmchart"') && has(j10, 'RECORDS') && has(j10, 'Seller K8') && has(j10, "'offersMade'"));
    ok('Andrew\'s Contracts page opens with its chart, as Jordan\'s does', has(a.go('contractsSigned', 'quarter'), 'lm-big') && has(a.view(), 'id="lmchart"') && has(j.go('contractsSigned', 'quarter'), 'id="lmchart"'));
  }

  console.log('YOUR MONEY, BOTH PHONES');
  {
    const ah = a.go(''), jh = j.go('');
    ok('home: the four cards on both, never "Pay plan not set"', has(ah, 'lm-cstat') && has(jh, 'lm-cstat') && !has(ah, 'Pay plan not set') && !has(jh, 'Pay plan not set'));
    const ae = a.go('projected'), je = j.go('projected');
    const usd = v => '$' + Math.round(v).toLocaleString();
    ok('Projected: the same deal at Andrew\'s 10% on his phone, Jordan\'s 20% on his', has(ae, usd(FEE.k1 * 0.1)) && !has(ae, usd(FEE.k1 * 0.2)) && has(je, usd(FEE.k1 * 0.2)) && !has(je, usd(FEE.k1 * 0.1)));
    const ap = a.go('potential'), jp = j.go('potential');
    ok('each earn view names only its own rate', has(ap, '10%') && !has(ap, '20%') && has(jp, '20%'));
    const af = a.go('focus'), jf = j.go('focus');
    ok('Make More Money: Your money at his own rate, on both', has(af, 'Your money · 10% of each new deal') && has(jf, 'Your money · 20% of each new deal') && !has(af, '20%'));
    ok('...with the mix of his own deals\' rates: Jordan\'s 20% and 10% deals, Andrew\'s 10% alone', has(jf, 'at 20%') && has(jf, 'at 10%') && has(af, 'at 10%') && !has(af, 'at 20%'));
  }

  console.log('ROLE PARITY: the same screens on both phones');
  {
    const sig = P => {
      const h = P.go(''), d = P.go('deals'), f = P.go('focus'), out = [];
      [['pay cards', 'lm-cstat'], ['day strip', 'Today &amp; tomorrow'], ['scorecard', '<h2>Scorecard'], ['activity', '<h2>Activity'], ['dials', '>Dials<'], ['lens bar', 'lm-seg'],
        ['money levers', 'Make More Money'], ['deals button', 'Deals &amp; Pipeline']].forEach(([k, x]) => { if (has(h, x)) out.push('home:' + k); });
      [['strip', 'Today &amp; tomorrow'], ['deal list', '>Deals ('], ['funnel', '<h2>Funnel'], ['pay', 'lm-cstat']].forEach(([k, x]) => { if (has(d, x)) out.push('deals:' + k); });
      ['Leads', 'Appts Booked', 'Showed', 'Offers Made', 'Contracts'].forEach(x => { if (has(d, '>' + x + '<')) out.push('funnel:' + x); });
      if (has(f, 'Your money')) out.push('focus:money');
      ['earned', 'earmarked', 'projected', 'potential'].forEach(b => { if (has(P.go(b), 'lm-ladder')) out.push('earn:' + b); });
      ['calls', 'conversations', 'leads', 'apptsBooked', 'apptsShowed', 'offersMade', 'contractsSigned', 'showRate', 'leadToAppt', 'apptToContract', 'speed'].forEach(k => {
        const n = P.charts.length, x = P.go(k, 'quarter'); if (has(x, 'lm-big') && P.charts.length > n) out.push('page+chart:' + k); });
      return out.sort();
    };
    const sa = sig(a), sj = sig(j);
    ok('every screen, list and chart on one phone is on the other' + (JSON.stringify(sa) === JSON.stringify(sj) ? '' : ' A-only: ' + sa.filter(x => !sj.includes(x)) + ' J-only: ' + sj.filter(x => !sa.includes(x))), JSON.stringify(sa) === JSON.stringify(sj) && sa.length >= 30);
    const top = (P, id) => { const n = P.charts.length, x = P.go('kpi-' + id, 'quarter'); return [has(x, 'id="lmchart"') && P.charts.length === n + 1, has(x, 'RECORDS'), (x.match(/lm-deals-btn/g) || []).length > 0].join(); };
    ok('the top line tile (A13 / J13): chart, list and click-throughs alike', top(a, 'A13') === top(j, 'J13') && top(a, 'A13') === 'true,true,true');
    ok('the one difference is My book, the AM\'s own-book KPIs with no LM twin', has(j.go(''), 'My book') && !has(a.go(''), 'My book'));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('   ! harness threw: ' + (e && e.stack || e)); process.exit(1); });
