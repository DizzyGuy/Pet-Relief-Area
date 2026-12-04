/* =====================================================================
   PET RELIEF FINDER - app.js (the main program)
   ---------------------------------------------------------------------
   ★ LOOKING FOR THE RELIEF-AREA DATA?  It's in  data/relief-areas.json
     Edit that file by hand. You don't need to touch this file.

   What this file does:
     • shows the screens: home → "where are you?" → results
     • asks the phone for its location (once, only when the big button
       is tapped) and matches it to the nearest airport
     • lets people search for an airport by name, city or code
     • remembers the last airport looked at, on the phone only

   Screens are addressed by the part of the web address after "#":
     #/                          home
     #/search                    search for an airport
     #/nearest                   "closest airport" (when not at one)
     #/airport/TPA               "where are you at TPA?"
     #/airport/TPA/after/C/C40   results: past security in C, near gate C40
     #/airport/TPA/before        results: not through security yet
     #/airport/TPA/all           results: every relief area at TPA

   Testing tip: add ?at=LATITUDE,LONGITUDE to the address to pretend the
   phone is somewhere else, e.g.  index.html?at=27.9772,-82.5311  (TPA).
   ===================================================================== */

import { loadData } from './data.js';
import { nearestAirports, searchAirports } from './geo.js';
import { rankReliefAreas, describeReach, parseGate } from './rank.js';

/* ---------- Settings you might want to tweak ---------- */
const SETTINGS = {
  atAirportKm: 5,             // closer than this to an airport = "you're at it"
  maxAccuracyMeters: 3000,    // vaguer phone locations are double-checked with the traveler
  locationTimeoutMs: 15000,   // how long to wait for the phone's location
  rememberHours: 12,          // how long the home screen offers "Back to TPA"
};

const STORAGE_KEY = 'petReliefFinder.lastAirport';

/* ---------- App state ---------- */
const state = {
  isReady: false,
  airportList: [],
  airportIndex: new Map(),
  reliefAirports: new Map(),
  reliefError: null,
  airportListError: null,
  lastFix: null,          // last phone location result
  detectedCode: null,     // airport we matched from the phone's location
  searchMessage: '',      // explanation shown on the search screen
  locateToken: 0,         // lets us ignore a location answer the traveler no longer wants
  installPrompt: null,
  testLocation: readTestLocation(),
};

const main = document.getElementById('main');
const backButton = document.getElementById('back-button');
const announcer = document.getElementById('announcer');
let currentRoute = { name: 'home' };
let routeSequence = 0;
let firstRender = true;

const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_APPLE = IS_IOS || /Macintosh/.test(navigator.userAgent);
const USE_MILES = /^en(-(US|GB|LR|MM))?$/i.test(navigator.language || 'en-US');

/* ---------- Start up ---------- */
const ready = loadData().then(result => {
  state.airportList = result.airportList;
  state.airportIndex = result.airportIndex;
  state.airportListError = result.airportListError;
  if (result.relief) state.reliefAirports = result.relief.airports;
  state.reliefError = result.reliefError;
  if (result.relief && result.relief.problems.some(p => p.level === 'error')) {
    console.warn('Pet Relief Finder: data/relief-areas.json has problems. Open check-data.html to see them.', result.relief.problems);
  }
  state.isReady = true;
});

window.addEventListener('popstate', route);
backButton.addEventListener('click', goBack);
document.addEventListener('click', onClick);
main.addEventListener('change', onRefineChange);
main.addEventListener('input', debounce(onRefineInput, 400));
main.addEventListener('input', debounce(onSearchInput, 120));
main.addEventListener('submit', onSubmit);
setupInstall();
registerServiceWorker();
// The first screen is drawn at the very end of this file, once everything is defined.

/* =====================================================================
   NAVIGATION
   ===================================================================== */

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(safeDecode);
  if (!parts.length) return { name: 'home' };
  if (parts[0] === 'search') return { name: 'search' };
  if (parts[0] === 'nearest') return { name: 'nearest' };
  if (parts[0] === 'airport' && parts[1]) {
    const code = parts[1].toUpperCase();
    if (!parts[2]) return { name: 'airport', code };
    if (parts[2] === 'all') return { name: 'results', code, side: null, terminalId: null, gate: null };
    if (parts[2] === 'before') return { name: 'results', code, side: 'before', terminalId: up(parts[3]), gate: null };
    if (parts[2] === 'after') return { name: 'results', code, side: 'after', terminalId: up(parts[3]), gate: up(parts[4]) };
  }
  return { name: 'home' };
}

function resultsHash(code, side, terminalId, gate) {
  const bits = ['#/airport', code, side || 'all'];
  if (side && terminalId) bits.push(encodeURIComponent(terminalId));
  if (side === 'after' && terminalId && gate) bits.push(encodeURIComponent(gate));
  return bits.join('/');
}

