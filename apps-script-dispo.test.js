/* Dispo Buyers on the owner endpoint. Runs the real Code-owner.gs and Code-LM.gs
 * against a stubbed UrlFetchApp. No network. Every name, phone, and email is fake.
 * Run: node apps-script-dispo.test.js */
const fs = require('fs'), vm = require('vm');
const SRC = {
  lm: fs.readFileSync(__dirname + '/apps-script/Code-LM.gs', 'utf8'),
  owner: fs.readFileSync(__dirname + '/apps-script/Code-owner.gs', 'utf8')
};
const TOK = { jordan: 'SET-IN-DEPLOYED-EDITOR-JORDAN', michael: 'SET-IN-DEPLOYED-EDITOR-MICHAEL', ed: 'SET-IN-DEPLOYED-EDITOR-ED' };
const TOKEN = 'ghl-dispo-test-token';
const EMAIL = 'alex.rivera@example.com';
const PHONE_PRETTY = '(910) 555-0142';
const PHONE_BARE = '9105550199';
const FB = '1275292929';
const HIDDEN = 'hidden.seller@example.com';
const STAGES = {
  replied: '335cfb50-71ea-45d5-991e-618ae54cef00',
  interested: 'e738f14a-8cc6-43bf-a54d-b74082b33271',
  offer: 'e4921068-8e7e-41fc-a46b-c8effb47cd55',
  selected: '4777973b-3a39-44c8-b65d-f561f9550917',
  passed: 'f8623336-b6ba-4d14-a3b7-16df5a0827e2'
};
const FIELD = {
  property: '1Ke72FuZ7KTW16vLCOI4',
  pof: 'JLR3BZxYiTfv37AVP7Q1',
  gate1: 'IPfe73NwCyHEnNPL0Scq',
  note: 'C36MWJWat4yQVaUnRd9B',
  speed: 'b58kGFizzDasWEBRN87N',
  source: 'JNHJuTy8pbEYm2YXmEgv',
  extra: 'not-an-allowlisted-field'
};
const KEYS = ['name', 'stage', 'property', 'offer', 'proofOfFunds', 'gate1Result', 'gate1Note', 'closeSpeed', 'buyerSource'];
const LOC = '8ZyuO8zm2zuGEdBfB70M';
const PIPE = 'cQG16mJOlZWknKDqezEx';

let pass = 0, fail = 0;
const ok = (l, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + l); c ? pass++ : fail++; };
const blank = s => JSON.stringify(s);

function endpoint(which, opts) {
  opts = opts || {};
  const calls = [];
  const cache = opts.cache || {};
  const puts = [];
  const ss = { getSheetByName: () => null };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    ContentService: { createTextOutput(s) { return { _s: s, setMimeType() { return this; } }; }, MimeType: { JSON: 'json' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'GHL_DISPO_READ_TOKEN' ? opts.token : null) }) },
    CacheService: { getScriptCache: () => ({
      get(k) { return Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null; },
      put(k, v, secs) { puts.push({ k, v, secs }); cache[k] = v; }
    }) },
    UrlFetchApp: { fetch(url, init) {
      calls.push({ url, init });
      if (opts.throw) throw new Error('network down ' + TOKEN + ' ' + EMAIL);
      const page = opts.pages ? opts.pages[calls.length - 1] : null;
      const body = page != null ? page.body : (opts.body == null ? '' : opts.body);
      const code = page != null ? page.code : (opts.code == null ? 200 : opts.code);
      return { getResponseCode: () => code, getContentText: () => body };
    } },
    console, Date, Math, JSON, Object, Array, String, Number, RegExp, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(SRC[which], ctx, { filename: 'Code-' + which + '.gs' });
  ctx.GET = (token, action) => JSON.parse(ctx.doGet({ parameter: action ? { token, action } : { token } })._s);
  ctx.calls = calls;
  ctx.cache = cache;
  ctx.puts = puts;
  return ctx;
}

