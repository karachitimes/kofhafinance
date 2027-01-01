/* Evee scooty log ka server: data Google Sheet mein, app GitHub Pages par.
   Deploy: Web app, Execute as: Me, Who has access: Anyone. Har kaam ke liye login zaroori hai. */
var COLS = ['id', 'd', 'type', 'odo', 'plug', 'pct', 't1', 't2', 'kwh', 'mode', 'load', 'note', 'at', 'by'];
var HEAD = ['ID', 'Date', 'Type', 'Odometer km', 'Battery % plug-in', 'Battery % now / unplug', 'Charge start', 'Charge end', 'Meter kWh', 'Mode', 'Load', 'Note', 'Saved at', 'Saved by'];
var NUMS = ['odo', 'plug', 'pct', 'kwh', 'at'];
var KEYS = ['volt', 'ah', 'amp', 'effi', 'rate', 'claimed', 'cyc0', 'kml', 'petrol', 'plugAt', 'reserve', 'chargeTo', 'startAt', 'wkKm', 'sunKm', 'offRate', 'peakRate', 'wYears', 'wKm', 'wCyc', 'minPer', 'unitPer', 'timerTo'];
var DAYS = 30, TRIES = 5, ROUNDS = 500;

function doGet() {
  return ContentService.createTextOutput('Scooty Log server chal raha hai. App GitHub wale link se kholein.');
}

function doPost(ev) {
  var q, out;
  try { q = JSON.parse(ev.postData.contents); } catch (x) { return json_({ error: 'bad' }); }
  try { out = locked_(function () { return handle_(q || {}); }); } catch (x) { console.error(x); out = { error: 'server' }; }
  return json_(out);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle_(q) {
  var s = sheets_();
  absorb_(s);
  if (q.action === 'login') return login_(s, q);
  /* login page ki list: sirf naam, aur kuch nahi */
  if (q.action === 'names') return { names: users_(s).filter(function (u) { return u.hash; }).map(function (u) { return u.name; }) };
  var me = who_(s, q.token);
  if (!me) return { error: 'auth' };
  var admin = me.role === 'admin';
  if (q.action === 'getAll') return reply_(s, me);
  if (q.action === 'saveEntries') return saveEntries_(s, me, q.data);
  if (!admin) return { error: 'forbidden' };
  if (q.action === 'deleteEntry') return deleteEntry_(s, me, q.data);
  if (q.action === 'saveConfig') return saveConfig_(s, me, q.data);
  return { error: 'bad' };
}

/* ---------- login ---------- */
function users_(s) {
  var n = s.u.getLastRow() - 1;
  if (n < 1) return [];
  return s.u.getRange(2, 1, n, 5).getValues().map(function (r, i) {
    return { row: i + 2, name: String(r[0]).trim().toLowerCase(), pass: String(r[1]).trim(), role: String(r[2]).trim().toLowerCase() === 'admin' ? 'admin' : 'entry', salt: String(r[3]), hash: String(r[4]) };
  }).filter(function (u) { return u.name; });
}

/* Sheet mein likha naya password hash bana kar mita diya jata hai */
function absorb_(s) {
  users_(s).forEach(function (u) {
    if (!u.pass) return;
    if (u.pass.length < 6) { s.u.getRange(u.row, 2).setNote('Password kam az kam 6 harf ka likhein. Ye abhi save nahi hua.'); return; }
    var salt = Utilities.getUuid();
    s.u.getRange(u.row, 2).setValue('').setNote('');
    /* Sheet mein naya password likhne se ghalat koshishon ka lock khul jata hai */
    CacheService.getScriptCache().remove('fail:' + u.name);
    s.u.getRange(u.row, 4, 1, 2).setValues([[salt, hash_(u.pass, salt)]]);
  });
}

function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes); }

function hash_(pass, salt) {
  var h = salt + '|' + pass;
  for (var i = 0; i < ROUNDS; i++) h = b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  return h;
}