// Go to a screen. Each step is added to the browser history, so the
// phone's own Back button/gesture works too.
function go(hash, options = {}) {
  const depth = (history.state && history.state.depth) || 0;
  if (options.replace) history.replaceState({ depth }, '', hash);
  else if (location.hash !== hash) history.pushState({ depth: depth + 1 }, '', hash);
  route();
}

function goBack() {
  if (history.state && history.state.depth > 0) { history.back(); return; }
  const r = currentRoute;
  go(r.name === 'results' ? `#/airport/${r.code}` : '#/', { replace: true });
}

async function route() {
  const r = parseRoute();
  const sequence = ++routeSequence;
  currentRoute = r;
  state.locateToken++; // a new screen cancels any location lookup still running
  if (r.name !== 'search') state.searchMessage = '';
  if (r.name === 'home') { renderHome(); return; }
  if (!state.isReady) {
    backButton.hidden = false;
    main.innerHTML = '<p class="loading">Loading airport information…</p>';
  }
  await ready;
  if (sequence !== routeSequence) return; // the traveler already moved on
  if (r.name === 'search') renderSearch();
  else if (r.name === 'nearest') renderNearest();
  else if (r.name === 'airport') renderAirport(r.code);
  else if (r.name === 'results') renderResults(r);
}

// Put a screen on the page and move keyboard/screen-reader focus to its heading.
function show(html, options = {}) {
  main.innerHTML = html;
  document.title = options.title ? `${options.title} - Pet Relief Finder` : 'Pet Relief Finder';
  backButton.hidden = currentRoute.name === 'home';
  if (options.focus !== false && !firstRender) {
    const heading = main.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }
  window.scrollTo(0, 0);
  firstRender = false;
}

/* =====================================================================
   SCREENS
   ===================================================================== */

function renderHome() {
  const last = getLastAirport();
  const testNote = state.testLocation
    ? `<p class="notice">${icon('info')}<span>Test mode: the app will pretend you are at ${state.testLocation.lat}, ${state.testLocation.lng}.</span></p>`
    : '';
  show(`
    <section class="screen home">
      ${testNote}
      <h1 class="home-title">Find a pet relief area, fast</h1>
      <p class="lead">For travelers with pets and service animals at the airport.</p>
      <button type="button" class="btn btn-primary btn-huge" data-action="find">
        ${icon('pin')}<span>Find nearest relief area</span>
      </button>
      <p class="privacy-note">${icon('lock')}<span>We use your location once, only to tell which airport you're at. It stays on your phone.</span></p>
      <a class="btn btn-secondary" href="#/search">${icon('search')}<span>Search by airport name or code</span></a>
      ${last ? `<a class="btn btn-tertiary" href="${esc(last.hash)}">Back to ${esc(last.code)} relief areas</a>` : ''}
      <p class="disclaimer">Locations can change. Always follow airport signs and staff directions.</p>
      <div id="install-slot">${installHtml()}</div>
    </section>`, { title: '' });
}

function renderLocating() {
  backButton.hidden = true;
  document.title = 'Finding your airport - Pet Relief Finder';
  main.innerHTML = `
    <section class="screen center">
      <div class="spinner" aria-hidden="true"></div>
      <h1 tabindex="-1">Finding your airport…</h1>
      <p>If your phone asks, tap <strong>Allow</strong> so we can see which airport you're at.</p>
      <p id="locating-slow" class="small" hidden>This is taking a while. You can search instead.</p>
      <a class="btn btn-secondary" href="#/search">${icon('search')}<span>Search instead</span></a>
      <button type="button" class="btn btn-link" data-action="cancel-locate">Cancel</button>
    </section>`;
  main.querySelector('h1').focus({ preventScroll: true });
  announce('Finding your airport.');
}

function renderNearest() {
  const fix = state.lastFix;
  if (!fix || !fix.nearest.length) { go('#/', { replace: true }); return; }
  const [first, ...others] = fix.nearest;
  const vague = fix.accuracy > SETTINGS.maxAccuracyMeters;
  const intro = vague
    ? `Your phone only knows roughly where you are (within about ${formatDistance(fix.accuracy / 1000)}), so please confirm your airport.`
    : `You don't seem to be at an airport right now. The closest one is ${formatDistance(first.km)} away.`;
  show(`
    <section class="screen">
      ${fix.isTest ? `<p class="notice">${icon('info')}<span>Using the test location from the web address.</span></p>` : ''}
      <h1>Closest airport</h1>
      <p>${esc(intro)}</p>
      <ul class="result-links">${airportLinkHtml(first.airport, formatDistance(first.km) + ' away', true)}</ul>
      ${others.length ? `<h2 class="group-label">Other nearby airports</h2>
      <ul class="result-links">${others.map(o => airportLinkHtml(o.airport, formatDistance(o.km) + ' away')).join('')}</ul>` : ''}
      <a class="btn btn-secondary" href="#/search">${icon('search')}<span>Search for a different airport</span></a>
    </section>`, { title: 'Closest airport' });
}