function cf(id, fieldValue) { return { id, fieldValue }; }
function opp(over) {
  const o = Object.assign({
    id: 'opp-alex',
    name: 'Alex Rivera – 108 Timber Ridge Dr — ' + EMAIL,
    monetaryValue: 185000,
    pipelineId: PIPE,
    pipelineStageId: STAGES.interested,
    status: 'open',
    source: 'ghl-card-source',
    assignedTo: 'user-1',
    contactId: 'contact-1',
    contact: {
      id: 'contact-1',
      name: 'Alex Rivera',
      companyName: 'Northline Capital',
      email: EMAIL,
      phone: '+19105550142',
      tags: ['buyer', PHONE_PRETTY]
    },
    notes: [EMAIL, PHONE_PRETTY],
    customFields: [
      cf(FIELD.property, '108 Timber Ridge Dr, Raeford'),
      cf(FIELD.pof, 'Cash, verified'),
      cf(FIELD.gate1, 'Cleared'),
      cf(FIELD.note, 'Cleared. Call ' + PHONE_PRETTY + ' or email ' + EMAIL + '. FB profile (' + FB + '). Street 108 stays.'),
      cf(FIELD.speed, '14 days'),
      cf(FIELD.source, 'Facebook'),
      cf(FIELD.extra, 'SECRET-FIELD ' + HIDDEN)
    ]
  }, over || {});
  return o;
}
function page(opps, meta) {
  return JSON.stringify({ opportunities: opps, meta: meta || { total: opps.length } });
}

console.log('SCRUBBER');
{
  const ctx = endpoint('owner', { token: '' });
  const scrub = s => ctx.dispoScrubNote_(s);
  const note = scrub('Cleared. Call ' + PHONE_PRETTY + ' or email ' + EMAIL + '. FB profile (' + FB + '). Street 108 stays. ZIP 28301-1234 stays.');
  ok('a street number, a ZIP+4 and the FB profile id stay', note.indexOf('108') > -1 && note.indexOf('28301-1234') > -1 && note.indexOf('FB profile (' + FB + ')') > -1);
  ok('a parenthesized phone and an email go', note.indexOf('555') === -1 && note.indexOf('example.com') === -1 && note.indexOf('910') === -1);
  const bare = scrub('Ping ' + PHONE_BARE + '. FB profile (' + PHONE_BARE + ').');
  ok('a bare 10-digit phone goes and the same digits after FB profile stay', bare.indexOf('FB profile (' + PHONE_BARE + ')') > -1 && bare.replace('FB profile (' + PHONE_BARE + ')', '').indexOf(PHONE_BARE) === -1);
  ok('a bare FB profile id, a dotted phone, a plus phone and a 7-digit phone',
    scrub('FB profile 4455667788').indexOf('FB profile 4455667788') > -1
    && scrub('fb profile (4455667788)').toLowerCase().indexOf('fb profile (4455667788)') > -1
    && scrub('Dial 910.555.0148 or +1 910-555-0177 or 555-0190.').indexOf('555') === -1
    && scrub('+19105550177').indexOf('910') === -1);
  ok('a date and a dollar amount stay', scrub('Deadline 2026-12-31. Offer $185,000.').indexOf('2026-12-31') > -1 && scrub('Deadline 2026-12-31. Offer $185,000.').indexOf('185,000') > -1);
  ok('empty and a non-string become empty', scrub('') === '' && scrub(null) === '' && scrub({ email: EMAIL }) === '');
}

