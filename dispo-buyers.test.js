/* Owner deck Dispo Buyers. Boots the real index.html. No network.
 * Run: node dispo-buyers.test.js */
const fs = require('fs'), vm = require('vm');
const EMAIL = 'alex.rivera@example.com';
const PHONE = '910-555-0142';

function buyers() {
  return [
    { name: 'Alex Rivera', stage: 'Interested', property: '108 Timber Ridge Dr, Raeford', offer: 185000, proofOfFunds: 'Cash, verified', gate1Result: 'Cleared', gate1Note: 'FB profile (1275292929). Wants the scope.', closeSpeed: '14 days', buyerSource: 'Facebook', email: EMAIL, phone: PHONE },
    { name: 'Pat Lee', stage: 'Passed', property: '108 Timber Ridge Dr, Raeford', offer: 90000, proofOfFunds: '', gate1Result: 'Hold', gate1Note: 'Passed on terms.', closeSpeed: '', buyerSource: 'Referral' },
    { name: '', stage: 'Offer In', property: '428 Morningside Dr, Fayetteville', offer: null, proofOfFunds: 'Hard money', gate1Result: '', gate1Note: '', closeSpeed: '7 days', buyerSource: '' },
    { name: 'Casey Okonkwo', stage: 'Selected', property: '428 Morningside Dr, Fayetteville', offer: 0, proofOfFunds: 'Cash', gate1Result: 'Cleared', gate1Note: 'Selected.', closeSpeed: 'Fast', buyerSource: 'Past buyer' }
  ];
}

function deck(pay) {
  const els = {};
  const el = id => (els[id] = els[id] || { id, style: {}, innerHTML: '', textContent: '', className: '', value: '', hidden: false, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } });
  const ctx = {};
  Object.assign(ctx, {
    window: ctx, self: ctx, console, Date, Math, JSON, isFinite, isNaN, parseInt, parseFloat, Number, String, Object, Array, RegExp, Promise, URLSearchParams, Error, Intl, Set, Map,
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

let pass = 0, fail = 0;
const ok = (l, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + l); c ? pass++ : fail++; };
const has = (h, x) => h.indexOf(x) > -1;

(async function () {
  const src = fs.readFileSync(__dirname + '/index.html', 'utf8');
  ok('no new bottom-bar button', (src.match(/<button data-v=/g) || []).length === 7 && src.indexOf('data-v="buyers"') === -1);
  ok('lm.html was not given the tile', fs.readFileSync(__dirname + '/lm.html', 'utf8').indexOf('Dispo Buyers') === -1);

  console.log('NO KEY — old endpoint');
  {
    const P = await boot(base());
    const home = P.view();
    ok('home still loads', has(home, 'Path to'));
    ok('the tile is absent', !has(home, 'Dispo Buyers'));
    ok('a direct route says this login does not have it', has(P.go('buyers'), 'is not on this login') && !has(P.go('buyers'), 'Alex Rivera'));
  }

  console.log('LIST');
  {
    const P = await boot(base({ person: 'Edward Peugh', approver: false, dispoBuyers: { buyers: buyers() }, dispoBuyersError: '' }));
    const home = P.view();
    ok('Ed sees the tile, passed buyers are not in the count', has(home, 'Path to') && has(home, 'Dispo Buyers') && has(home, '>3<') && has(home, '3 buyers · 2 properties · 1 passed'));
    const list = P.go('buyers');
    ok('grouped by property, selected before offer in', has(list, '108 Timber Ridge Dr, Raeford') && has(list, '428 Morningside Dr, Fayetteville') && list.indexOf('108 Timber') < list.indexOf('428 Morningside') && list.indexOf('Casey Okonkwo') < list.indexOf('Offer In'));
    ok('a row shows name, stage, offer, POF, Gate 1 and close speed', has(list, 'Alex Rivera') && has(list, 'Interested') && has(list, 'Offer $185,000') && has(list, 'POF Cash, verified') && has(list, 'Gate 1 Cleared') && has(list, 'Close 14 days'));
    ok('a blank name, offer and Gate 1 show an em dash', has(list, '<b>—</b>') && has(list, 'Offer —') && has(list, 'Gate 1 —'));
    ok('a zero offer is $0, and passed is hidden', has(list, 'Offer $0') && !has(list, 'Pat Lee') && has(list, 'Show passed (1)'));
    ok('an email and a phone stuffed onto the object are not printed', !has(list, EMAIL) && !has(list, PHONE) && !has(list, '555'));
    const shown = P.run('dbTogglePassed(); document.getElementById("view").innerHTML');
    ok('show passed reveals the passed buyer', has(shown, 'Pat Lee') && has(shown, 'Passed') && has(shown, 'Hide passed'));
    const detail = P.go('buyers', '0');
    ok('a tap shows the Gate 1 note and the buyer source', has(detail, 'Alex Rivera') && has(detail, 'FB profile (1275292929)') && has(detail, 'Wants the scope') && has(detail, 'Facebook') && !has(detail, EMAIL));
    const emptyNote = P.go('buyers', '2');
    ok('a blank note shows an em dash', has(emptyNote, 'Gate 1 note') && has(emptyNote, 'db-note">—<'));
  }

  console.log('EMPTY AND ERROR');
  {
    const empty = await boot(base({ dispoBuyers: { buyers: [] }, dispoBuyersError: '' }));
    ok('an empty pipeline keeps the tile and says so', has(empty.view(), 'Dispo Buyers') && has(empty.go('buyers'), 'No buyers in this pipeline yet.'));
    const err = await boot(base({ dispoBuyers: null, dispoBuyersError: 'Dispo buyers are not connected yet.' }));
    const home = err.view();
    ok('an error leaves the rest of the deck up', has(home, 'Path to') && has(home, 'Dispo Buyers') && has(home, 'not connected yet'));
    const page = err.go('buyers');
    ok('the view says the list could not be read and the deck is live', has(page, 'not connected yet') && has(page, 'The rest of the deck is live.') && !has(page, 'Alex Rivera'));
  }

  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