function renderSearch() {
  show(`
    <section class="screen">
      <h1>Find your airport</h1>
      ${state.searchMessage ? `<p class="notice">${icon('info')}<span>${esc(state.searchMessage)}</span></p>` : ''}
      <form class="search-form" role="search" data-form="search" novalidate>
        <label class="field-label" for="airport-search">Airport name, city or 3-letter code</label>
        <input id="airport-search" class="field" type="search" placeholder="For example TPA or Tampa"
               autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">
      </form>
      <div id="search-results">${searchResultsHtml('')}</div>
    </section>`, { title: 'Find your airport', focus: false });
  const input = document.getElementById('airport-search');
  // Put the cursor in the box so the keyboard is ready to type.
  input.focus({ preventScroll: true });
  if (state.searchMessage) announce(state.searchMessage);
  if (state.airportListError) {
    document.getElementById('search-results').innerHTML =
      `<p class="notice notice-warn">${icon('warn')}<span>The airport list didn't load (${esc(state.airportListError.message)}). Airports with listed relief areas are still shown below.</span></p>` +
      searchResultsHtml('');
  }
}

function onSearchInput(event) {
  if (!event.target.matches('#airport-search')) return;
  const box = document.getElementById('search-results');
  if (!box) return;
  const query = event.target.value;
  box.innerHTML = searchResultsHtml(query);
  if (query.trim()) {
    const count = box.querySelectorAll('.airport-link').length;
    announce(count ? `${count} airport${count === 1 ? '' : 's'} found.` : 'No airports found.');
  }
}

function searchResultsHtml(query) {
  if (!query.trim()) {
    const listed = Array.from(state.reliefAirports.values()).filter(a => a.reliefAreas.length);
    if (!listed.length) return '';
    return `<h2 class="group-label">Airports with relief areas listed</h2>
      <ul class="result-links">${listed.map(a => airportLinkHtml(state.airportIndex.get(a.code) || a)).join('')}</ul>`;
  }
  const results = searchAirports(state.airportList, query, hasReliefData);
  if (!results.length) {
    return `<p class="empty">No airports match “${esc(query.trim())}”. Try the city, or the 3-letter code on your boarding pass.</p>`;
  }
  return `<ul class="result-links">${results.map(a => airportLinkHtml(a)).join('')}</ul>`;
}

function renderAirport(code) {
  if (state.reliefError) { renderDataError(state.reliefError); return; }
  const relief = state.reliefAirports.get(code);
  const listed = state.airportIndex.get(code);
  if (!relief && !listed) { renderUnknownAirport(code); return; }
  if (!relief || !relief.reliefAreas.length) { renderNone(code, relief, listed); return; }
  renderWhere(relief);
}

// "Where are you right now?" - one tap here shows the sorted list.
function renderWhere(airport) {
  const gateAreas = airport.terminals.filter(t => !t.beforeSecurityOnly);
  const detected = state.detectedCode === airport.code;
  show(`
    <section class="screen">
      ${airportLineHtml(airport, detected)}
      <h1>Where are you right now?</h1>
      <a class="btn btn-choice btn-choice-wide" href="${resultsHash(airport.code, 'before')}">
        ${icon('door')}<span class="choice-text"><span class="choice-title">Not through security yet</span>
        <span class="choice-sub">Check-in, baggage claim or outside</span></span>
      </a>
      ${gateAreas.length ? `
      <h2 class="group-label">Past security, at the gates:</h2>
      <div class="choice-grid">
        ${gateAreas.map(t => `
          <a class="btn btn-choice" href="${resultsHash(airport.code, 'after', t.id)}">
            <span class="choice-text"><span class="choice-title">${esc(t.name)}</span>
            ${t.gates.length ? `<span class="choice-sub">Gates ${esc(t.gates[0])}–${esc(t.gates[t.gates.length - 1])}</span>` : ''}</span>
          </a>`).join('')}
      </div>` : ''}
      <a class="btn btn-link" href="${resultsHash(airport.code, null)}">Not sure? Show all relief areas</a>
      <p class="small center-text">${detected ? `Not at ${esc(airport.code)}? ` : ''}<a href="#/search">Choose a different airport</a></p>
    </section>`, { title: `Where are you at ${airport.code}?` });
}

