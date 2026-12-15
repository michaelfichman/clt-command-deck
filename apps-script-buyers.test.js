/* Buyer tracker on the owner endpoint. Runs the real Code-owner.gs and Code-LM.gs
 * against a stubbed UrlFetchApp. No network. The fixture is fake names only.
 * Run: node apps-script-buyers.test.js */
const fs = require('fs'), vm = require('vm');
const SRC = {
  lm: fs.readFileSync(__dirname + '/apps-script/Code-LM.gs', 'utf8'),
  owner: fs.readFileSync(__dirname + '/apps-script/Code-owner.gs', 'utf8')
};
const FIXTURE = JSON.parse(fs.readFileSync(__dirname + '/test/buyer-tracker.sample.json', 'utf8'));
const TOK = { jordan: 'SET-IN-DEPLOYED-EDITOR-JORDAN', michael: 'SET-IN-DEPLOYED-EDITOR-MICHAEL', ed: 'SET-IN-DEPLOYED-EDITOR-ED' };
const PAT = 'github_pat_FAKE_NOT_A_SECRET';
const URL = 'https://api.github.com/repos/michaelfichman/clt-buyer-tracker/contents/buyer_tracker.json';

let pass = 0, fail = 0;
const ok = (l, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + l); c ? pass++ : fail++; };
const blank = s => JSON.stringify(s);

function endpoint(which, opts) {
  opts = opts || {};
  const calls = [];
  const ss = { getSheetByName: () => null };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    ContentService: { createTextOutput(s) { return { _s: s, setMimeType() { return this; } }; }, MimeType: { JSON: 'json' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'BUYER_TRACKER_PAT' ? opts.pat : null) }) },
    UrlFetchApp: { fetch(url, init) {
      calls.push({ url, init });
      if (opts.throw) throw new Error('network down ' + PAT);
      const body = opts.body == null ? '' : opts.body;
      return { getResponseCode: () => opts.code == null ? 200 : opts.code, getContentText: () => body };
    } },
    console, Date, Math, JSON, Object, Array, String, Number, RegExp, parseInt, parseFloat, isNaN, isFinite
  };
  vm.createContext(ctx);
  vm.runInContext(SRC[which], ctx, { filename: 'Code-' + which + '.gs' });
  ctx.GET = (token, action) => JSON.parse(ctx.doGet({ parameter: action ? { token, action } : { token } })._s);
  ctx.calls = calls;
  return ctx;
}
function dirty() {
  const d = JSON.parse(JSON.stringify(FIXTURE));
  const b = d.buyers[0];
  b.phone = '910-555-0142';
  b.email = 'alex.rivera@example.com';
  b['E-mail'] = 'other.buyer@example.com';
  b.phone_number = '9105550148';
  b.mobile = '(910) 555-0199';
  b.last_action = 'Texted +1 910-555-0177 about the house';
  b.history[0].text = 'Call (910) 555-0142 or email alex.rivera@example.com about 108 Timber Ridge Dr. Deadline stays 2026-12-31.';
  b.next_step = 'Ping 555-0190 then wait';
  return d;
}

console.log('REDACTION');
{
  const ctx = endpoint('owner', { pat: PAT, body: JSON.stringify(dirty()) });
  const text = ctx.buyerRedactText_('108 Timber Ridge Dr stays, 2026-12-31 stays, 428 Morningside Dr stays, ZIP 28301-1234 stays, pat.buyer@example.com goes, 9105550142 goes');
  ok('a street, a date and a ZIP+4 stay', text.indexOf('108 Timber Ridge Dr') > -1 && text.indexOf('2026-12-31') > -1 && text.indexOf('428 Morningside Dr') > -1 && text.indexOf('28301-1234') > -1);
  ok('an email and a bare 10-digit number go', text.indexOf('example.com') === -1 && text.indexOf('9105550142') === -1 && text.indexOf('[redacted]') > -1);
}

