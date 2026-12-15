/* Owner deck buyer tracker. Boots the real index.html on the fake fixture.
 * Run: node buyer-tracker.test.js */
const fs = require('fs'), vm = require('vm');
const FIXTURE = JSON.parse(fs.readFileSync(__dirname + '/test/buyer-tracker.sample.json', 'utf8'));
const RealDate = Date, TEN = RealDate.UTC(2026, 11, 15, 15, 0, 0);
const pinned = t => class PinnedDate extends RealDate { constructor(...a) { if (a.length === 0) super(t); else super(...a); } static now() { return t; } };

function deck(pay) {
  const Pinned = pinned(TEN), els = {};
  const el = id => (els[id] = els[id] || { id, style: {}, innerHTML: '', textContent: '', className: '', value: '', hidden: false, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } });
  const ctx = {};
  Object.assign(ctx, {
    window: ctx, self: ctx, console, Date: Pinned, Math, JSON, isFinite, isNaN, parseInt, parseFloat, Number, String, Object, Array, RegExp, Promise, URLSearchParams, Error, Intl, Set, Map,
    setInterval: () => 0, clearInterval: () => {}, setTimeout, scrollTo: () => {}, addEventListener: () => {}, getComputedStyle: () => ({ getPropertyValue: () => '#3FD0FF' }),
    Chart: Object.assign(function () { return { destroy() {} }; }, { defaults: { font: {} } }),
    localStorage: { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } },
    location: { hash: '#e=https://script.google.com/macros/s/AKx/exec&t=tok', protocol: 'file:' }, history: { pushState() {}, replaceState() {} }, navigator: {},
    document: { getElementById: el, querySelectorAll: () => [], addEventListener: () => {}, documentElement: {}, hidden: false, activeElement: null }
  });
  ctx.fetch = () => Promise.resolve({ json: () => Promise.resolve(JSON.parse(JSON.stringify(pay))) });
  vm.createContext(ctx);
  ['lm-engine.js', 'lm-gamify.js', 'lm-view.js'].forEach(f => vm.runInContext(fs.readFileSync(__dirname + '/' + f, 'utf8'), ctx, { filename: f }));
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  vm.runInContext(html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')), ctx, { filename: 'index.html#boot' });
  return { ctx, view: () => el('view').innerHTML, go(v, c) { ctx.go(v, c || ''); return el('view').innerHTML; }, run: code => vm.runInContext(code, ctx) };
}
const boot = async pay => { const P = deck(pay); await new Promise(r => setTimeout(r, 30)); return P; };
const base = extra => Object.assign({ ok: true, role: 'owner', person: 'Michael Fichman', approver: true, fetchedAt: '2026-12-15T15:00:00.000Z', tasksAsOf: '2026-12-15T15:00:00.000Z', syncStatus: null, tabs: {} }, extra);
const withPhone = () => {
  const data = JSON.parse(JSON.stringify(FIXTURE));
  data.buyers[0].phone = '910-555-0142';
  data.buyers[0].email = 'alex.rivera@example.com';
  return data;
};

let pass = 0, fail = 0;
const ok = (l, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + l); c ? pass++ : fail++; };
const has = (h, x) => h.indexOf(x) > -1;

(async function () {
  const src = fs.readFileSync(__dirname + '/index.html', 'utf8');
  ok('no new bottom-bar button', (src.match(/<button data-v=/g) || []).length === 7 && src.indexOf('data-v="buyers"') === -1);

  console.log('NO KEY — Ed and the old endpoint');
  {
    const P = await boot(base());
    const home = P.view();
    ok('home still loads', has(home, 'Path to'));
    ok('the tile is absent', !has(home, 'Buyer tracker'));
    ok('a direct route says this login does not have it', has(P.go('buyers'), "isn't on this login") && !has(P.go('buyers'), 'Alex Rivera'));
  }

  console.log('FIXTURE');
  {
    const data = withPhone();
    const P = await boot(base({ buyerTracker: data, buyerTrackerError: '' }));
    const home = P.view();
    ok('home still loads beside the tile', has(home, 'Path to') && has(home, 'Buyer tracker') && has(home, '9 buyers · 2 properties') && has(home, '1 needs a reply'));
    const list = P.go('buyers');
    ok('both properties and their deadlines', has(list, '108 Timber Ridge Dr, Raeford') && has(list, '428 Morningside Dr, Fayetteville') && has(list, 'Dec 31, 2026') && has(list, 'Dec 20, 2026'));
    const days = P.run("btDaysLeft('2026-12-20')");
    ok('the days-left line uses the deck clock', has(list, days + ' days left'));
    ok('a buyer, company, status and vetting render', has(list, 'Alex Rivera') && has(list, 'Northline Capital') && has(list, 'New lead') && has(list, 'Not started') && has(list, 'Casey Okonkwo') && has(list, 'Offer received'));
    ok('a phone key and an email key on the object are not printed', !has(list, '910-555-0142') && !has(list, 'example.com'));
    ok('status and vetting counts', has(list, '>1</b><span>New lead<') && has(list, '>1</b><span>Replied - needs our reply<') && has(list, '>2</b><span>Waiting<'));
    const detail = P.go('buyers', '0');
    ok('a tap opens history', has(detail, 'Alex Rivera') && has(detail, 'Introduced by the assistant') && has(detail, 'message') && has(detail, '2026-12-11') && has(detail, 'Wait for owner OK, then send the packet'));
    P.run("btFilter.property='morningside'");
    const filtered = P.go('buyers');
    ok('property filter keeps one house', has(filtered, 'Casey Okonkwo') && has(filtered, 'Fran Adler') && !has(filtered, 'Alex Rivera') && !has(filtered, 'Indigo Marsh'));
    P.run("btFilter.property='all';btFilter.q='adler'");
    const found = P.go('buyers');
    ok('name filter', has(found, 'Fran Adler') && !has(found, 'Casey Okonkwo'));
    P.run("btFilter.q='';btFilter.status='On hold/Avoid'");
    const held = P.go('buyers');
    ok('status filter', has(held, 'Dana Shah') && !has(held, 'Alex Rivera'));
  }

  console.log('EMPTY AND ERROR');
  {
    const empty = await boot(base({ buyerTracker: { properties: FIXTURE.properties, buyers: [] }, buyerTrackerError: '' }));
    const list = empty.go('buyers');
    ok('an empty file keeps the deadlines and says there are no buyers', has(empty.view(), 'Buyer tracker') && has(list, 'No buyers in the tracker yet.') && has(list, '108 Timber Ridge Dr, Raeford') && !has(list, 'Alex Rivera'));
    const err = await boot(base({ buyerTracker: null, buyerTrackerError: 'Buyer tracker could not be read (404).' }));
    const home = err.view();
    ok('an error leaves the rest of the deck up', has(home, 'Path to') && has(home, 'Buyer tracker'));
    const page = err.go('buyers');
    ok('the view says the file could not be read and the deck is live', has(page, 'could not be read (404)') && has(page, 'The rest of the deck is live.') && !has(page, 'Alex Rivera'));
  }

  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