function renderResults(r) {
  if (state.reliefError) { renderDataError(state.reliefError); return; }
  const airport = state.reliefAirports.get(r.code);
  if (!airport || !airport.reliefAreas.length) { renderAirport(r.code); return; }

  // Tidy up an address that names a terminal this airport doesn't have.
  if (r.terminalId && !airport.terminalById.has(r.terminalId)) {
    go(r.side === 'after' ? `#/airport/${r.code}` : resultsHash(r.code, r.side), { replace: true });
    return;
  }
  if (r.side === 'after' && (!r.terminalId || airport.terminalById.get(r.terminalId).beforeSecurityOnly)) {
    go(`#/airport/${r.code}`, { replace: true });
    return;
  }

  rememberAirport(airport.code);
  const title = r.side === 'after' ? 'Closest relief areas'
    : r.side === 'before' ? 'Relief areas before security'
    : `All relief areas at ${airport.code}`;
  const sources = airport.sources.map((url, i) => `<a href="${esc(url)}" target="_blank" rel="noopener">${airport.sources.length > 1 ? `source ${i + 1}` : 'source'}</a>`).join(', ');
  // Kept short above the list, so the best match shows without scrolling.
  show(`
    <section class="screen results">
      ${airportLineHtml(airport, state.detectedCode === airport.code)}
      <h1>${esc(title)}</h1>
      <div class="you-are">
        <p class="you-are-line"><span><span class="you-label">You:</span> <span id="you-are-text">${esc(positionText(airport, r))}</span></span>
          <a class="change-link" href="#/airport/${esc(airport.code)}">Change<span class="visually-hidden"> where you are</span></a></p>
        ${refineHtml(airport, r)}
      </div>
      <ol class="results-list" id="results-list" aria-label="Relief areas at ${esc(airport.code)}${r.side ? ', best match first' : ''}">${resultCardsHtml(airport, r)}</ol>
      <div class="help-box">
        <h2>Can't find it?</h2>
        <p>Ask any airport employee or an information desk. Locations can change, so follow airport signs.</p>
        ${airport.note ? `<p class="airport-note">${icon('info')}<span>${esc(airport.note)}</span></p>` : ''}
        <p class="small">${airport.lastChecked ? `Airport information last checked ${esc(formatDate(airport.lastChecked))}` : 'Information'}${sources ? ` (${sources})` : ''}.</p>
      </div>
    </section>`, { title });
}

function resultCardsHtml(airport, position) {
  const ranked = rankReliefAreas(airport, position);
  return ranked.map((item, i) => cardHtml(item, i, airport, position)).join('');
}

// Called when the traveler picks a gate or a part of the airport on the
// results screen: re-sort the list without reloading the screen.
function updatePosition(changes) {
  const list = document.getElementById('results-list');
  if (!list || currentRoute.name !== 'results') return;
  const r = Object.assign({}, currentRoute, changes);
  const airport = state.reliefAirports.get(r.code);
  if (!airport) return;
  currentRoute = r;
  history.replaceState(history.state, '', resultsHash(r.code, r.side, r.terminalId, r.gate));
  rememberAirport(r.code);
  list.innerHTML = resultCardsHtml(airport, r);
  document.getElementById('you-are-text').textContent = positionText(airport, r);
  const first = rankReliefAreas(airport, r)[0];
  announce(`List updated. Best match: ${first.area.security === 'unknown' ? 'security not confirmed' : `${first.area.security} security`}, ${cardTitle(first.area)}.`);
}

function onRefineChange(event) {
  const el = event.target;
  if (el.matches('[data-refine="gate"]')) updatePosition({ gate: el.value || null });
  else if (el.matches('[data-refine="area"]')) updatePosition({ terminalId: el.value || null });
}

function onRefineInput(event) {
  const el = event.target;
  if (el.matches('[data-refine="gate-text"]') && el.isConnected) applyTypedGate(el.value);
}

// Typed gate ("12", "c12", "Gate C 12") -> re-sort, but only if it changed.
function applyTypedGate(value) {
  const airport = state.reliefAirports.get(currentRoute.code);
  const terminal = airport && airport.terminalById.get(currentRoute.terminalId);
  const gate = cleanGateInput(value, terminal);
  if (gate !== (currentRoute.gate || null)) updatePosition({ gate });
}

function onSubmit(event) {
  const form = event.target;
  if (form.matches('[data-form="search"]')) {
    event.preventDefault();
    const input = form.querySelector('input');
    const box = document.getElementById('search-results');
    if (!input || !box || !input.value.trim()) return;
    box.innerHTML = searchResultsHtml(input.value); // don't wait for the typing pause
    const firstLink = box.querySelector('.airport-link');
    if (firstLink) go(firstLink.getAttribute('href'));
    else announce('No airports found.');
  } else if (form.matches('[data-form="gate"]')) {
    event.preventDefault();
    const input = form.querySelector('input');
    if (!input) return;
    applyTypedGate(input.value);
    input.blur(); // closes the phone keyboard so the list is visible
  }
}