console.log('ALLOWLIST');
{
  const ctx = endpoint('owner', { token: '' });
  const dirty = opp();
  dirty.contact.email = EMAIL;
  dirty.contact.phone = PHONE_PRETTY;
  const one = ctx.dispoAllow_(dirty);
  ok('exactly the nine allowlisted keys', JSON.stringify(Object.keys(one).sort()) === JSON.stringify(KEYS.slice().sort()));
  ok('name is contact.name, not the card name', one.name === 'Alex Rivera' && one.name.indexOf('Timber') === -1 && one.name.indexOf('@') === -1);
  ok('stage, property, offer, pof, gate 1, close speed and source', one.stage === 'Interested' && one.property === '108 Timber Ridge Dr, Raeford' && one.offer === 185000 && one.proofOfFunds === 'Cash, verified' && one.gate1Result === 'Cleared' && one.closeSpeed === '14 days' && one.buyerSource === 'Facebook');
  ok('the note is scrubbed and the FB id stays', one.gate1Note.indexOf('FB profile (' + FB + ')') > -1 && one.gate1Note.indexOf('108') > -1 && one.gate1Note.indexOf('example.com') === -1 && one.gate1Note.indexOf('555') === -1);
  const wire = blank(one);
  ok('email, phone, company, card source, contact id and the extra field are absent', [EMAIL, '555', 'Northline', 'ghl-card-source', 'contact-1', 'SECRET-FIELD', HIDDEN, PHONE_BARE].every(s => wire.indexOf(s) === -1));
  const stages = [
    [STAGES.replied, 'Replied'], [STAGES.offer, 'Offer In'], [STAGES.selected, 'Selected'], [STAGES.passed, 'Passed'], ['no-such-stage', 'Other stage']
  ];
  ok('every known stage id maps, and an unknown id is Other stage', stages.every(([id, name]) => ctx.dispoAllow_(opp({ pipelineStageId: id })).stage === name));
  const nested = opp({ customFields: [cf(FIELD.property, { email: HIDDEN, street: '108 Timber' })] });
  const dropped = ctx.dispoAllow_(nested);
  ok('an object custom-field value is not copied', dropped.property === '' && blank(dropped).indexOf(HIDDEN) === -1);
  const listed = opp({
    monetaryValue: '$150,000',
    customFields: [cf(FIELD.pof, ['Cash', 'Verified']), cf(FIELD.speed, 21)]
  });
  const shaped = ctx.dispoAllow_(listed);
  ok('a money string, a list and a number coerce, and a blank offer is null', shaped.offer === 150000 && shaped.proofOfFunds === 'Cash, Verified' && shaped.closeSpeed === '21' && ctx.dispoAllow_(opp({ monetaryValue: null })).offer === null);
  const mapped = opp({
    customFields: { [FIELD.property]: '428 Morningside Dr', [FIELD.note]: { fieldValue: 'See FB profile (9988776655) and ' + EMAIL } }
  });
  const fromMap = ctx.dispoAllow_(mapped);
  ok('a custom-field map is read the same way', fromMap.property === '428 Morningside Dr' && fromMap.gate1Note.indexOf('FB profile (9988776655)') > -1 && fromMap.gate1Note.indexOf('example.com') === -1);
}

console.log('MICHAEL AND ED');
{
  const body = page([opp(), opp({
    id: 'opp-pat',
    pipelineStageId: STAGES.passed,
    monetaryValue: 0,
    contact: { id: 'c2', name: 'Pat Lee', email: 'pat.lee@example.com', phone: '910-555-0188' },
    customFields: [cf(FIELD.property, '428 Morningside Dr, Fayetteville'), cf(FIELD.note, 'Passed. Email pat.lee@example.com.')]
  })]);
  const michael = endpoint('owner', { token: TOKEN, body });
  const g = michael.GET(TOK.michael);
  const wire = blank(g);
  ok('the deck still loads for Michael', g.ok === true && g.approver === true && g.person === 'Michael Fichman' && 'Leads' in g.tabs);
  ok('one search, bearer token and version header, location and pipeline in the query', michael.calls.length === 1
    && michael.calls[0].url.indexOf('https://services.leadconnectorhq.com/opportunities/search?') === 0
    && michael.calls[0].url.indexOf('location_id=' + LOC) > -1
    && michael.calls[0].url.indexOf('pipeline_id=' + PIPE) > -1
    && michael.calls[0].url.indexOf('limit=100') > -1
    && michael.calls[0].init.headers.Authorization === 'Bearer ' + TOKEN
    && michael.calls[0].init.headers.Version === '2021-07-28'
    && michael.calls[0].url.indexOf(TOKEN) === -1);
  ok('both buyers, allowlisted', g.dispoBuyers.buyers.length === 2 && g.dispoBuyers.buyers[0].name === 'Alex Rivera' && g.dispoBuyers.buyers[1].name === 'Pat Lee' && g.dispoBuyers.buyers[1].stage === 'Passed' && g.dispoBuyers.buyers[1].offer === 0);
  ok('the wire has no email, no phone, and no token', wire.indexOf('example.com') === -1 && wire.indexOf('555') === -1 && wire.indexOf(TOKEN) === -1 && wire.indexOf('SECRET-FIELD') === -1 && wire.indexOf(FB) > -1);
  ok('no error on a good read', g.dispoBuyersError === '');
  ok('the success is cached for 300 seconds', michael.puts.length === 1 && michael.puts[0].k === 'dispo-buyers-v1' && michael.puts[0].secs === 300);
  const again = michael.GET(TOK.michael);
  ok('a second read within the cache does not call GoHighLevel', michael.calls.length === 1 && again.dispoBuyers.buyers.length === 2);

  const edCtx = endpoint('owner', { token: TOKEN, body });
  const ed = edCtx.GET(TOK.ed);
  ok('Ed gets the same list', ed.ok === true && ed.approver === false && ed.person === 'Edward Peugh' && ed.dispoBuyers.buyers.length === 2 && edCtx.calls.length === 1);
}

