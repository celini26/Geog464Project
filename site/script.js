// =====================================================================
// script.js (version 3)
// New: walking routes, season filter, age groups, schools without matches
// disappear, search with accents / typos / suggestions.
// Needs: schools_json_final.geojson (with school_id), recreation_filtered.geojson
// (with rec_id, seasons, season_note, age_levels) and walking_routes.geojson.
// =====================================================================

// ---------- 0. Settings ----------
console.log('script.js version 20');   // check in the console (F12) that the new file is loaded
const SCHOOLS_FILE = '../data/schools_json_final.geojson';
const RECREATION_FILE = '../data/recreation_filtered.geojson';
const ROUTES_FILE = '../data/walking_routes.geojson';
const HOW_MANY = 3;                                  // sites listed per school
const SEASONS = ['winter', 'spring', 'summer', 'fall'];

// Plain-English wording for the recreation popup. The French values stay in the data;
// anything not listed here is shown as it is in the data.
const TYPE_LABELS = {
  'Sportif': 'Sports',
  'Récréatif': 'Recreational',
  'Aire de jeu - enfant': "Children's playground"
};
const AGE_LABELS = {
  'Préscolaire': 'Preschool (18 months to 5 years)',
  'Primaire': 'Primary school (5 to 12 years)'
};
// Name of the address column in recreation_filtered.geojson. The address line only
// appears if the data has this column: open the file and check, then change the name.
const ADDRESS_FIELD = 'ADRESSE';
// One colour per school type (ORDRE_ENS). Change a colour code here to change it on the map.
const SCHOOL_COLORS = {
  'Préscolaire': '#f4a300',
  'Primaire': '#1d4e89',
  'Préscolaire - Primaire': '#7b2d8e',
  'Primaire - Secondaire': '#c2185b',
  'Préscolaire - Primaire - Secondaire': '#6d4c41'
};
const schoolColor = type => SCHOOL_COLORS[type] || '#555555';   // grey if a type is not listed

// Walking routes and recreation sites: deep green line (readable on the grey map), mint dot
const ROUTE_COLOR = '#0F4C3A';
const SITE_FILL = '#2FAE7B';
const SELECT_COLOR = '#4B1D5A';   // outline of the school that is open (also highlighted in the list)

// ---------- 1. Map and background ----------
const map = L.map('map', { preferCanvas: true, zoomControl: false }).setView([45.51, -73.58], 12);
L.control.zoom({ position: 'bottomleft' }).addTo(map);   // top left is taken by the Map | Satellite switch

// Standard OpenStreetMap tiles (free, no key needed). style.css makes them pale and grey so your dots
// and routes stand out; only this layer is changed, not the satellite view.
const streetTiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  className: 'tiles-street',
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);
const satelliteTiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19,
  maxNativeZoom: 18,
  attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
});

// Map | Satellite switch (top left of the map)
const BaseSwitch = L.Control.extend({
  onAdd: function () {
    const box = L.DomUtil.create('div', 'base-switch');
    const bMap = L.DomUtil.create('button', 'on', box);
    const bSat = L.DomUtil.create('button', '', box);
    bMap.type = 'button'; bSat.type = 'button';
    bMap.textContent = 'Map'; bSat.textContent = 'Satellite';
    function show(satellite) {
      if (satellite) { map.removeLayer(streetTiles); map.addLayer(satelliteTiles); }
      else { map.removeLayer(satelliteTiles); map.addLayer(streetTiles); }
      bMap.classList.toggle('on', !satellite);
      bSat.classList.toggle('on', satellite);
      bMap.setAttribute('aria-pressed', satellite ? 'false' : 'true');
      bSat.setAttribute('aria-pressed', satellite ? 'true' : 'false');
    }
    bMap.setAttribute('aria-pressed', 'true'); bSat.setAttribute('aria-pressed', 'false');
    bMap.addEventListener('click', function () { show(false); });
    bSat.addEventListener('click', function () { show(true); });
    L.DomEvent.disableClickPropagation(box);
    return box;
  }
});
new BaseSwitch({ position: 'topleft' }).addTo(map);

// School dots: small on the island view (no blue blob), larger as the reader zooms in
function dotRadius() {
  const z = map.getZoom();
  return z <= 11 ? 3 : z === 12 ? 4 : z === 13 ? 5 : z === 14 ? 6 : 7;
}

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