function renderNone(code, relief, listed) {
  const airport = relief || listed;
  const name = airport.name;
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${name} pet relief area`)}`;
  show(`
    <section class="screen">
      ${airportLineHtml(airport, state.detectedCode === code)}
      <h1>No relief areas listed for ${esc(code)} yet</h1>
      <p class="lead">We don't have any relief area locations for ${esc(name)}, and we never guess.</p>
      ${relief && relief.note ? `<p class="airport-note">${icon('info')}<span>${esc(relief.note)}</span></p>` : ''}
      <h2 class="group-label">What you can do</h2>
      <ul class="todo">
        <li><strong>Ask any airport employee</strong> or an information desk where the nearest pet or service animal relief area is.</li>
        <li>Look for signs with a dog symbol, or “Pet Relief” / “Service Animal Relief Area”.</li>
        <li>If you're past security, ask before you leave the secure area. Many airports have a relief area after security.</li>
      </ul>
      <a class="btn btn-primary" href="${esc(searchUrl)}" target="_blank" rel="noopener">${icon('search')}<span>Search the web for ${esc(code)} relief areas</span><span class="visually-hidden"> (opens a new tab)</span></a>
      <a class="btn btn-secondary" href="#/search">Choose a different airport</a>
    </section>`, { title: `No relief areas listed for ${code}` });
}

function renderUnknownAirport(code) {
  show(`
    <section class="screen">
      <h1>We couldn't find “${esc(code)}”</h1>
      <p>There's no airport with that code in our list. Check the 3-letter code on your boarding pass, or search by city.</p>
      <a class="btn btn-primary" href="#/search">${icon('search')}<span>Search for your airport</span></a>
    </section>`, { title: 'Airport not found' });
}

function renderDataError(err) {
  const isTypingMistake = err && err.kind === 'syntax';
  show(`
    <section class="screen">
      <h1>Relief area information didn't load</h1>
      <p>${isTypingMistake
        ? 'The relief area data file has a typing mistake, so locations can\'t be shown right now.'
        : 'Check your internet connection and try again. Once the app has loaded once, it also works offline.'}</p>
      <button type="button" class="btn btn-primary" data-action="retry">Try again</button>
      <p>In the meantime, ask any airport employee or an information desk for the nearest relief area.</p>
      ${isTypingMistake ? `<p class="small">For whoever looks after this app: ${esc(err.message)} Open <a href="check-data.html">check-data.html</a> for details.</p>` : ''}
    </section>`, { title: 'Information not loaded' });
}

/* =====================================================================
   RESULT CARDS
   ===================================================================== */

const SECURITY_BAND = {
  after: { text: 'After security', icon: 'shield' },
  before: { text: 'Before security', icon: 'door' },
  unknown: { text: 'Security: not confirmed', icon: 'question' },
};
const SETTING_LABEL = { indoor: 'Indoor', outdoor: 'Outdoor', covered: 'Covered (sheltered)', unknown: 'Not confirmed' };

function cardTitle(area) {
  if (area.name) return area.name;
  if (area.nearestGate) return `Relief area near Gate ${area.nearestGate}`;
  return area.terminal ? `Relief area, ${area.terminal.name}` : 'Relief area';
}

function cardHtml(item, i, airport, position) {
  const area = item.area;
  const band = SECURITY_BAND[area.security];
  const reach = describeReach(item.reach, area, airport, position);
  // Only call it "closest" when we know roughly where the traveler is.
  const knowsWhere = position.side === 'after' || (position.side === 'before' && Boolean(position.terminalId));
  const isFirst = i === 0 && knowsWhere;
  const pill = !isFirst ? '' : item.tier === 0 ? 'Closest to you' : 'Best option for you';
  const terminalName = area.terminal ? area.terminal.name : (area.terminalId || 'Not listed');
  const gateText = area.nearestGate ? `Gate ${area.nearestGate}` : (area.security === 'before' ? 'Not near a gate' : 'Not listed');
  const directions = area.directions.length > 1
    ? `<ol class="directions-list">${area.directions.map(d => `<li>${esc(d)}</li>`).join('')}</ol>`
    : `<p>${esc(area.directions[0] || 'No directions listed yet. Ask airport staff.')}</p>`;
  return `
    <li class="card${isFirst ? ' card-top' : ''}">
      <article aria-labelledby="area-${i}">
        <h2 class="card-heading" id="area-${i}"><span class="sec-band sec-${area.security}">${icon(band.icon)}<span>${band.text}</span></span><span class="visually-hidden">: </span><span class="card-title">${esc(cardTitle(area))}</span></h2>
        <div class="card-body">
          ${pill ? `<p class="pill">${icon('check')}<span>${pill}</span></p>` : ''}
          <dl class="facts">
            <div><dt>Terminal</dt><dd>${esc(terminalName)}</dd></div>
            <div><dt>Nearest gate</dt><dd>${esc(gateText)}</dd></div>
            <div><dt>Indoor or outdoor</dt><dd>${esc(SETTING_LABEL[area.setting])}</dd></div>
          </dl>
          ${reach ? `<p class="reach reach-${reach.tone}">${icon(reach.tone === 'good' ? 'check' : 'warn')}<span>${esc(reach.text)}</span></p>` : ''}
          <div class="directions">
            <h3>How to get there</h3>
            ${directions}
          </div>
          ${area.notes ? `<p class="notes"><strong>Notes:</strong> ${esc(area.notes)}</p>` : ''}
          ${mapsHtml(area)}
          ${statusHtml(area)}
        </div>
      </article>
    </li>`;
}

