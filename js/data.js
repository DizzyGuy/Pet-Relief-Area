/* =====================================================================
   data.js - loads the two data files and checks them for mistakes
   ---------------------------------------------------------------------
   ★ TO ADD OR CHANGE RELIEF AREAS, EDIT:  data/relief-areas.json  ★
     (A blank example is in data/relief-area-TEMPLATE.json.)
     You don't need to change anything in this file.

   This file:
     1. downloads data/relief-areas.json and data/airports.json
     2. checks relief-areas.json for mistakes. check-data.html uses the
        same checks to explain problems in plain English.
     3. tidies the data into the shape the rest of the app expects.
        Anything unclear is shown to travelers as "not confirmed",
        never guessed.
   ===================================================================== */

import { compareGates } from './rank.js';

export const RELIEF_DATA_URL = 'data/relief-areas.json';
export const AIRPORTS_URL = 'data/airports.json';

const SECURITY_VALUES = ['before', 'after', 'unknown'];
const SETTING_VALUES = ['indoor', 'outdoor', 'covered', 'unknown'];
const STATUS_VALUES = ['verified', 'unverified'];

export class DataError extends Error {
  constructor(kind, message, file, line, column) {
    super(message);
    this.kind = kind; // 'network' | 'http' | 'syntax'
    this.file = file;
    this.line = line;
    this.column = column;
  }
}

/* ---------- Loading ---------- */

export async function fetchJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: 'no-cache' });
  } catch (err) {
    throw new DataError('network', `Couldn't download ${url}. Check the internet connection.`, url);
  }
  if (!response.ok) {
    throw new DataError('http', `Couldn't download ${url} (the server said ${response.status}).`, url);
  }
  return parseJsonFriendly(await response.text(), url);
}

// Loads everything the app needs. Never throws: problems are returned.
export async function loadData() {
  const [listResult, reliefResult] = await Promise.allSettled([fetchJson(AIRPORTS_URL), fetchJson(RELIEF_DATA_URL)]);
  const out = {
    airportList: [],
    airportIndex: new Map(),
    relief: null, // { airports: Map(code -> airport), problems: [], lastUpdated }
    reliefError: null,
    airportListError: null,
  };

  if (listResult.status === 'fulfilled') out.airportList = prepareAirportList(listResult.value);
  else out.airportListError = listResult.reason;
  for (const airport of out.airportList) out.airportIndex.set(airport.code, airport);

  if (reliefResult.status === 'fulfilled') {
    out.relief = prepareReliefData(reliefResult.value, out.airportIndex);
  } else {
    // A typing mistake in a new edit? Use the last copy that worked, if this phone has one.
    const lastGood = reliefResult.reason && reliefResult.reason.kind === 'syntax' ? await lastGoodCopy(RELIEF_DATA_URL) : null;
    if (lastGood) {
      console.warn(`Pet Relief Finder: ${reliefResult.reason.message} Showing the last copy that worked instead. Open check-data.html to fix it.`);
      out.relief = prepareReliefData(lastGood, out.airportIndex);
    } else {
      out.reliefError = reliefResult.reason;
    }
  }

  // Airports that are only in relief-areas.json: add them so that search
  // (and, if they have coordinates, location) can find them too.
  if (out.relief) {
    for (const airport of out.relief.airports.values()) {
      if (out.airportIndex.has(airport.code)) continue;
      const entry = { code: airport.code, name: airport.name, city: airport.city, country: '', region: '', lat: airport.lat, lng: airport.lng };
      out.airportList.push(entry);
      out.airportIndex.set(entry.code, entry);
    }
  }
  return out;
}

// The offline copy saved by service-worker.js only ever holds a version
// of the file that read correctly, so it can stand in after a typing mistake.
async function lastGoodCopy(url) {
  try {
    if (typeof caches === 'undefined') return null;
    const saved = await caches.match(new URL(url, location.href).href);
    return saved ? JSON.parse(await saved.text()) : null;
  } catch (err) {
    return null;
  }
}

/* ---------- Friendly JSON errors ---------- */

