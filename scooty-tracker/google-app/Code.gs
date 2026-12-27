/* Evee scooty log: Google Sheet mein data, web app mein entry aur report. */
var COLS = ['id', 'd', 'type', 'odo', 'plug', 'pct', 't1', 't2', 'kwh', 'mode', 'load', 'note', 'at'];
var HEAD = ['ID', 'Date', 'Type', 'Odometer km', 'Battery % plug-in', 'Battery % now / unplug', 'Charge start', 'Charge end', 'Meter kWh', 'Mode', 'Load', 'Note', 'Saved at'];
var NUMS = ['odo', 'plug', 'pct', 'kwh', 'at'];
var KEYS = ['volt', 'ah', 'amp', 'effi', 'rate', 'claimed', 'cyc0', 'kml', 'petrol', 'plugAt', 'reserve', 'chargeTo', 'startAt', 'wkKm', 'sunKm', 'offRate', 'peakRate', 'wYears', 'wKm', 'wCyc', 'minPer', 'unitPer', 'timerTo'];
var FIRST = [
  ['start-2026-11-30', '2026-11-30', 'Start', 2, '', 100, '', '', '', '', '', 'Delivery', 1],
  ['charge-2026-12-07', '2026-12-07', 'Charge', 47, 43, 100, '19:50', '22:35', '', '', '', '', 2],
  ['charge-2026-12-11', '2026-12-11', 'Charge', 90, 57, 100, '18:42', '21:20', '', '', '', '', 3]
];
var FIRSTCFG = [['rate', '49'], ['claimed', '80'], ['petrol', '320']];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Scooty Log')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* Pehli dafa ye chalayen: ijazat mangega aur sheets bana dega. */
function setup() { return locked_(function () { sheets_(); return 'Tayyar'; }); }

function locked_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

function sheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), e = ss.getSheetByName('Entries'), c = ss.getSheetByName('Config');
  if (!e) {
    e = ss.insertSheet('Entries');
    COLS.forEach(function (k, i) { if (NUMS.indexOf(k) < 0) e.getRange(1, i + 1, e.getMaxRows(), 1).setNumberFormat('@'); });
    e.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    e.getRange(2, 1, FIRST.length, COLS.length).setValues(FIRST);
    e.setFrozenRows(1);
  }
  if (!c) {
    c = ss.insertSheet('Config');
    c.getRange(1, 1, c.getMaxRows(), 2).setNumberFormat('@');
    c.getRange(1, 1, 1, 2).setValues([['Setting', 'Value']]).setFontWeight('bold');
    c.getRange(2, 1, FIRSTCFG.length, 2).setValues(FIRSTCFG);
    c.setFrozenRows(1);
  }
  return { ss: ss, e: e, c: c };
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

function reply_(s, more) {
  var o = more || {};
  o.entries = read_(s); o.config = config_(s); o.url = s.ss.getUrl();
  return JSON.stringify(o);
}

function getAll() { return locked_(function () { return reply_(sheets_()); }); }

/* galat ya khali reading sheet mein nahi jati */
function bad_(e) {
  var pc = function (v) { return typeof v === 'number' && v >= 0 && v <= 100; };
  if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.d) || ['Start', 'Ride', 'Charge'].indexOf(e.type) < 0) return true;
  if (typeof e.odo !== 'number' || !(e.odo >= 0) || !pc(e.pct)) return true;
  return e.type === 'Charge' && (!pc(e.plug) || e.pct <= e.plug);
}

function row_(e, id) {
  return COLS.map(function (k) {
    if (k === 'id') return id;
    if (NUMS.indexOf(k) >= 0) return typeof e[k] === 'number' ? e[k] : '';
    var v = String(e[k] || '').slice(0, 200);
    return /^[=+\-@']/.test(v) ? ' ' + v : v;
  });
}

function saveEntries(json) {
  var list = JSON.parse(json);
  return locked_(function () {
    var s = sheets_(), ids = [];
    if (list.some(bad_)) return JSON.stringify({ error: 'bad' });
    var have = read_(s);
    list.forEach(function (e) {
      var id = String(e.id || Utilities.getUuid()), old = have.filter(function (x) { return x.id === id; })[0];
      if (!old) {
        /* internet kat jane par dobara save dabane se dohri entry nahi banti */
        var same = have.filter(function (x) { return x.d === e.d && x.type === e.type && x.odo === e.odo && x.pct === e.pct && x.plug === (e.plug === undefined ? null : e.plug); })[0];
        if (same) { old = same; id = same.id; }
      }
      var r = old ? old.row : s.e.getLastRow() + 1;
      s.e.getRange(r, 1, 1, COLS.length).setValues([row_(e, id)]);
      if (!old) have.push({ row: r, id: id, d: e.d, type: e.type, odo: e.odo, pct: e.pct, plug: e.plug === undefined ? null : e.plug });
      ids.push(id);
    });
    return reply_(s, { ids: ids });
  });
}

function deleteEntry(id) {
  return locked_(function () {
    var s = sheets_(), x = read_(s).filter(function (r) { return r.id === id; })[0];
    if (x) s.e.deleteRow(x.row);
    return reply_(s);
  });
}

function saveConfig(json) {
  var o = JSON.parse(json);
  return locked_(function () {
    var s = sheets_(), rows = KEYS.map(function (k) { return [k, o[k] === null || o[k] === undefined ? '' : String(o[k]).slice(0, 20)]; });
    if (s.c.getLastRow() > 1) s.c.getRange(2, 1, s.c.getLastRow() - 1, 2).clearContent();
    s.c.getRange(2, 1, rows.length, 2).setValues(rows);
    return reply_(s);
  });
}
