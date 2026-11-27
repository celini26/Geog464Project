// =====================================================================
// New: walking routes, season filter, age groups, schools without matches
// disappear, search with accents / typos / suggestions, colour coded schools, and pupup fixes to avoid crossing into green dotted paths.

// ---------- Reading in the data ----------
const SCHOOLS_FILE = '../data/schools_json_final.geojson';
const RECREATION_FILE = '../data/recreation_filtered.geojson';
const ROUTES_FILE = '../data/walking_routes.geojson';
const HOW_MANY = 3;                                  // sites listed per school
const SEASONS = ['winter', 'spring', 'summer', 'fall'];

// ---------- 1. Map and background ----------
const map = L.map('map', { preferCanvas: true }).setView([45.51, -73.58], 12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const schoolLayer = L.layerGroup().addTo(map);   // school circles
const lineLayer = L.layerGroup().addTo(map);     // walking routes of the clicked school
const searchLayer = L.layerGroup().addTo(map);   // the place found with the search

// ---------- 2. Helper functions ----------
function loadJson(path) {
  return fetch(path).then(function (response) {
    if (!response.ok) { throw new Error('HTTP ' + response.status + ' loading ' + path); }
    return response.json();
  });
}
const unique = list => Array.from(new Set(list)).sort();

// Lowercase and remove accents, so "Francois" finds "François"
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Number of single-letter changes needed to turn a into b (typo distance)
function lev(a, b) {
  const d = [];
  for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
  for (let j = 1; j <= b.length; j++) { d[0][j] = j; }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

// How well a name matches the typed text: 0 = contains it, 1-2 = small typo
function matchScore(q, name) {
  const n = norm(name);
  if (n.includes(q)) { return 0; }
  let best = lev(q, n.slice(0, q.length));
  n.split(/[\s\-\/,()']+/).forEach(w => { best = Math.min(best, lev(q, w.slice(0, q.length))); });
  return best;
}

// ---------- 3. Load the three files ----------
Promise.all([loadJson(SCHOOLS_FILE), loadJson(RECREATION_FILE), loadJson(ROUTES_FILE)]).then(function (res) {
  const schools = res[0];

  // Recreation sites: { props, latlng }, also looked up by rec_id
  const recById = {};
  const recs = res[1].features.map(function (f) {
    const r = { props: f.properties, latlng: L.GeoJSON.coordsToLatLng(f.geometry.coordinates) };
    recById[f.properties.rec_id] = r;
    return r;
  });

  // Walking routes grouped by school: routesBySchool[school_id] = [{rec_id, walk_m, latlngs}]
  const routesBySchool = {};
  res[2].features.forEach(function (f) {
    const p = f.properties;
    if (!routesBySchool[p.school_id]) { routesBySchool[p.school_id] = []; }
    routesBySchool[p.school_id].push({
      rec_id: p.rec_id, walk_m: p.walk_m,
      latlngs: L.GeoJSON.coordsToLatLngs(f.geometry.coordinates, 0)
    });
  });

  // --- 3a. What the reader has chosen ---
  const shownOrdre = new Set();     // ticked school types
  const shownTypes = new Set();     // ticked recreation types
  const shownSeasons = new Set();   // ticked seasons (none ticked = any season)
  const slider = document.getElementById('dist-range');
  let maxDist = Number(slider.value);   // starts at the slider's own value
  document.getElementById('dist-label').textContent = maxDist;

  // Age group: a site marked "Primaire" only fits schools that include Primaire, etc.
  function ageOk(school, rec) {
    const levels = rec.props.age_levels || 'all';
    if (levels === 'all') { return true; }
    return levels.split('|').some(l => (school.ORDRE_ENS || '').includes(l));
  }
  function seasonOk(rec) {
    if (shownSeasons.size === 0) { return true; }
    return (rec.props.seasons || '').split('|').some(s => shownSeasons.has(s));
  }

  // --- 3b. The closest matching sites by WALKING distance ---
  function findNearest(feature) {
    const school = feature.properties;
    return (routesBySchool[school.school_id] || [])
      .map(rt => ({ rec: recById[rt.rec_id], walk_m: rt.walk_m, latlngs: rt.latlngs }))
      .filter(r => r.rec && shownTypes.has(r.rec.props.TYPE) && ageOk(school, r.rec) &&
                   seasonOk(r.rec) && r.walk_m <= maxDist)
      .sort((a, b) => a.walk_m - b.walk_m)
      .slice(0, HOW_MANY);
  }

  // --- 3c. Popup text ---
  function schoolPopup(feature) {
    const s = feature.properties;
    let body;
    if (shownTypes.size === 0) {
      body = '<p class="err">Tick at least one recreation type in the filter.</p>';
    } else {
      const near = findNearest(feature);
      body = near.length
        ? '<ol>' + near.map(r => '<li>' + r.rec.props.NOM + ', ' + r.walk_m + ' m</li>').join('') + '</ol>'
        : '<p class="err">No matching site within ' + maxDist + ' m.</p>';
    }
    return '<strong>' + s.NOM_IMM + '</strong>' + body;
  }

  // --- 3d. Draw the walking routes (green dashed) ---
  function drawLines(feature) {
    lineLayer.clearLayers();
    findNearest(feature).forEach(function (r) {
      L.polyline(r.latlngs, { color: '#2a9d4b', weight: 3, dashArray: '4' }).addTo(lineLayer);
      L.circleMarker(r.rec.latlng, { radius: 5, color: '#2a9d4b', fillOpacity: 1 }).addTo(lineLayer);
    });
  }

  // --- 3e. One school circle ---
  function schoolMarker(feature) {
    const latlng = L.GeoJSON.coordsToLatLng(feature.geometry.coordinates);
    const m = L.circleMarker(latlng, { radius: 6, color: '#1d4e89', fillOpacity: 0.8 });
    m.feature = feature;   // lets remember.js read the school's properties
    m.bindPopup(() => schoolPopup(feature));
    m.on('click', () => drawLines(feature));
    return m;
  }

    // NEW: one marker per school, made once and reused. allSchools is never drawn;
  // it only lets remember.js find every school and add its Save button.
  const allSchools = L.featureGroup();
  const markerOf = {};
  schools.features.forEach(function (f) {
    const m = schoolMarker(f);
    markerOf[f.properties.school_id] = m;
    allSchools.addLayer(m);
  });
  rememberMarks(map, allSchools, { idField: "school_id", nameField: "NOM_IMM", title: "My schools" });

  // --- 3f. Redraw: a school stays only if its type is ticked AND it has a match ---
  function redraw() {
    schoolLayer.clearLayers(); lineLayer.clearLayers(); searchLayer.clearLayers(); map.closePopup();
    let n = 0;
    schools.features.forEach(function (f) {
      if (!shownOrdre.has(f.properties.ORDRE_ENS)) { return; }
      // Once recreation types are ticked, schools without any match disappear
      if (shownTypes.size > 0 && findNearest(f).length === 0) { return; }
      schoolLayer.addLayer(markerOf[f.properties.school_id]);   // was schoolMarker(f)
      n++;
    });
    document.getElementById('status').textContent = (n === 0)
      ? 'No schools shown: use the filter (☰) to choose school and recreation types, or widen the distance.'
      : n + ' of ' + schools.features.length + ' schools shown. Click a school to see its closest recreation.';
  }
   let searchedMarker = null;
  map.on('popupclose', function (e) {
    lineLayer.clearLayers();
    if (searchedMarker && e.popup === searchedMarker.getPopup()) {
      searchLayer.removeLayer(searchedMarker);
      searchedMarker = null;
    }
  });

  // --- 3g. Filter checkboxes ---
  function buildChecks(boxId, values, set) {
    const box = document.getElementById(boxId);
    values.forEach(function (v) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.addEventListener('change', function () {
        if (cb.checked) { set.add(v); } else { set.delete(v); }
        redraw();
      });
      label.append(cb, ' ' + v);
      box.appendChild(label);
    });
  }
  buildChecks('ordre-checks', unique(schools.features.map(f => f.properties.ORDRE_ENS)), shownOrdre);
  buildChecks('type-checks', unique(recs.map(r => r.props.TYPE)), shownTypes);
  buildChecks('season-checks', SEASONS, shownSeasons);

  // --- 3h. Distance slider (walking distance) ---
  slider.addEventListener('input', function (e) {
    maxDist = Number(e.target.value);
    document.getElementById('dist-label').textContent = maxDist;
    redraw();   // schools can appear or disappear
  });

  // --- 3i. Search: ignores accents, tolerates typos, suggests while typing ---
  const input = document.getElementById('search-input');
  const msg = document.getElementById('search-msg');
  const list = document.getElementById('search-results');

  function showSchool(f) {
  searchLayer.clearLayers();
  const m = markerOf[f.properties.school_id];
  if (!map.hasLayer(m)) { m.addTo(searchLayer); }
  map.setView(m.getLatLng(), 16);
  m.openPopup();
  drawLines(f);
}
   function showRec(r) {
    searchLayer.clearLayers();
    const m = L.circleMarker(r.latlng, { radius: 7, color: '#2a9d4b', fillOpacity: 1 })
      .bindPopup('<strong>' + r.props.NOM + '</strong><br>' + r.props.TYPE + '<br>' + r.props.ARROND +
                 (r.props.season_note ? '<br><em>' + r.props.season_note + '</em>' : ''))
      .addTo(searchLayer);
    m.on('popupclose', () => searchLayer.removeLayer(m));   // disappears when its popup is closed
    map.setView(r.latlng, 16);
    m.openPopup();
  }

  // All places matching the typed text, best matches first.
  // exactOnly = true is used for the suggestions while typing.
  function findHits(q, exactOnly) {
    const maxErr = (q.length < 3 || exactOnly) ? 0 : Math.max(1, Math.floor(q.length / 4));
    const all = [];
    schools.features.forEach(f => all.push({ name: f.properties.NOM_IMM, label: f.properties.NOM_IMM + ' (school)', go: () => showSchool(f) }));
    recs.forEach(r => all.push({ name: r.props.NOM, label: r.props.NOM + ' (' + r.props.ARROND + ')', go: () => showRec(r) }));
    return all
      .map(h => ({ h: h, score: matchScore(q, h.name) }))
      .filter(x => x.score <= maxErr)
      .sort((a, b) => a.score - b.score)
      .map(x => x.h);
  }

  function showList(hits) {
    list.innerHTML = '';
    hits.slice(0, 8).forEach(function (h) {
      const b = document.createElement('button');
      b.textContent = h.label;
      b.addEventListener('click', function () { list.innerHTML = ''; h.go(); });
      list.appendChild(b);
    });
  }

  function doSearch() {
    const text = input.value.trim();
    const q = norm(text);
    list.innerHTML = ''; msg.textContent = '';
    if (!q) { msg.textContent = 'Type a school or recreation site name first.'; return; }

    const hits = findHits(q, false);
    if (hits.length === 0) { msg.textContent = 'No match for "' + text + '". Check the spelling.'; return; }
    if (hits.length === 1) { hits[0].go(); return; }
    if (hits.length > 8) { msg.textContent = hits.length + ' matches, showing 8. Type more of the name.'; }
    else { msg.textContent = 'Did you mean one of these?'; }
    showList(hits);
  }

  document.getElementById('search-go').addEventListener('click', doSearch);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { doSearch(); } });
  // Suggestions while typing (from 2 letters on)
  input.addEventListener('input', function () {
    const q = norm(input.value.trim());
    msg.textContent = '';
    if (q.length < 2) { list.innerHTML = ''; return; }
    showList(findHits(q, true));
  });

  redraw();

}).catch(function (err) {
  document.getElementById('status').textContent =
    'No data was able to be depicted, please refresh the website and check your internet connection.';
  console.error(err);
});

// ---------- 4. The three round buttons ----------
const PAIRS = [['btn-info', 'panel-info'], ['btn-search', 'panel-search'], ['btn-filter', 'panel-filter']];
PAIRS.forEach(function (pair) {
  document.getElementById(pair[0]).addEventListener('click', function () {
    PAIRS.forEach(function (p) {
      const panel = document.getElementById(p[1]);
      panel.hidden = (p[1] !== pair[1]) ? true : !panel.hidden;
    });
  });
});

// ---------- 5. Welcome message ----------
// The info panel is open when the page loads and the dark backdrop blocks the map,
// so the reader has to click "Start exploring" first. The (i) button reopens the
// info later as a normal small panel.
document.getElementById('info-start').addEventListener('click', function () {
  const panel = document.getElementById('panel-info');
  panel.classList.remove('welcome');   // back to a normal small panel
  panel.hidden = true;                 // closed until the reader clicks (i)
  document.getElementById('backdrop').hidden = true;
});