// "Get walking directions" - only for outdoor areas that have a map pin.
function mapsHtml(area) {
  if (area.setting !== 'outdoor') return '';
  if (area.lat === null || area.lng === null) {
    return `<p class="no-pin">${icon('info')}<span>No map pin for this spot yet. Use the directions above.</span></p>`;
  }
  const destination = encodeURIComponent(`${area.lat},${area.lng}`);
  const google = `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=walking`;
  const apple = `https://maps.apple.com/?daddr=${destination}&dirflg=w`;
  return `
    <div class="maps">
      <a class="btn btn-secondary btn-maps" href="${IS_APPLE ? apple : google}" target="_blank" rel="noopener">
        ${icon('route')}<span>Get walking directions</span><span class="visually-hidden"> (opens ${IS_APPLE ? 'Apple Maps' : 'Google Maps'})</span>
      </a>
      ${IS_APPLE ? `<a class="maps-alt" href="${google}" target="_blank" rel="noopener">Open in Google Maps instead</a>` : ''}
      ${area.mapPinNote ? `<p class="pin-note">${esc(area.mapPinNote)}</p>` : ''}
    </div>`;
}

function statusHtml(area) {
  const date = area.lastChecked ? formatDate(area.lastChecked) : '';
  const about = `<span class="visually-hidden"> for ${esc(cardTitle(area))} (opens a new tab)</span>`;
  const links = area.sources.map((url, i) =>
    `<a href="${esc(url)}" target="_blank" rel="noopener">${area.sources.length > 1 ? `Source ${i + 1}` : 'Source'}${about}</a>`).join(' · ');
  if (area.status === 'verified') {
    return `<p class="status status-verified">${icon('check')}<span><strong>Verified.</strong> ${esc(area.statusNote || 'Confirmed from an official source.')}${date ? ` Checked ${esc(date)}.` : ''} ${links}</span></p>`;
  }
  return `<p class="status status-unverified">${icon('warn')}<span><strong>Unverified.</strong> ${esc(area.statusNote || 'This hasn\'t been confirmed yet.')} Please check with airport staff.${date ? ` Last checked ${esc(date)}.` : ''} ${links}</span></p>`;
}

function positionText(airport, r) {
  const terminal = r.terminalId ? airport.terminalById.get(r.terminalId) : null;
  if (r.side === 'after') return `Past security in ${terminal ? terminal.name : 'the gates area'}${r.gate ? `, near Gate ${r.gate}` : ''}`;
  if (r.side === 'before') return `Not through security yet${terminal ? `, ${terminal.name}` : ''}`;
  return 'Not set';
}