console.log('PAGINATION');
{
  const first = [];
  for (let i = 0; i < 100; i++) first.push(opp({ id: 'opp-' + i, contact: { name: 'Buyer ' + i, email: 'b' + i + '@example.com', phone: '91055501' + String(i).padStart(2, '0') } }));
  const second = [opp({ id: 'opp-last', contact: { name: 'Last Buyer', email: EMAIL, phone: PHONE_PRETTY }, pipelineStageId: STAGES.selected })];
  const ctx = endpoint('owner', { token: TOKEN, pages: [
    { code: 200, body: page(first, { total: 101, startAfterId: 'cursor-1', startAfter: 1000 }) },
    { code: 200, body: page(second, { total: 101, startAfterId: 'cursor-2', startAfter: 2000 }) }
  ] });
  const g = ctx.GET(TOK.michael);
  ok('a second page is requested with the cursor and every buyer is kept once', ctx.calls.length === 2
    && ctx.calls[1].url.indexOf('startAfterId=cursor-1') > -1
    && ctx.calls[1].url.indexOf('startAfter=1000') > -1
    && g.dispoBuyers.buyers.length === 101
    && g.dispoBuyers.buyers[100].name === 'Last Buyer'
    && g.dispoBuyers.buyers[100].stage === 'Selected');
  ok('phones from later pages are not in the payload', blank(g).indexOf('example.com') === -1 && blank(g).indexOf('910555') === -1);
  const dup = endpoint('owner', { token: TOKEN, pages: [
    { code: 200, body: page([opp({ id: 'same' })], { total: 5, startAfterId: 'c1', startAfter: 1 }) },
    { code: 200, body: page([opp({ id: 'same' })], { total: 5, startAfterId: 'c2', startAfter: 2 }) }
  ] });
  const d = dup.GET(TOK.michael);
  ok('a repeated opportunity id is not added twice', d.dispoBuyers.buyers.length === 1 && dup.calls.length === 2);
}