console.log('MICHAEL — raw file');
{
  const ctx = endpoint('owner', { pat: PAT, body: JSON.stringify(dirty()) });
  const g = ctx.GET(TOK.michael);
  const wire = blank(g);
  ok('the deck still loads', g.ok === true && g.approver === true && g.person === 'Michael Fichman' && 'Leads' in g.tabs);
  ok('fetched the private file once, with the PAT in the header only', ctx.calls.length === 1 && ctx.calls[0].url === URL && ctx.calls[0].init.headers.Authorization === 'Bearer ' + PAT && ctx.calls[0].init.headers.Accept === 'application/vnd.github.raw');
  ok('the PAT is not in the payload', wire.indexOf(PAT) === -1 && wire.indexOf('github_pat') === -1);
  ok('buyer names from the fixture come through', g.buyerTracker.buyers.length === FIXTURE.buyers.length && g.buyerTracker.buyers[0].name === 'Alex Rivera' && g.buyerTracker.buyers[2].company === 'Okonkwo Investments');
  ok('both offer deadlines stay on the properties', g.buyerTracker.properties[0].offerDeadline === '2026-12-31' && g.buyerTracker.properties[1].offerDeadline === '2026-12-20');
  ok('phone and email keys are gone', !('phone' in g.buyerTracker.buyers[0]) && !('email' in g.buyerTracker.buyers[0]) && !('phone_number' in g.buyerTracker.buyers[0]) && !('mobile' in g.buyerTracker.buyers[0]) && !('E-mail' in g.buyerTracker.buyers[0]));
  const note = g.buyerTracker.buyers[0].history[0].text;
  ok('a phone and an email inside a history note are removed, the address and the date stay', note.indexOf('555') === -1 && note.indexOf('example.com') === -1 && note.indexOf('108 Timber Ridge Dr') > -1 && note.indexOf('2026-12-31') > -1 && note.indexOf('[redacted]') > -1);
  ok('last_action and next_step are scrubbed too', g.buyerTracker.buyers[0].last_action.indexOf('555') === -1 && g.buyerTracker.buyers[0].next_step.indexOf('555') === -1 && g.buyerTracker.buyers[0].last_action.indexOf('[redacted]') > -1);
  ok('no error on a good file', g.buyerTrackerError === '');
}

console.log('MICHAEL — contents API envelope');
{
  const raw = Buffer.from(JSON.stringify(FIXTURE), 'utf8').toString('base64');
  const ctx = endpoint('owner', { pat: PAT, body: JSON.stringify({ encoding: 'base64', content: raw.match(/.{1,60}/g).join('\n') }) });
  const g = ctx.GET(TOK.michael);
  ok('a base64 envelope decodes to the same buyers', g.ok === true && g.buyerTracker.buyers[6].name === 'Grey Patel' && g.buyerTracker.buyers[6].status === 'Replied - needs our reply');
}

console.log('MICHAEL — failures leave the deck up');
{
  const missing = endpoint('owner', { pat: '', body: JSON.stringify(FIXTURE) }).GET(TOK.michael);
  ok('no PAT: connected message, no fetch, tabs still there', missing.ok === true && missing.buyerTracker === null && missing.buyerTrackerError === 'Buyer tracker is not connected yet.' && 'Tasks' in missing.tabs);
  const blankPat = endpoint('owner', { pat: '   ', body: '{}' });
  blankPat.GET(TOK.michael);
  ok('a blank PAT does not call GitHub', blankPat.calls.length === 0);
  const gone = endpoint('owner', { pat: PAT, code: 404, body: '{"message":"Not Found"}' }).GET(TOK.michael);
  ok('a 404 is a friendly error and does not echo the body', gone.ok === true && gone.buyerTracker === null && gone.buyerTrackerError === 'Buyer tracker could not be read (404).' && blank(gone).indexOf('Not Found') === -1);
  const bad = endpoint('owner', { pat: PAT, body: 'not json' }).GET(TOK.michael);
  ok('unreadable JSON is a friendly error', bad.ok === true && bad.buyerTracker === null && bad.buyerTrackerError === 'Buyer tracker file could not be read.');
  const down = endpoint('owner', { pat: PAT, throw: true }).GET(TOK.michael);
  ok('a thrown fetch does not take the deck down and does not leak the PAT', down.ok === true && down.buyerTracker === null && down.buyerTrackerError === 'Buyer tracker could not be read.' && blank(down).indexOf(PAT) === -1 && 'tabs' in down);
}

console.log('ED AND THE PHONES');
{
  const edCtx = endpoint('owner', { pat: PAT, body: JSON.stringify(FIXTURE) });
  const ed = edCtx.GET(TOK.ed);
  ok('Ed still gets the deck', ed.ok === true && ed.approver === false && ed.person === 'Edward Peugh' && 'Leads' in ed.tabs);
  ok('Ed does not get the tracker and the file is not fetched', !('buyerTracker' in ed) && !('buyerTrackerError' in ed) && edCtx.calls.length === 0 && blank(ed).indexOf('Alex Rivera') === -1);
  const feed = endpoint('owner', { pat: PAT, body: JSON.stringify(FIXTURE) });
  const kpi = feed.GET(TOK.michael, 'kpi_feed');
  ok('kpi_feed stays unauthorized and does not fetch the file', kpi.ok === false && kpi.error === 'unauthorized' && !('buyerTracker' in kpi) && feed.calls.length === 0);
  const lm = endpoint('lm', { pat: PAT, body: JSON.stringify(FIXTURE) });
  const jordan = lm.GET(TOK.jordan);
  ok('an LM token does not get the tracker', jordan.ok === true && !('buyerTracker' in jordan) && !('buyerTrackerError' in jordan) && lm.calls.length === 0);
  ok('the LM source has no buyer-tracker URL', SRC.lm.indexOf('clt-buyer-tracker') === -1);
  const bad = endpoint('owner', { pat: PAT, body: JSON.stringify(FIXTURE) }).GET('nope');
  ok('a bad token is still unauthorized', bad.ok === false && bad.error === 'unauthorized' && !('buyerTracker' in bad));
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
