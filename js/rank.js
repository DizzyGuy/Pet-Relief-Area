/* =====================================================================
   rank.js - puts the relief areas in order, best choice first
   ---------------------------------------------------------------------
   ★ Relief-area data lives in  data/relief-areas.json  (not here). ★
   You don't need to edit this file to add airports or relief areas.

   HOW THE ORDER IS DECIDED
   GPS doesn't work well inside airports, so we don't use it here.
   Instead the traveler tells us where they are ("past security in
   Concourse B, near gate B12" or "not through security yet"), and we
   sort the relief areas into groups, best group first:

   If you are PAST security:
     1. after-security areas in your own terminal (closest gate number first)
     2. after-security areas in terminals connected to yours behind
        security (same "secureAreaGroup" in the data file)
     3. areas where we don't know if they're before or after security
     4. before-security areas (you'd have to leave and be screened again)
     5. after-security areas behind a different checkpoint
        (also means going through security again)

   If you are NOT through security yet:
     1. before-security areas in your part of the airport
     2. before-security areas elsewhere in the airport
     3. areas where we don't know if they're before or after security
     4. after-security areas (need a boarding pass and screening first)

   "Closest gate" is a simple guess from gate numbers (C12 is nearer to
   C14 than to C40). It isn't a walking-distance calculation.
   ===================================================================== */

// Turns a gate label like "C12", "B5A" or "12" into its parts.
export function parseGate(label) {
  const match = /^\s*([A-Za-z]*)\s*-?\s*(\d+)\s*([A-Za-z]?)\s*$/.exec(String(label || ''));
  if (!match) return null;
  return { prefix: match[1].toUpperCase(), num: parseInt(match[2], 10), suffix: match[3].toUpperCase() };
}

// Sort helper: A2 before A10, and D9 before D9A.
export function compareGates(a, b) {
  const pa = parseGate(a);
  const pb = parseGate(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  return pa.prefix.localeCompare(pb.prefix) || pa.num - pb.num || pa.suffix.localeCompare(pb.suffix);
}

// Rough "how far apart" for two gates. Same letter: difference of the
// numbers. Different letters: a big number, so they sort later.
// Unknown: null.
export function gateDistance(a, b) {
  const pa = parseGate(a);
  const pb = parseGate(b);
  if (!pa || !pb) return null;
  const diff = Math.abs(pa.num - pb.num);
  return pa.prefix === pb.prefix ? diff : 1000 + diff;
}

const UNKNOWN_DISTANCE = 5000;

// Are two terminals connected after security?
export function connectedAfterSecurity(airport, terminalIdA, terminalIdB) {
  if (!terminalIdA || !terminalIdB) return false;
  if (terminalIdA === terminalIdB) return true;
  const a = airport.terminalById.get(terminalIdA);
  const b = airport.terminalById.get(terminalIdB);
  return Boolean(a && b && a.secureAreaGroup && a.secureAreaGroup === b.secureAreaGroup);
}

// How many places apart two terminals are in the data file's list.
// (Editors list terminals in the order you'd pass them on the train.)
function terminalSteps(airport, terminalIdA, terminalIdB) {
  const a = airport.terminalById.get(terminalIdA);
  const b = airport.terminalById.get(terminalIdB);
  if (!a || !b) return UNKNOWN_DISTANCE;
  return Math.abs(a.index - b.index);
}

// position = { side: 'before' | 'after' | null, terminalId, gate }
export function rankReliefAreas(airport, position) {
  const pos = position || {};
  const items = airport.reliefAreas.map(area => Object.assign({ area }, assess(airport, area, pos)));
  items.sort((x, y) => x.tier - y.tier || x.distance - y.distance || x.area.index - y.area.index);
  return items;
}

function assess(airport, area, pos) {
  // Nothing chosen: list by terminal (in data-file order), before-security first.
  if (pos.side !== 'before' && pos.side !== 'after') {
    const terminalIndex = area.terminal ? area.terminal.index : UNKNOWN_DISTANCE;
    return { tier: 0, distance: terminalIndex * 2 + (area.security === 'before' ? 0 : 1), reach: null };
  }

  if (pos.side === 'after') {
    const mine = pos.terminalId;
    if (area.security === 'before') {
      return { tier: 3, distance: terminalSteps(airport, mine, area.terminalId), reach: 'exit' };
    }
    if (area.terminalId === mine) {
      if (area.security === 'unknown') return { tier: 2, distance: gateRank(pos.gate, area.nearestGate), reach: 'unknown' };
      return { tier: 0, distance: gateRank(pos.gate, area.nearestGate), reach: 'same' };
    }
    if (connectedAfterSecurity(airport, mine, area.terminalId)) {
      if (area.security === 'unknown') return { tier: 2, distance: terminalSteps(airport, mine, area.terminalId), reach: 'unknown' };
      return { tier: 1, distance: terminalSteps(airport, mine, area.terminalId), reach: 'connected' };
    }
    return { tier: 4, distance: terminalSteps(airport, mine, area.terminalId), reach: 'otherCheckpoint' };
  }

  // Not through security yet.
  const mine = pos.terminalId;
  if (area.security === 'before') {
    const here = !mine || area.terminalId === mine;
    return { tier: here ? 0 : 1, distance: mine ? terminalSteps(airport, mine, area.terminalId) : 0, reach: here ? 'landside' : 'landsideElsewhere' };
  }
  if (area.security === 'unknown') return { tier: 2, distance: 0, reach: 'unknown' };
  return { tier: 3, distance: mine ? terminalSteps(airport, mine, area.terminalId) : 0, reach: 'needsSecurity' };
}

function gateRank(userGate, areaGate) {
  const d = gateDistance(userGate, areaGate);
  return d === null ? UNKNOWN_DISTANCE : d;
}

// The one-line explanation shown on each card ("In your concourse ...").
// tone: 'good' (green tick) or 'caution' (amber warning).
export function describeReach(reach, area, airport, position) {
  const where = area.terminal ? area.terminal.name : 'another part of the airport';
  const mine = position && position.terminalId ? airport.terminalById.get(position.terminalId) : null;
  switch (reach) {
    case 'same':
      return { tone: 'good', text: `In ${mine ? mine.name : 'your area'}, where you are. No need to go through security again.` };
    case 'connected':
      return { tone: 'good', text: `In ${where}. You can get there without going through security again.` };
    case 'unknown':
      return { tone: 'caution', text: 'Not confirmed whether this is before or after security. Ask staff before you leave the secure area.' };
    case 'exit':
      return { tone: 'caution', text: 'Before security. You would have to leave the secure area and go through security again.' };
    case 'otherCheckpoint':
      return { tone: 'caution', text: `In ${where}, behind a different security checkpoint. You would have to go through security again.` };
    case 'landside':
      return { tone: 'good', text: 'Before security. You don\'t need to go through security to use it.' };
    case 'landsideElsewhere':
      return { tone: 'good', text: `Before security, in ${where}.` };
    case 'needsSecurity':
      return { tone: 'caution', text: 'After security. You\'ll need your boarding pass and to go through security first.' };
    default:
      return null;
  }
}