// The optional "which gate?" / "which part of the airport?" control.
function refineHtml(airport, r) {
  if (r.side === 'after') {
    const terminal = airport.terminalById.get(r.terminalId);
    if (terminal.gates.length) {
      return `
        <label class="field-label" for="gate-select">Near which gate? <span class="optional">(optional)</span></label>
        <select id="gate-select" class="field" data-refine="gate">
          <option value="">Choose your gate</option>
          ${terminal.gates.map(g => `<option value="${esc(g)}"${g === r.gate ? ' selected' : ''}>Gate ${esc(g)}</option>`).join('')}
        </select>`;
    }
    return `
      <form data-form="gate" novalidate>
        <label class="field-label" for="gate-input">Your gate <span class="optional">(optional)</span></label>
        <input id="gate-input" class="field" type="text" data-refine="gate-text" value="${esc(r.gate || '')}"
               placeholder="For example ${esc(exampleGate(airport, terminal))}" autocomplete="off" autocorrect="off"
               autocapitalize="characters" spellcheck="false" enterkeyhint="done">
      </form>`;
  }
  if (r.side === 'before') {
    const parts = landsideParts(airport);
    if (parts.length < 2) return '';
    return `
      <label class="field-label" for="area-select">Which part of the airport? <span class="optional">(optional)</span></label>
      <select id="area-select" class="field" data-refine="area">
        <option value="">Not sure / anywhere</option>
        ${parts.map(t => `<option value="${esc(t.id)}"${t.id === r.terminalId ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>`;
  }
  return `<a class="btn btn-secondary" href="#/airport/${esc(airport.code)}">Tell us where you are to sort the list</a>`;
}

// Parts of the airport someone could be in before security.
function landsideParts(airport) {
  const hasLandsideOnly = airport.terminals.some(t => t.beforeSecurityOnly);
  return airport.terminals.filter(t => t.beforeSecurityOnly || !hasLandsideOnly ||
    airport.reliefAreas.some(a => a.terminalId === t.id && a.security === 'before'));
}

function exampleGate(airport, terminal) {
  const withGate = airport.reliefAreas.find(a => a.terminalId === terminal.id && a.nearestGate);
  if (withGate) return withGate.nearestGate;
  return /^[A-Z]$/.test(terminal.id) ? `${terminal.id}12` : '12';
}

// "c 12", "gate 12", "12" (in terminal C) -> "C12"
function cleanGateInput(value, terminal) {
  let gate = String(value || '').toUpperCase().replace(/GATE/g, '').replace(/\s+/g, '');
  if (!gate) return null;
  if (/^\d+[A-Z]?$/.test(gate) && terminal && /^[A-Z]$/.test(terminal.id)) gate = terminal.id + gate;
  return parseGate(gate) ? gate : null;
}

/* =====================================================================
   SMALL SHARED PIECES
   ===================================================================== */

function airportLineHtml(airport, detected) {
  return detected
    ? `<p class="airport-line">${icon('pin')}<span>You're at <strong>${esc(airport.name)}</strong> (${esc(airport.code)})</span></p>`
    : `<p class="airport-line"><span><strong>${esc(airport.name)}</strong> (${esc(airport.code)})</span></p>`;
}

function airportLinkHtml(airport, extra = '', highlight = false) {
  const listed = hasReliefData(airport.code);
  const place = placeText(airport);
  return `
    <li>
      <a class="airport-link${highlight ? ' airport-link-strong' : ''}" href="#/airport/${esc(airport.code)}">
        <span class="airport-code">${esc(airport.code)}</span>
        <span class="airport-text">
          <span class="airport-name">${esc(airport.name)}</span>
          <span class="airport-place">${esc([place, extra].filter(Boolean).join(' · '))}</span>
          ${listed ? `<span class="badge">${pawIcon()}Relief areas listed</span>` : ''}
        </span>
      </a>
    </li>`;
}

function hasReliefData(code) {
  const airport = state.reliefAirports.get(code);
  return Boolean(airport && airport.reliefAreas.length);
}

function placeText(airport) {
  if (!airport.city) return '';
  if (airport.region) return `${airport.city}, ${airport.region}`;
  if (airport.country && airport.country !== 'US') return `${airport.city}, ${countryName(airport.country)}`;
  return airport.city;
}

function countryName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch (err) {
    return code;
  }
}

function formatDistance(km) {
  if (USE_MILES) {
    const miles = km * 0.621371;
    if (miles < 0.1) return 'less than 0.1 mi';
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  }
  if (km < 1) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

function formatDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function up(value) { return value ? value.toUpperCase() : null; }

function safeDecode(value) {
  try { return decodeURIComponent(value); } catch (err) { return value; }
}

function debounce(fn, wait) {
  let timer;
  return event => { clearTimeout(timer); timer = setTimeout(() => fn(event), wait); };
}

// Tells screen-reader users about changes that happen without a new screen.
function announce(message) {
  announcer.textContent = '';
  setTimeout(() => { announcer.textContent = message; }, 50);
}

/* ---------- Icons (simple line drawings; hidden from screen readers) ---------- */
const ICONS = {
  pin: '<path d="M12 21.5s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z"/><circle cx="12" cy="9.5" r="2.6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.6-4.6"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  warn: '<path d="M12 3.5L2.5 20h19L12 3.5z"/><path d="M12 10v4.5"/><path d="M12 17.6v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.6v.01"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/>',
  shield: '<path d="M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  door: '<path d="M13 4h6v16h-6"/><path d="M9 8l4 4-4 4"/><path d="M13 12H3"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.4 2.1-2.4 3.6"/><path d="M12 17v.01"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function pawIcon() {
  return '<svg class="icon icon-paw" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor"><ellipse cx="12" cy="16.2" rx="5.2" ry="4.3"/><ellipse cx="5.6" cy="10.6" rx="1.9" ry="2.5" transform="rotate(-20 5.6 10.6)"/><ellipse cx="9.3" cy="6.6" rx="1.9" ry="2.6"/><ellipse cx="14.7" cy="6.6" rx="1.9" ry="2.6"/><ellipse cx="18.4" cy="10.6" rx="1.9" ry="2.5" transform="rotate(20 18.4 10.6)"/></svg>';
}

/* =====================================================================
   FINDING THE NEAREST AIRPORT (phone location)
   ===================================================================== */

const LOCATION_MESSAGES = {
  denied: 'Location is turned off for this app, and that\'s fine. Search for your airport instead.',
  timeout: 'Your phone took too long to find its location. Search for your airport instead.',
  unavailable: 'Your phone couldn\'t find its location (this often happens indoors). Search for your airport instead.',
  unsupported: 'This browser can\'t share your location. Search for your airport instead.',
  insecure: 'Location only works when the app is opened from a secure (https://) web address. Search for your airport instead.',
  noAirports: 'The airport list didn\'t load, so we couldn\'t match your location. Search for your airport instead.',
};

function findNearest() {
  const token = ++state.locateToken;
  renderLocating();

  if (state.testLocation) {
    const fake = { coords: { latitude: state.testLocation.lat, longitude: state.testLocation.lng, accuracy: 25 } };
    ready.then(() => handlePosition(fake, token, true));
    return;
  }
  if (!window.isSecureContext) { ready.then(() => locationFailed(token, 'insecure')); return; }
  if (!('geolocation' in navigator)) { ready.then(() => locationFailed(token, 'unsupported')); return; }

  // Ask right away (while the tap is fresh) and load data at the same time.
  // Low accuracy is enough to tell airports apart, and it's faster indoors.
  const position = new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: SETTINGS.locationTimeoutMs,
      maximumAge: 5 * 60 * 1000,
    });
  });
  const slowTimer = setTimeout(() => {
    const note = document.getElementById('locating-slow');
    if (note && token === state.locateToken) note.hidden = false;
  }, 6000);
  Promise.all([position, ready]).then(
    ([pos]) => { clearTimeout(slowTimer); handlePosition(pos, token, false); },
    err => {
      clearTimeout(slowTimer);
      const reason = err && err.code === 1 ? 'denied' : err && err.code === 3 ? 'timeout' : 'unavailable';
      locationFailed(token, reason);
    });
}

