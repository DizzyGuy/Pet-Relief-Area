/* =====================================================================
   geo.js - distances, "which airport is nearest?" and airport search
   ---------------------------------------------------------------------
   ★ Relief-area data lives in  data/relief-areas.json  (not here). ★
   You don't need to edit this file.

   Everything here runs on the phone. The traveler's location is never
   sent anywhere.
   ===================================================================== */

const EARTH_RADIUS_KM = 6371.0088;

// Straight-line ("as the crow flies") distance between two points, in km.
export function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = deg => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// The `count` airports closest to a point, nearest first: [{ airport, km }].
export function nearestAirports(airports, lat, lng, count = 3) {
  const scored = [];
  for (const airport of airports) {
    if (typeof airport.lat !== 'number' || typeof airport.lng !== 'number') continue;
    scored.push({ airport, km: distanceKm(lat, lng, airport.lat, airport.lng) });
  }
  scored.sort((a, b) => a.km - b.km);
  return scored.slice(0, count);
}

// Lower-case, drop accents and punctuation: "Zürich-Kloten" -> "zurich kloten".
export function simplify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Find airports by code ("TPA"), city ("tampa") or name ("tampa intl").
// Airports that have relief areas listed get a small boost.
export function searchAirports(airports, query, hasReliefData, limit = 8) {
  const q = simplify(query);
  if (!q) return [];
  const words = q.split(' ');
  const results = [];
  for (const airport of airports) {
    const code = airport.code.toLowerCase();
    const name = simplify(airport.name);
    const city = simplify(airport.city);
    let score = 0;
    if (code === q) score = 100;
    else if (city === q) score = 70;
    else if (q.length >= 2 && words.length === 1 && code.startsWith(q)) score = 60;
    else if (city.startsWith(q)) score = 55;
    else if (name.startsWith(q)) score = 50;
    else {
      const haystack = (code + ' ' + name + ' ' + city).split(' ');
      if (words.every(w => haystack.some(h => h.startsWith(w)))) score = 35;
      else if (q.length >= 3 && (name.includes(q) || city.includes(q))) score = 20;
    }
    if (!score) continue;
    if (hasReliefData(airport.code)) score += 8;
    results.push({ airport, score });
  }
  results.sort((a, b) => b.score - a.score || a.airport.name.localeCompare(b.airport.name));
  return results.slice(0, limit).map(r => r.airport);
}