export function parseJsonFriendly(text, file) {
  try {
    return JSON.parse(text);
  } catch (err) {
    const pos = findJsonErrorPosition(text);
    if (pos < 0) throw new DataError('syntax', `${file} has a typing mistake (${err.message}).`, file);
    const { line, column } = lineAndColumn(text, pos);
    const message = `${file} has a typing mistake on line ${line}, around character ${column}. ${hintFor(text, pos)}`;
    throw new DataError('syntax', message, file, line, column);
  }
}

function lineAndColumn(text, pos) {
  const before = text.slice(0, pos);
  const line = before.split('\n').length;
  const column = pos - before.lastIndexOf('\n');
  return { line, column };
}

function previousNonSpace(text, pos) {
  for (let i = pos - 1; i >= 0; i--) if (!/\s/.test(text[i])) return text[i];
  return '';
}

function hintFor(text, pos) {
  if (/[“”‘’]/.test(text)) {
    return 'The file contains curly quotes (“ ” or ‘ ’), often added by word processors. Replace them with straight quotes (").';
  }
  const here = text[pos] || '';
  const before = previousNonSpace(text, pos);
  if ((here === '}' || here === ']') && before === ',') {
    return 'Remove the comma just before this } or ]. The last item in a list has no comma after it.';
  }
  if ((here === '"' || here === '{' || here === '[') && /["}\]\de]|l/.test(before)) {
    return 'A comma is probably missing at the end of the line above.';
  }
  if (here === "'") return 'Use double quotes (") instead of single quotes (\').';
  if (pos >= text.length) return 'The file ends too early. A closing } or ] is probably missing.';
  return 'Look for a missing comma, quote mark or bracket on this line or the line above.';
}

// A small JSON reader whose only job is to find WHERE a mistake is,
// because some browsers' error messages don't say.
function findJsonErrorPosition(text) {
  let i = 0;
  const n = text.length;
  const fail = () => { throw i; };
  const skipSpace = () => { while (i < n && /\s/.test(text[i])) i++; };
  function value() {
    skipSpace();
    const c = text[i];
    if (c === '{') return object();
    if (c === '[') return array();
    if (c === '"') return string();
    if (c === '-' || (c >= '0' && c <= '9')) return number();
    for (const word of ['true', 'false', 'null']) {
      if (text.startsWith(word, i)) { i += word.length; return; }
    }
    fail();
  }
  function object() {
    i++;
    skipSpace();
    if (text[i] === '}') { i++; return; }
    for (;;) {
      skipSpace();
      if (text[i] !== '"') fail();
      string();
      skipSpace();
      if (text[i] !== ':') fail();
      i++;
      value();
      skipSpace();
      if (text[i] === ',') { i++; continue; }
      if (text[i] === '}') { i++; return; }
      fail();
    }
  }
  function array() {
    i++;
    skipSpace();
    if (text[i] === ']') { i++; return; }
    for (;;) {
      value();
      skipSpace();
      if (text[i] === ',') { i++; continue; }
      if (text[i] === ']') { i++; return; }
      fail();
    }
  }
  function string() {
    i++;
    while (i < n) {
      const c = text[i];
      if (c === '"') { i++; return; }
      if (c === '\\') { i += 2; continue; }
      if (c === '\n' || c === '\r') fail();
      i++;
    }
    fail();
  }
  function number() {
    const match = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 40));
    if (!match) fail();
    i += match[0].length;
  }
  try {
    if (text.charCodeAt(0) === 0xfeff) i = 1; // invisible "byte order mark" some editors add
    value();
    skipSpace();
    if (i < n) fail();
    return -1;
  } catch (pos) {
    if (typeof pos === 'number') return pos;
    throw pos;
  }
}

/* ---------- airports.json ---------- */