function handlePosition(pos, token, isTest) {
  if (token !== state.locateToken) return; // the traveler went somewhere else meanwhile
  const { latitude, longitude, accuracy } = pos.coords;
  const nearest = nearestAirports(state.airportList, latitude, longitude, 3);
  if (!nearest.length) { locationFailed(token, 'noAirports'); return; }
  state.lastFix = { accuracy: accuracy || 0, nearest, isTest };
  const top = nearest[0];
  if (top.km <= SETTINGS.atAirportKm && (accuracy || 0) <= SETTINGS.maxAccuracyMeters) {
    state.detectedCode = top.airport.code;
    announce(`You're at ${top.airport.name}.`);
    go(`#/airport/${top.airport.code}`);
  } else {
    state.detectedCode = null;
    go('#/nearest');
  }
}

function locationFailed(token, reason) {
  if (token !== state.locateToken) return;
  state.searchMessage = LOCATION_MESSAGES[reason] || LOCATION_MESSAGES.unavailable;
  go('#/search'); // the search screen shows (and reads out) the message
}

function readTestLocation() {
  const match = /[?&]at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(location.search);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/* =====================================================================
   CLICKS, MEMORY, INSTALLING, OFFLINE
   ===================================================================== */

function onClick(event) {
  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.getAttribute('data-action');
    if (action === 'find') findNearest();
    else if (action === 'cancel-locate') { state.locateToken++; renderHome(); }
    else if (action === 'retry') location.reload();
    else if (action === 'install') promptInstall();
    return;
  }
  // Links inside the app ("#/...") go through go() so Back works nicely.
  const link = event.target.closest('a[href^="#/"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link.getAttribute('href'));
}

// Remembers the last airport (on this phone only) for the home screen.
function rememberAirport(code) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, hash: location.hash, at: Date.now() }));
  } catch (err) { /* private browsing: nothing to do */ }
}

function getLastAirport() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || !/^[A-Z]{3}$/.test(saved.code) || !/^#\/airport\//.test(saved.hash)) return null;
    if (Date.now() - saved.at > SETTINGS.rememberHours * 3600 * 1000) return null;
    return saved;
  } catch (err) {
    return null;
  }
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function setupInstall() {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    state.installPrompt = event;
    refreshInstallSlot();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    refreshInstallSlot();
  });
}

function installHtml() {
  if (isStandalone()) return '';
  if (state.installPrompt) {
    return `<button type="button" class="btn btn-tertiary" data-action="install">${pawIcon()}<span>Add this app to your home screen</span></button>`;
  }
  if (IS_IOS) {
    return `<details class="install-tip"><summary>Add this app to your home screen</summary>
      <p>In Safari, tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.</p></details>`;
  }
  return '';
}

function refreshInstallSlot() {
  const slot = document.getElementById('install-slot');
  if (slot) slot.innerHTML = installHtml();
}

async function promptInstall() {
  const promptEvent = state.installPrompt;
  if (!promptEvent) return;
  state.installPrompt = null;
  promptEvent.prompt();
  try { await promptEvent.userChoice; } catch (err) { /* ignore */ }
  refreshInstallSlot();
}

// The service worker keeps a copy of the app so it opens with poor or no signal.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const register = () => navigator.serviceWorker.register('service-worker.js')
    .catch(err => console.warn('Offline support unavailable:', err));
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

/* ---------- Draw the first screen (last, so everything above is ready) ---------- */
route();