console.log('FAILURES LEAVE THE DECK UP');
{
  const missing = endpoint('owner', { token: '', body: page([opp()]) });
  const m = missing.GET(TOK.michael);
  ok('no token: connected message, no fetch, tabs still there', m.ok === true && m.dispoBuyers === null && m.dispoBuyersError === 'Dispo buyers are not connected yet.' && 'Tasks' in m.tabs && missing.calls.length === 0);
  const blankTok = endpoint('owner', { token: '   ', body: page([opp()]) });
  blankTok.GET(TOK.michael);
  ok('a blank token does not call GoHighLevel', blankTok.calls.length === 0);
  const denied = endpoint('owner', { token: TOKEN, code: 401, body: '{"message":"' + EMAIL + '","phone":"' + PHONE_PRETTY + '"}' }).GET(TOK.michael);
  ok('a 401 is a friendly error and does not echo the body', denied.ok === true && denied.dispoBuyers === null && denied.dispoBuyersError === 'Dispo buyers could not be read (401).' && blank(denied).indexOf(EMAIL) === -1 && blank(denied).indexOf('555') === -1 && blank(denied).indexOf(TOKEN) === -1);
  const bad = endpoint('owner', { token: TOKEN, body: 'not json' }).GET(TOK.michael);
  ok('unreadable JSON is a friendly error', bad.ok === true && bad.dispoBuyers === null && bad.dispoBuyersError === 'Dispo buyers could not be read.');
  const down = endpoint('owner', { token: TOKEN, throw: true }).GET(TOK.michael);
  ok('a thrown fetch does not take the deck down and does not leak the token', down.ok === true && down.dispoBuyers === null && down.dispoBuyersError === 'Dispo buyers could not be read.' && blank(down).indexOf(TOKEN) === -1 && blank(down).indexOf(EMAIL) === -1 && 'tabs' in down);
  const poisoned = endpoint('owner', { token: TOKEN, body: page([opp()]), cache: {
    'dispo-buyers-v1': JSON.stringify({ buyers: [Object.assign(opp() && {}, {
      name: 'Cached', stage: 'Replied', property: '1 Main', offer: 1, proofOfFunds: '', gate1Result: '',
      gate1Note: 'Keep FB profile (' + FB + ') drop ' + EMAIL + ' and ' + PHONE_PRETTY, closeSpeed: '', buyerSource: '',
      email: EMAIL, phone: PHONE_PRETTY
    })] })
  } });
  const p = poisoned.GET(TOK.michael);
  ok('a cached row with an extra email key is refused and the live read is used', poisoned.calls.length === 1 && p.dispoBuyers.buyers[0].name === 'Alex Rivera' && blank(p).indexOf(EMAIL) === -1);
  const stale = endpoint('owner', { token: TOKEN, body: page([opp()]), cache: {
    'dispo-buyers-v1': JSON.stringify({ buyers: [{
      name: 'Cached', stage: 'Replied', property: '1 Main', offer: 1, proofOfFunds: '', gate1Result: '',
      gate1Note: 'Keep FB profile (' + FB + ') drop ' + EMAIL + ' and ' + PHONE_PRETTY, closeSpeed: '', buyerSource: ''
    }] })
  } });
  const s = stale.GET(TOK.michael);
  ok('a well-shaped cache is served without a fetch, and its note is scrubbed again', stale.calls.length === 0 && s.dispoBuyers.buyers.length === 1 && s.dispoBuyers.buyers[0].name === 'Cached' && s.dispoBuyers.buyers[0].gate1Note.indexOf('FB profile (' + FB + ')') > -1 && blank(s).indexOf(EMAIL) === -1 && blank(s).indexOf('555') === -1);
}

console.log('ED IS NOT THE ONLY GATE, AND THE PHONES ARE OUT');
{
  const feed = endpoint('owner', { token: TOKEN, body: page([opp()]) });
  const kpi = feed.GET(TOK.michael, 'kpi_feed');
  ok('kpi_feed stays unauthorized and does not fetch', kpi.ok === false && kpi.error === 'unauthorized' && !('dispoBuyers' in kpi) && feed.calls.length === 0);
  const lm = endpoint('lm', { token: TOKEN, body: page([opp()]) });
  const jordan = lm.GET(TOK.jordan);
  ok('an LM token does not get the list', jordan.ok === true && !('dispoBuyers' in jordan) && !('dispoBuyersError' in jordan) && lm.calls.length === 0);
  ok('the LM source has no GoHighLevel URL and no dispo token key', SRC.lm.indexOf('leadconnectorhq') === -1 && SRC.lm.indexOf('GHL_DISPO_READ_TOKEN') === -1 && SRC.lm.indexOf('dispoBuyers') === -1);
  const bad = endpoint('owner', { token: TOKEN, body: page([opp()]) }).GET('nope');
  ok('a bad token is still unauthorized and does not fetch', bad.ok === false && bad.error === 'unauthorized' && !('dispoBuyers' in bad));
  const html = fs.readFileSync(__dirname + '/lm.html', 'utf8');
  ok('lm.html is unchanged in the sense that it has no Dispo Buyers tile', html.indexOf('Dispo Buyers') === -1 && html.indexOf('dispoBuyers') === -1);
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