function secret_() {
  var p = PropertiesService.getScriptProperties(), k = p.getProperty('secret');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('secret', k); }
  return k;
}

/* password badalte hi purana token bekar ho jata hai, kyun ke hash sign mein shamil hai */
function sign_(u, exp) { return b64_(Utilities.computeHmacSha256Signature(u.name + '|' + exp + '|' + u.hash, secret_())); }

function login_(s, q) {
  var name = String(q.user || '').trim().toLowerCase().slice(0, 40), pass = String(q.pass || '').slice(0, 100).trim();
  var cache = CacheService.getScriptCache(), key = 'fail:' + name, fails = Number(cache.get(key) || 0);
  if (fails >= TRIES) return { error: 'locked' };
  var u = users_(s).filter(function (x) { return x.name === name; })[0];
  if (!u || !u.hash || hash_(pass, u.salt) !== u.hash) { cache.put(key, String(fails + 1), 900); return { error: 'login' }; }
  cache.remove(key);
  var exp = Date.now() + DAYS * 864e5;
  return reply_(s, u, { token: encodeURIComponent(u.name) + '.' + exp + '.' + sign_(u, exp) });
}

function who_(s, token) {
  var p = String(token || '').split('.');
  if (p.length !== 3 || !(Number(p[1]) > Date.now())) return null;
  var name = decodeURIComponent(p[0]);
  var u = users_(s).filter(function (x) { return x.name === name; })[0];
  return u && u.hash && sign_(u, Number(p[1])) === p[2] ? u : null;
}

/* Pehli dafa ye chalayen: ijazat mangega aur sheets bana dega. */
function setup() {
  return locked_(function () {
    var s = sheets_();
    secret_();
    if (s.u.getLastRow() < 2) s.u.getRange(2, 1, 1, 3).setValues([['admin', Utilities.getUuid().slice(0, 8), 'admin']]);
    return 'Tayyar. Users tab mein admin ka password dekhein.';
  });
}

function locked_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

function sheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), e = ss.getSheetByName('Entries'), c = ss.getSheetByName('Config'), u = ss.getSheetByName('Users');
  if (!e) {
    e = ss.insertSheet('Entries');
    COLS.forEach(function (k, i) { if (NUMS.indexOf(k) < 0) e.getRange(1, i + 1, e.getMaxRows(), 1).setNumberFormat('@'); });
    e.setFrozenRows(1);
  }
  if (e.getRange(1, COLS.length).getValues()[0][0] !== HEAD[HEAD.length - 1]) {
    e.getRange(1, COLS.length, e.getMaxRows(), 1).setNumberFormat('@');
    e.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  }
  if (!c) {
    c = ss.insertSheet('Config');
    c.getRange(1, 1, c.getMaxRows(), 2).setNumberFormat('@');
    c.getRange(1, 1, 1, 2).setValues([['Setting', 'Value']]).setFontWeight('bold');
    c.setFrozenRows(1);
  }
  if (!u) {
    u = ss.insertSheet('Users');
    u.getRange(1, 1, u.getMaxRows(), 5).setNumberFormat('@');
    u.getRange(1, 1, 1, 5).setValues([['Username', 'Naya password (6+ harf)', 'Role (admin / entry)', 'Salt', 'Hash']]).setFontWeight('bold');
    u.setFrozenRows(1);
  }
  return { ss: ss, e: e, c: c, u: u };
}

function read_(s) {
  var n = s.e.getLastRow() - 1, tz = s.ss.getSpreadsheetTimeZone(), out = [];
  if (n > 0) s.e.getRange(2, 1, n, COLS.length).getValues().forEach(function (row, i) {
    var x = { row: i + 2 };
    COLS.forEach(function (k, j) {
      var v = row[j];
      if (v instanceof Date) v = Utilities.formatDate(v, tz, k === 'd' ? 'yyyy-MM-dd' : 'HH:mm');
      if (NUMS.indexOf(k) >= 0) v = v === '' || !isFinite(v) ? null : Number(v); else v = String(v).trim();
      x[k] = v;
    });
    if (!x.d) return;
    if (!x.id) { x.id = Utilities.getUuid(); s.e.getRange(x.row, 1).setValue(x.id); }
    out.push(x);
  });
  return out;
}