export function prepareAirportList(raw) {
  if (!raw || !Array.isArray(raw.airports)) return [];
  const fields = Array.isArray(raw.fields) ? raw.fields : ['code', 'name', 'city', 'country', 'region', 'latitude', 'longitude'];
  const col = name => fields.indexOf(name);
  const list = [];
  for (const row of raw.airports) {
    if (!Array.isArray(row)) continue;
    const code = String(row[col('code')] || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const lat = row[col('latitude')];
    const lng = row[col('longitude')];
    list.push({
      code,
      name: String(row[col('name')] || code),
      city: String(row[col('city')] || ''),
      country: String(row[col('country')] || ''),
      region: String(row[col('region')] || ''),
      lat: typeof lat === 'number' ? lat : null,
      lng: typeof lng === 'number' ? lng : null,
    });
  }
  return list;
}

/* ---------- Gates ---------- */

// "A1-A5, A7, B2A" -> ["A1","A2","A3","A4","A5","A7","B2A"]
export function expandGates(spec) {
  const parts = (Array.isArray(spec) ? spec : String(spec || '').split(','))
    .map(part => String(part).trim())
    .filter(Boolean);
  const gates = [];
  const bad = [];
  for (const part of parts) {
    const range = /^([A-Za-z]*)\s*(\d+)\s*[-–—]\s*([A-Za-z]*)\s*(\d+)$/.exec(part);
    if (range) {
      const prefix = range[1].toUpperCase();
      const prefix2 = range[3].toUpperCase();
      const from = parseInt(range[2], 10);
      const to = parseInt(range[4], 10);
      if ((prefix2 && prefix2 !== prefix) || to < from || to - from > 400) { bad.push(part); continue; }
      for (let k = from; k <= to; k++) gates.push(prefix + k);
    } else if (/^[A-Za-z]*\s*\d+[A-Za-z]?$/.test(part)) {
      gates.push(part.replace(/\s+/g, '').toUpperCase());
    } else {
      bad.push(part);
    }
  }
  return { gates: Array.from(new Set(gates)).sort(compareGates), bad };
}

/* ---------- relief-areas.json ---------- */

const text = value => (typeof value === 'string' ? value.trim() : '');
const isNumber = value => typeof value === 'number' && Number.isFinite(value);
const isWebAddress = value => /^https?:\/\/\S+$/i.test(value);

function textList(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  const single = text(value);
  return single ? [single] : [];
}

// Checks relief-areas.json and returns tidy data plus a list of problems.
// Each problem: { level: 'error' | 'warning' | 'note', where, message }
//   error   = must be fixed (the entry is skipped or shown as "not confirmed")
//   warning = worth a look
//   note    = just so you know; nothing to fix
export function prepareReliefData(raw, airportIndex) {
  const problems = [];
  const report = (level, where, message) => problems.push({ level, where, message });
  const airports = new Map();

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.airports)) {
    report('error', 'Whole file', 'The file needs an "airports" list, like this: "airports": [ ... ]');
    return { airports, problems, lastUpdated: '' };
  }

  raw.airports.forEach((rawAirport, airportNumber) => {
    let where = `Airport #${airportNumber + 1}`;
    if (!rawAirport || typeof rawAirport !== 'object' || Array.isArray(rawAirport)) {
      report('error', where, 'Each airport must be a block that starts with { and ends with }.');
      return;
    }
    const code = text(rawAirport.code).toUpperCase();
    if (code) where += ` (${code})`;
    if (!/^[A-Z]{3}$/.test(code)) {
      report('error', where, '"code" must be the airport\'s 3-letter code, for example "TPA". This airport is skipped until that is fixed.');
      return;
    }
    if (airports.has(code)) {
      report('error', where, `${code} appears twice. Keep a single block per airport. (The second one is skipped.)`);
      return;
    }

    const listed = airportIndex ? airportIndex.get(code) : null;
    let lat = isNumber(rawAirport.latitude) ? rawAirport.latitude : null;
    let lng = isNumber(rawAirport.longitude) ? rawAirport.longitude : null;
    if ((lat === null) !== (lng === null)) report('error', where, 'Give both "latitude" and "longitude" for the airport, or neither.');
    if (lat === null || lng === null) {
      lat = listed ? listed.lat : null;
      lng = listed ? listed.lng : null;
    }
    if (!listed && lat === null) {
      report('warning', where, `${code} isn't in data/airports.json, so phones can't find it by location (search still works). Add the airport's "latitude" and "longitude" to fix that.`);
    }
    const name = text(rawAirport.name) || (listed ? listed.name : code);
    if (!text(rawAirport.name)) report('warning', where, 'Add the airport\'s "name".');

    const sources = textList(rawAirport.sources);
    sources.filter(s => !isWebAddress(s)).forEach(s => report('warning', where, `This source isn't a web address starting with http:// or https://: "${s}"`));

    /* Terminals */
    const terminals = [];
    const terminalById = new Map();
    if (!Array.isArray(rawAirport.terminals)) {
      report('error', where, 'Add a "terminals" list. Relief areas must say which terminal they are in.');
    } else {
      rawAirport.terminals.forEach((rawTerminal, terminalNumber) => {
        const twhere = `${where} → terminal #${terminalNumber + 1}`;
        if (!rawTerminal || typeof rawTerminal !== 'object') { report('error', twhere, 'Each terminal must be a { ... } block.'); return; }
        const id = text(rawTerminal.id).toUpperCase();
        if (!id) { report('error', twhere, 'This terminal needs an "id", for example "C".'); return; }
        if (terminalById.has(id)) { report('error', twhere, `Terminal id "${id}" is used twice.`); return; }
        const gatesResult = expandGates(rawTerminal.gates);
        if (gatesResult.bad.length) report('warning', `${where} → terminal ${id}`, `Couldn't read these gates: ${gatesResult.bad.join(', ')}. Write them like "C1-C40, C42A".`);
        const terminal = {
          id,
          name: text(rawTerminal.name) || `Terminal ${id}`,
          gates: gatesResult.gates,
          gatesSpec: textList(rawTerminal.gates).join(', '),
          beforeSecurityOnly: rawTerminal.beforeSecurityOnly === true,
          secureAreaGroup: text(rawTerminal.secureAreaGroup).toLowerCase(),
          index: terminals.length,
        };
        if (!text(rawTerminal.name)) report('warning', `${where} → terminal ${id}`, 'Add a "name" people will recognise, such as "Concourse C".');
        terminals.push(terminal);
        terminalById.set(id, terminal);
      });
    }

    /* Relief areas */
    const reliefAreas = [];
    if (!Array.isArray(rawAirport.reliefAreas)) {
      report('error', where, 'Add a "reliefAreas" list. Use [] if none are known yet. The app will then say so clearly.');
    } else {
      rawAirport.reliefAreas.forEach((rawArea, areaNumber) => {
        let rwhere = `${where} → relief area #${areaNumber + 1}`;
        if (!rawArea || typeof rawArea !== 'object' || Array.isArray(rawArea)) {
          report('error', rwhere, 'Each relief area must be a block that starts with { and ends with }.');
          return;
        }
        const areaName = text(rawArea.name);
        if (areaName) rwhere += ` ("${areaName}")`;

        const terminalId = text(rawArea.terminal).toUpperCase();
        const terminal = terminalById.get(terminalId) || null;
        if (!terminalId) report('error', rwhere, 'Add "terminal": the id of one of this airport\'s terminals.');
        else if (!terminal) report('error', rwhere, `"terminal": "${rawArea.terminal}" doesn't match any terminal id. Use one of: ${terminals.map(t => t.id).join(', ') || '(no terminals listed)'}.`);

        let security = text(rawArea.beforeOrAfterSecurity).toLowerCase();
        if (!SECURITY_VALUES.includes(security)) {
          report('error', rwhere, '"beforeOrAfterSecurity" must be "before", "after" or "unknown". Until it is fixed, travelers see "not confirmed".');
          security = 'unknown';
        } else if (security === 'unknown') {
          report('warning', rwhere, 'Before or after security is "unknown". Travelers will see "not confirmed".');
        }

        let setting = text(rawArea.indoorOrOutdoor).toLowerCase();
        if (!SETTING_VALUES.includes(setting)) {
          report('error', rwhere, '"indoorOrOutdoor" must be "indoor", "outdoor", "covered" or "unknown".');
          setting = 'unknown';
        }

        let status = text(rawArea.status).toLowerCase();
        if (!STATUS_VALUES.includes(status)) {
          report('error', rwhere, '"status" must be "verified" or "unverified". Until it is fixed, it is shown as unverified.');
          status = 'unverified';
        }

        const nearestGate = text(rawArea.nearestGate).toUpperCase();
        if (nearestGate && terminal && terminal.gates.length && !terminal.gates.includes(nearestGate)) {
          report('warning', rwhere, `Gate ${nearestGate} isn't in ${terminal.name}'s gate list (${terminal.gatesSpec}). Check the gate or the list.`);
        }
        if (security === 'after' && !nearestGate) report('warning', rwhere, 'Add "nearestGate" so travelers can tell how close it is.');

        const directions = textList(rawArea.directions);
        if (!directions.length) report('warning', rwhere, 'Add short walking "directions".');

        let areaLat = rawArea.latitude;
        let areaLng = rawArea.longitude;
        const hasLat = areaLat !== null && areaLat !== undefined && areaLat !== '';
        const hasLng = areaLng !== null && areaLng !== undefined && areaLng !== '';
        if (hasLat || hasLng) {
          if (!isNumber(areaLat) || !isNumber(areaLng) || Math.abs(areaLat) > 90 || Math.abs(areaLng) > 180) {
            report('error', rwhere, '"latitude" and "longitude" must both be plain numbers (no quotes), like 27.9791 and -82.5349, or both null. The map pin is ignored for now.');
            areaLat = null;
            areaLng = null;
          } else if (lat !== null && distanceRough(lat, lng, areaLat, areaLng) > 15) {
            report('warning', rwhere, 'The map pin is more than 15 km from the airport. Check that latitude and longitude aren\'t swapped or missing a minus sign.');
          }
        } else {
          areaLat = null;
          areaLng = null;
        }
        if (setting === 'outdoor' && areaLat === null) {
          report('note', rwhere, 'Outdoor area without a map pin, so no "Get walking directions" button shows. That\'s fine if you don\'t know the exact spot.');
        }

        const areaSources = textList(rawArea.source);
        areaSources.filter(s => !isWebAddress(s)).forEach(s => report('warning', rwhere, `This source isn't a web address starting with http:// or https://: "${s}"`));
        if (status === 'verified' && !areaSources.length && !text(rawArea.statusNote)) {
          report('warning', rwhere, 'Marked "verified" without a "source" or "statusNote". Say how it was confirmed.');
        }

        const lastChecked = text(rawArea.lastChecked);
        if (lastChecked && !/^\d{4}-\d{2}-\d{2}$/.test(lastChecked)) report('warning', rwhere, '"lastChecked" should look like 2026-12-03 (year-month-day).');
        else if (lastChecked && Date.now() - Date.parse(lastChecked) > 365 * 24 * 3600 * 1000) report('warning', rwhere, `Last checked ${lastChecked}, over a year ago. It may be worth checking again.`);

        reliefAreas.push({
          index: reliefAreas.length,
          name: areaName,
          terminalId,
          terminal,
          nearestGate,
          security,
          setting,
          directions,
          notes: text(rawArea.notes),
          lat: areaLat,
          lng: areaLng,
          mapPinNote: text(rawArea.mapPinNote),
          status,
          statusNote: text(rawArea.statusNote),
          sources: areaSources.filter(isWebAddress),
          lastChecked,
        });
      });
    }

    airports.set(code, {
      code,
      name,
      city: text(rawAirport.city) || (listed ? listed.city : ''),
      note: text(rawAirport.note),
      sources: sources.filter(isWebAddress),
      lastChecked: text(rawAirport.lastChecked),
      lat,
      lng,
      terminals,
      terminalById,
      reliefAreas,
    });
  });

  return { airports, problems, lastUpdated: text(raw.lastUpdated) };
}

// Good-enough distance in km for the "pin far from airport" check.
function distanceRough(lat1, lng1, lat2, lng2) {
  const kmPerDegree = 111.32;
  const dx = (lng2 - lng1) * kmPerDegree * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const dy = (lat2 - lat1) * kmPerDegree;
  return Math.sqrt(dx * dx + dy * dy);
}