// ---------- 3. Load the three files, then build everything ----------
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
    return '<div class="card"><div class="card-body"><div class="card-kicker">' + (s.ORDRE_ENS || '') + '</div>' +
           '<strong class="card-title">' + s.NOM_IMM + '</strong>' + body + '</div></div>';
  }

  // --- 3c-2. Recreation site popup (used on the route dots and in the search) ---
  function ageText(levels) {
    if (!levels || levels === 'all') { return 'All ages'; }
    return levels.split('|').map(l => AGE_LABELS[l] || l).join(' and ');
  }
  function recPopup(rec, schoolName, walkM) {
    const p = rec.props;
    let html = '<strong class="card-title">' + p.NOM + '</strong>';
    html += '<br>Type: ' + (TYPE_LABELS[p.TYPE] || p.TYPE);
    html += '<br>Age: ' + ageText(p.age_levels);
    if (p[ADDRESS_FIELD]) { html += '<br>Address: ' + p[ADDRESS_FIELD]; }
    if (p.ARROND) { html += '<br>Borough: ' + p.ARROND; }
    if (p.season_note) { html += '<br><em>' + p.season_note + '</em>'; }
    if (schoolName) { html += '<br>' + walkM + ' m walk from ' + schoolName; }
    return '<div class="card"><div class="card-body">' + html + '</div></div>';
  }

  // --- 3d. Draw the green dashed walking routes of a school; returns the sites found ---
  function drawLines(feature) {
    lineLayer.clearLayers();
    const near = findNearest(feature);
    near.forEach(function (r) {
      L.polyline(r.latlngs, { color: '#fff', weight: 6, opacity: 0.85, interactive: false }).addTo(lineLayer);   // white casing
      L.polyline(r.latlngs, { color: ROUTE_COLOR, weight: 3, dashArray: '4', interactive: false }).addTo(lineLayer);
      L.circleMarker(r.rec.latlng, { radius: 6, color: ROUTE_COLOR, weight: 2, fillColor: SITE_FILL, fillOpacity: 1 })
        .bindPopup(recPopup(r.rec, feature.properties.NOM_IMM, r.walk_m))
        .addTo(lineLayer);
    });
    return near;
  }

  // --- Popup placement ---
  // Tries 8 spots around the school (above, below, left, right and the 4 corners) and
  // takes the one that covers the fewest route points and stays on the screen.
  //   pts  = points along the routes, in pixels, relative to the school
  //   W, H = size of the popup in pixels
  //   view = where the school is on the screen and how big the map is: {x, y, w, h}
  // The popup then covers x from o[0] - W/2 to o[0] + W/2 and y from o[1] - H to o[1].
  function choosePlacement(pts, W, H, view) {
    const base = 7, gap = 14, margin = 6;            // 7 = Leaflet's normal popup offset
    const options = [
      { name: 'above',       o: [0, base] },                      // the normal spot
      { name: 'below',       o: [0, base + H + gap] },
      { name: 'right',       o: [W / 2 + gap, base + H / 2] },
      { name: 'left',        o: [-(W / 2 + gap), base + H / 2] },
      { name: 'above-right', o: [W / 2 + gap, -gap] },
      { name: 'above-left',  o: [-(W / 2 + gap), -gap] },
      { name: 'below-right', o: [W / 2 + gap, gap + H] },
      { name: 'below-left',  o: [-(W / 2 + gap), gap + H] }
    ];
    let best = 0, bestScore = Infinity, bestCount = 0;
    options.forEach(function (opt, i) {
      const o = opt.o;
      const count = pts.filter(p => Math.hypot(p.x, p.y) > 15 &&   // ignore the start of a route, right at the school
                                    p.x > o[0] - W / 2 - margin && p.x < o[0] + W / 2 + margin &&
                                    p.y > o[1] - H - margin && p.y < o[1] + margin).length;
      const left = view.x + o[0] - W / 2, top = view.y + o[1] - H;
      const outside = left < 5 || left + W > view.w - 5 || top < 5 || top + H > view.h - 5;
      const score = count + (outside ? 1000 : 0);                // a spot off the screen is a last resort
      if (score < bestScore) { best = i; bestScore = score; bestCount = count; }
    });
    return { offset: options[best].o, moved: best !== 0, name: options[best].name, covered: bestCount };
  }

  // Measure the open popup, choose its spot and move it there
  function placePopup(popup, routes) {
    try {
      const el = popup.getElement();
      const anchor = map.latLngToLayerPoint(popup.getLatLng());
      const pts = [];
      routes.forEach(function (r) {               // a point every ~8 pixels along each route
        for (let i = 1; i < r.latlngs.length; i++) {
          const a = map.latLngToLayerPoint(r.latlngs[i - 1]).subtract(anchor);
          const b = map.latLngToLayerPoint(r.latlngs[i]).subtract(anchor);
          const n = Math.max(1, Math.ceil(a.distanceTo(b) / 8));
          for (let k = 0; k <= n; k++) { pts.push(a.add(b.subtract(a).multiplyBy(k / n))); }
        }
      });
      const c = map.latLngToContainerPoint(popup.getLatLng()), size = map.getSize();
      const choice = choosePlacement(pts, el.offsetWidth, el.offsetHeight, { x: c.x, y: c.y, w: size.x, h: size.y });
      console.log('popup placed', choice.name, '- route points covered:', choice.covered, 'of', pts.length);
      popup.options.offset = L.point(choice.offset[0], choice.offset[1]);
      popup.options.autoPan = true;               // now keep it fully on the screen
      popup.update();
      const tip = el.querySelector('.leaflet-popup-tip-container');
      if (tip) { tip.style.display = choice.moved ? 'none' : ''; }   // the little arrow would point the wrong way
    } catch (err) {
      console.error('Could not place the popup', err);
    }
  }

  // Open a school's popup: draw its routes first, then place the popup away from them
  function openSchoolPopup(feature, latlng) {
    map.closePopup();                              // closes the old popup (and its routes)
    const near = drawLines(feature);
    const source = markerOf[feature.properties.school_id];   // lets remember.js add its Save button
    const popup = L.popup({ autoPan: false, offset: [0, 7] }, source)
      .setLatLng(latlng)
      .setContent(schoolPopup(feature));
    popup.openOn(map);
    placePopup(popup, near);
    selectSchool(feature.properties.school_id);   // highlight it in the list and on the map
    // placePopup refreshes the popup, which removes the Save button, so ask for it once more
    if (source) { source.fire('popupopen', { popup: popup }, true); }
  }

  // --- 3e. One school circle ---
  function schoolMarker(feature) {
    const latlng = L.GeoJSON.coordsToLatLng(feature.geometry.coordinates);
    const col = schoolColor(feature.properties.ORDRE_ENS);
    const m = L.circleMarker(latlng, { radius: dotRadius(), color: '#fff', weight: 1.5, fillColor: col, fillOpacity: 0.9 });
    m.feature = feature;   // remember.js reads the school's properties from here
    m.on('click', () => openSchoolPopup(feature, latlng));
    m.openPopup = function () { openSchoolPopup(feature, latlng); return m; };   // used by the "My schools" list
    return m;
  }

  // One marker per school, made once and reused. allSchools is never drawn: it only lets
  // remember.js find every school. redraw() puts the markers that pass the filters on the map.
  const allSchools = L.featureGroup();
  const markerOf = {};
  schools.features.forEach(function (f) {
    const m = schoolMarker(f);
    markerOf[f.properties.school_id] = m;
    allSchools.addLayer(m);
  });
  rememberMarks(map, allSchools, { idField: 'school_id', nameField: 'NOM_IMM', title: 'My schools' });

  // --- Legend (bottom right of the map): only the ticked school types ---
  const legend = document.createElement('div');
  legend.className = 'legend';   // looks are in style.css
  document.getElementById('layout').appendChild(legend);

  const dot = c => '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:' + c + '"></span>';
  function updateLegend() {
    const types = Array.from(shownOrdre).sort();
    legend.innerHTML = types.map(t => '<div>' + dot(schoolColor(t)) + t + '</div>').join('');
    legend.style.display = types.length ? 'block' : 'none';
  }

  // Filter bar: show how many options are ticked, e.g. "School type (2)"
  function updateChips() {
    [['ordre', shownOrdre], ['types', shownTypes], ['seasons', shownSeasons]].forEach(function (c) {
      document.getElementById('n-' + c[0]).textContent = c[1].size ? ' (' + c[1].size + ')' : '';
      document.getElementById('dd-' + c[0]).classList.toggle('has-filter', c[1].size > 0);
    });
  }

  // --- Selected school: highlighted on the map and in the list on the left ---
  let selectedId = null;
  const itemOf = {};          // school_id -> its button in the list (rebuilt by renderList)
  const featureById = {};     // school_id -> school feature
  schools.features.forEach(function (f) { featureById[f.properties.school_id] = f; });

  function styleMarker(m, selected) {
    m.setStyle(selected ? { color: SELECT_COLOR, weight: 3, radius: dotRadius() + 3 }
                        : { color: '#fff', weight: 1.5, radius: dotRadius() });
    if (selected) { m.bringToFront(); }
  }
  function clearSelection() {
    if (selectedId === null) { return; }
    if (markerOf[selectedId]) { styleMarker(markerOf[selectedId], false); }
    if (itemOf[selectedId]) {
      itemOf[selectedId].classList.remove('selected');
      itemOf[selectedId].removeAttribute('aria-current');
    }
    selectedId = null;
  }
  function selectSchool(id) {
    clearSelection();
    selectedId = id;
    if (markerOf[id]) { styleMarker(markerOf[id], true); }
    const item = itemOf[id];
    if (item) {
      item.classList.add('selected');
      item.setAttribute('aria-current', 'true');
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  // Resize every school dot when the zoom changes (the selected one stays highlighted)
  map.on('zoomend', function () {
    Object.keys(markerOf).forEach(function (id) { styleMarker(markerOf[id], String(id) === String(selectedId)); });
  });

  // --- Results list on the left: the schools that are on the map right now ---
  const schoolList = document.getElementById('school-list');

  function renderList(items) {
    schoolList.textContent = '';
    Object.keys(itemOf).forEach(function (k) { delete itemOf[k]; });
    if (items.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'side-empty';
      empty.textContent = 'No schools to show yet. Pick a school type in the filters above the map.';
      schoolList.appendChild(empty);
      return;
    }
    // Nearest recreation site first once recreation types are ticked, otherwise A to Z
    items.sort(shownTypes.size > 0
      ? (a, b) => a.near[0].walk_m - b.near[0].walk_m
      : (a, b) => a.f.properties.NOM_IMM.localeCompare(b.f.properties.NOM_IMM, 'fr'));

    const frag = document.createDocumentFragment();
    items.forEach(function (it) {
      const p = it.f.properties, col = schoolColor(p.ORDRE_ENS);
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'school-item';
      btn.dataset.id = p.school_id;

      const kicker = document.createElement('span');
      kicker.className = 'si-kicker';
      const dotEl = document.createElement('span');
      dotEl.className = 'si-dot';
      dotEl.style.background = col;
      kicker.append(dotEl, p.ORDRE_ENS || '');

      const name = document.createElement('span');
      name.className = 'si-name';
      name.textContent = p.NOM_IMM;

      const meta = document.createElement('span');
      meta.className = 'si-meta';
      meta.textContent = it.near.length
        ? 'Closest site: ' + it.near[0].walk_m + ' m walk'
        : 'Tick a recreation type to see nearby sites';

      const text = document.createElement('span');
      text.className = 'si-text';
      text.append(kicker, name, meta);

      btn.append(text);
      li.appendChild(btn);
      frag.appendChild(li);
      itemOf[p.school_id] = btn;
    });
    schoolList.appendChild(frag);
  }

  // One listener for the whole list: clicking a school zooms to it and opens its popup
  schoolList.addEventListener('click', function (e) {
    const btn = e.target.closest('.school-item');
    if (!btn) { return; }
    const f = featureById[btn.dataset.id];
    if (f) { showSchool(f); }
  });

  // --- 3f. Redraw: a school stays only if its type is ticked AND it has a match ---
  function redraw() {
    clearSelection();
    schoolLayer.clearLayers(); lineLayer.clearLayers(); map.closePopup();
    const items = [];
    schools.features.forEach(function (f) {
      if (!shownOrdre.has(f.properties.ORDRE_ENS)) { return; }
      // Once recreation types are ticked, schools without any match disappear
      const near = shownTypes.size > 0 ? findNearest(f) : [];
      if (shownTypes.size > 0 && near.length === 0) { return; }
      schoolLayer.addLayer(markerOf[f.properties.school_id]);
      items.push({ f: f, near: near });
    });
    const n = items.length;
    renderList(items);
    updateLegend();
    updateChips();
    document.getElementById('status').textContent = (n === 0)
      ? 'No schools shown: use the filters above the map to choose school and recreation types, or widen the distance.'
      : n + ' of ' + schools.features.length + ' schools shown. Click a school to see its closest recreation.';
  }
  // Remove the green lines once no popup is open. Opening a recreation site's popup closes the
  // school's popup first (Leaflet shows one popup at a time), so the lines must survive that swap:
  // the short delay lets the new popup open before we decide.
  let popupIsOpen = false;
  map.on('popupopen', function () { popupIsOpen = true; });
  map.on('popupclose', function () {
    popupIsOpen = false;
    setTimeout(function () { if (!popupIsOpen) { lineLayer.clearLayers(); clearSelection(); } }, 0);
  });

  // --- 3g. Filter checkboxes ---
  function buildChecks(boxId, values, set, colorOf) {
    const box = document.getElementById(boxId);
    values.forEach(function (v) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.addEventListener('change', function () {
        if (cb.checked) { set.add(v); } else { set.delete(v); }
        redraw();
      });
      label.append(cb, ' ');
      if (colorOf) {
        const sw = document.createElement('span');
        sw.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;background:' + colorOf(v);
        label.append(sw);
      }
      label.append(v);
      box.appendChild(label);
    });
  }
  buildChecks('ordre-checks', unique(schools.features.map(f => f.properties.ORDRE_ENS)), shownOrdre, schoolColor);
  buildChecks('type-checks', unique(recs.map(r => r.props.TYPE)), shownTypes);
  buildChecks('season-checks', SEASONS, shownSeasons);

  // --- 3h. Distance slider (now walking distance) ---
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
    const latlng = L.GeoJSON.coordsToLatLng(f.geometry.coordinates);
    map.setView(latlng, 16, { animate: false });   // no animation, so the popup is placed on the final view
    openSchoolPopup(f, latlng);
  }

  function showRec(r) {
    searchLayer.clearLayers();
    lineLayer.clearLayers();   // routes of another school would only confuse here
    map.closePopup();
    map.setView(r.latlng, 16);
    // Only a popup, no marker: when the X is pressed, nothing is left on the map.
    L.popup({ offset: [0, -2] })
      .setLatLng(r.latlng)
      .setContent(recPopup(r))
      .openOn(map);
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

// ---------- 4. Top-bar buttons that open a panel (About, Search) ----------
const PAIRS = [['btn-info', 'panel-info'], ['btn-search', 'panel-search']];
PAIRS.forEach(function (pair) {
  document.getElementById(pair[0]).addEventListener('click', function () {
    PAIRS.forEach(function (p) {
      const panel = document.getElementById(p[1]);
      panel.hidden = (p[1] !== pair[1]) ? true : !panel.hidden;
      document.getElementById(p[0]).classList.toggle('active', !panel.hidden);   // pressed look while open
    });
  });
});

// "More about this map" in the list header opens the About panel, like the About button
document.getElementById('explain-more').addEventListener('click', function () {
  document.getElementById('btn-info').click();
});

// ---------- 5. Welcome message ----------
// The page opens with a question. "Yes" shows the instructions and data sources, "No" goes
// straight to the map. Afterwards the (i) button always shows the full information.
const infoPanel = document.getElementById('panel-info');
const askBox = document.getElementById('welcome-ask');
const infoBody = document.getElementById('info-body');

function closeWelcome() {
  infoPanel.classList.remove('welcome');   // back to a normal small panel
  infoPanel.hidden = true;                 // closed until the reader clicks (i)
  askBox.hidden = true;                    // the question is only asked when the page opens
  infoBody.hidden = false;                 // (i) shows the full information from now on
  document.getElementById('backdrop').hidden = true;
  document.getElementById('dd-ordre').open = true;   // point the reader to the filters
}
document.getElementById('ask-yes').addEventListener('click', function () {
  askBox.hidden = true;                    // show the instructions, still centred on the page
  infoBody.hidden = false;
});
document.getElementById('ask-no').addEventListener('click', closeWelcome);
document.getElementById('info-start').addEventListener('click', closeWelcome);
document.getElementById('ask-yes').focus();   // keyboard users can answer straight away

// ---------- 6. Filter bar: one dropdown open at a time ----------
const dropdowns = Array.from(document.querySelectorAll('#filterbar details'));
dropdowns.forEach(function (d) {
  d.addEventListener('toggle', function () {
    if (d.open) { dropdowns.forEach(function (o) { if (o !== d) { o.open = false; } }); }
  });
});
// A click anywhere else (or Escape) closes the open dropdown
document.addEventListener('click', function (e) {
  if (!e.target.closest('#filterbar, #info-start, #ask-no')) { dropdowns.forEach(function (d) { d.open = false; }); }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') { dropdowns.forEach(function (d) { d.open = false; }); }
});

// ---------- 7. Saved schools (remember.js) and add-a-point (memory.js) ----------
// Both kits draw their panel on the map. style.css hides them; these buttons show or hide them.
const mapBox = document.getElementById('map');
[['btn-saved', 'show-marks'], ['btn-addpoint', 'show-memory']].forEach(function (pair) {
  const btn = document.getElementById(pair[0]);
  btn.addEventListener('click', function () {
    const on = mapBox.classList.toggle(pair[1]);
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
});