function config_(s) {
  var o = {}, n = s.c.getLastRow() - 1;
  if (n > 0) s.c.getRange(2, 1, n, 2).getDisplayValues().forEach(function (r) {
    if (KEYS.indexOf(r[0]) < 0) return;
    o[r[0]] = r[1] === '' ? null : r[0] === 'startAt' ? r[1] : Number(r[1]);
  });
  return o;
}

function reply_(s, me, more) {
  var o = more || {};
  o.entries = read_(s); o.config = config_(s); o.role = me.role; o.user = me.name; o.canEdit = true;
  if (me.role === 'admin') o.url = s.ss.getUrl();
  return o;
}

/* galat ya khali reading sheet mein nahi jati */
function bad_(e) {
  var pc = function (v) { return typeof v === 'number' && v >= 0 && v <= 100; };
  if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.d) || ['Start', 'Ride', 'Charge'].indexOf(e.type) < 0) return true;
  if (typeof e.odo !== 'number' || !(e.odo >= 0)) return true;
  /* charging abhi chal rahi hai: khatam ki % baad mein aayegi */
  if (e.type === 'Charge' && e.pct === null) return !pc(e.plug);
  return !pc(e.pct) || (e.type === 'Charge' && (!pc(e.plug) || e.pct <= e.plug));
}

function row_(e, id) {
  return COLS.map(function (k) {
    if (k === 'id') return id;
    if (NUMS.indexOf(k) >= 0) return typeof e[k] === 'number' ? e[k] : '';
    var v = String(e[k] || '').slice(0, 200);
    return /^[=+\-@']/.test(v) ? ' ' + v : v;
  });
}

function saveEntries_(s, me, list) {
  if (!Array.isArray(list) || !list.length || list.length > 500 || list.some(bad_)) return { error: 'bad' };
  var ids = [], have = read_(s);
  list.forEach(function (e) {
    var id = String(e.id || Utilities.getUuid()).slice(0, 80), old = have.filter(function (x) { return x.id === id; })[0];
    if (!old) {
      /* internet kat jane par dobara save dabane se dohri entry nahi banti */
      var same = have.filter(function (x) { return x.d === e.d && x.type === e.type && x.odo === e.odo && x.pct === e.pct && x.plug === (e.plug === undefined ? null : e.plug); })[0];
      if (same) { old = same; id = same.id; }
    }
    var r = old ? old.row : s.e.getLastRow() + 1;
    e.by = old ? old.by : me.name;
    s.e.getRange(r, 1, 1, COLS.length).setValues([row_(e, id)]);
    if (!old) have.push({ row: r, id: id, d: e.d, type: e.type, odo: e.odo, pct: e.pct, plug: e.plug === undefined ? null : e.plug, by: e.by });
    ids.push(id);
  });
  return reply_(s, me, { ids: ids });
}

function deleteEntry_(s, me, id) {
  var x = read_(s).filter(function (r) { return r.id === id; })[0];
  if (x) s.e.deleteRow(x.row);
  return reply_(s, me);
}

function saveConfig_(s, me, o) {
  if (!o || typeof o !== 'object') return { error: 'bad' };
  var rows = KEYS.map(function (k) {
    var v = o[k] === null || o[k] === undefined ? '' : String(o[k]).slice(0, 20);
    return [k, /^[=+@]/.test(v) ? ' ' + v : v];
  });
  if (s.c.getLastRow() > 1) s.c.getRange(2, 1, s.c.getLastRow() - 1, 2).clearContent();
  s.c.getRange(2, 1, rows.length, 2).setValues(rows);
  return reply_(s, me);
}
