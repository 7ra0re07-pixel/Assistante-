/*
 * Accueil TV, version pour le navigateur des TV Samsung (Tizen 2016-2018).
 * Écrit volontairement en JavaScript ancien (ES5 : var, function, XMLHttpRequest)
 * pour fonctionner sur les vieux navigateurs. Copie simplifiée de l'appli Android TV.
 * Réglages enregistrés dans ce navigateur (clés « tvs.* »), la clé Voice Monkey aussi : jamais dans le code.
 */
(function () {
  'use strict';

  var USER_NAME = 'Mambi';
  var DEFAULT_CITY = { name: 'Sedan', postcode: '08200', region: 'Ardennes', lat: 49.70, lon: 4.94 };
  var WALL_CATS = [
    { key: 'none', label: 'Aucun' }, { key: 'nature', label: 'Nature' }, { key: 'animaux', label: 'Animaux' },
    { key: 'ocean', label: 'Océan' }, { key: 'ciel', label: 'Ciel et espace' }, { key: 'ville', label: 'Villes la nuit' },
    { key: 'random', label: 'Aléatoire' }
  ];
  var WALL_COUNT = 8;
  var SLEEP_CHOICES = [0, 3, 5, 10, 20];
  var VM_API = 'https://api-v3.voicemonkey.io/';

  /* ---------- Outils ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué */ } }
  function each(list, fn) { for (var i = 0; i < list.length; i++) fn(list[i], i); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hasClass(el, c) { return (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function setClass(el, c, on) {
    var has = hasClass(el, c);
    if (on && !has) el.className = (el.className + ' ' + c).replace(/^\s+/, '');
    if (!on && has) el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
  }
  function get(url, done) { // done(statut, texte) ; statut 0 = pas de réponse lisible
    var x = new XMLHttpRequest(), finished = false;
    function end(s, t) { if (!finished) { finished = true; done(s, t); } }
    try {
      x.open('GET', url, true);
      x.timeout = 15000;
      x.onreadystatechange = function () { if (x.readyState === 4) end(x.status, x.responseText || ''); };
      x.ontimeout = function () { end(0, ''); };
      x.onerror = function () { end(0, ''); };
      x.send();
    } catch (e) { end(0, ''); }
  }

  /* ---------- Réglages ---------- */
  var prefs = load('tvs.prefs', {}) || {};
  if (!prefs.city || typeof prefs.city.lat !== 'number') prefs.city = DEFAULT_CITY;
  if (prefs.unit !== 'F') prefs.unit = 'C';
  if (typeof prefs.wall !== 'string') prefs.wall = 'nature';
  if (typeof prefs.sleep !== 'number') prefs.sleep = 5;
  function savePrefs() { save('tvs.prefs', prefs); }

  var home = load('tvs.home', {}) || {};
  if (typeof home.key !== 'string') home.key = '';
  if (!(home.devices instanceof Array)) home.devices = [];
  if (!home.state || typeof home.state !== 'object') home.state = {};
  function saveHome() { save('tvs.home', home); }

  /* ---------- Mise à l'échelle : scène 1920 × 1080 ---------- */
  function fit() {
    var W = window.innerWidth || document.documentElement.clientWidth, H = window.innerHeight || document.documentElement.clientHeight;
    var s = Math.min(W / 1920, H / 1080), tx = (W - 1920 * s) / 2, ty = (H - 1080 * s) / 2;
    var t = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
    each([$('stage'), $('panel')], function (el) { el.style.webkitTransform = t; el.style.transform = t; });
  }
  window.addEventListener('resize', fit);

  /* ---------- Heure ---------- */
  var DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function dateLabel(d) { var s = DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; return s.charAt(0).toUpperCase() + s.slice(1); }
  function tick() {
    var d = new Date(), t = pad(d.getHours()) + ':' + pad(d.getMinutes()), h = d.getHours();
    $('time').innerHTML = t; $('date').innerHTML = dateLabel(d);
    $('svTime').innerHTML = t; $('svDate').innerHTML = dateLabel(d);
    $('hello').innerHTML = (h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour') + ' ' + esc(USER_NAME);
  }

  /* ---------- Météo (Open-Meteo, sans clé) ---------- */
  var ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="#FFD166" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="#FFD166"/><path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="#C9D4F2"/></svg>',
    partly: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round"><circle cx="9" cy="9" r="3.6" fill="#FFD166"/><path d="M9 2.5v1.6M2.5 9h1.6M4.4 4.4l1.1 1.1M13.6 4.4l-1.1 1.1" stroke="#FFD166" stroke-width="1.6"/><path d="M8 19h9.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 19z" fill="#E6EAF2"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M7 19h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 19z" fill="#D5DBE6"/></svg>',
    fog: '<svg viewBox="0 0 24 24" stroke="#D5DBE6" stroke-width="2" stroke-linecap="round"><path d="M4 9h16M3 13h18M5 17h14"/></svg>',
    rain: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round"><path d="M7 15h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z" fill="#C3CBDA"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" stroke="#6FB7FF" stroke-width="1.8"/></svg>',
    snow: '<svg viewBox="0 0 24 24" fill="none"><path d="M7 15h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z" fill="#D5DBE6"/><circle cx="8" cy="19" r="1.1" fill="#fff"/><circle cx="12" cy="21" r="1.1" fill="#fff"/><circle cx="16" cy="19" r="1.1" fill="#fff"/></svg>',
    storm: '<svg viewBox="0 0 24 24"><path d="M7 15h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z" fill="#AEB7C8"/><path d="M12.5 14l-3 5h3l-1.5 4 4.5-6h-3l1.5-3z" fill="#FFD166"/></svg>'
  };
  function iconFor(code, day) {
    if (code === 0) return day ? 'sun' : 'moon';
    if (code <= 2) return day ? 'partly' : 'cloud';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'rain';
  }
  var CONDITIONS = {
    0: 'Ciel dégagé', 1: 'Plutôt dégagé', 2: 'Partiellement nuageux', 3: 'Couvert', 45: 'Brouillard', 48: 'Brouillard givrant',
    51: 'Bruine légère', 53: 'Bruine', 55: 'Bruine dense', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante',
    61: 'Pluie faible', 63: 'Pluie', 65: 'Forte pluie', 66: 'Pluie verglaçante', 67: 'Pluie verglaçante',
    71: 'Neige faible', 73: 'Neige', 75: 'Forte neige', 77: 'Grains de neige', 80: 'Averses faibles', 81: 'Averses',
    82: 'Fortes averses', 85: 'Averses de neige', 86: 'Fortes averses de neige', 95: 'Orage', 96: 'Orage avec grêle', 99: 'Orage avec grêle'
  };
  function condition(c) { return CONDITIONS[c] || 'Conditions variables'; }
  function wxKey() { return prefs.city.lat.toFixed(3) + ',' + prefs.city.lon.toFixed(3) + ',' + prefs.unit; }
  var wx = load('tvs.weather', null);

  function renderWeather() {
    var ok = wx && wx.key === wxKey();
    $('wxCity').innerHTML = esc(prefs.city.name);
    $('wxTemp').innerHTML = ok ? Math.round(wx.t) + '°' : '--°';
    $('wxIcon').innerHTML = ICONS[ok ? iconFor(wx.code, wx.day) : 'cloud'];
    $('svWx').innerHTML = ok ? Math.round(wx.t) + '° ' + condition(wx.code).toLowerCase() + ', ' + esc(prefs.city.name) : esc(prefs.city.name);
    if (!ok) { $('wxCard').innerHTML = '<p class="wx-off">Météo de ' + esc(prefs.city.name) + ' : chargement…</p>'; return; }
    var html = '<div class="wx-now"><div class="big">' + ICONS[iconFor(wx.code, wx.day)] + '</div><div><div class="t">' + Math.round(wx.t) +
      '°</div><div class="c">' + condition(wx.code) + ' · ressenti ' + Math.round(wx.feel) + '°</div></div></div>';
    each(wx.days, function (d, i) {
      var dt = new Date(d.date + 'T12:00:00');
      var name = i === 0 ? "Aujourd'hui" : DAYS[dt.getDay()].charAt(0).toUpperCase() + DAYS[dt.getDay()].slice(1, 3) + '.';
      html += '<div class="wx-day"><div class="d">' + name + '</div><div class="i">' + ICONS[iconFor(d.code, true)] + '</div><div class="m">' +
        Math.round(d.max) + '°<span>' + Math.round(d.min) + '°</span></div></div>';
    });
    $('wxCard').innerHTML = html;
  }
  function updateWeather() {
    var c = prefs.city, key = wxKey();
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min' +
      '&forecast_days=5&timezone=auto' + (prefs.unit === 'F' ? '&temperature_unit=fahrenheit' : '');
    get(url, function (status, text) {
      if (status !== 200) { if (!(wx && wx.key === key)) $('wxCard').innerHTML = '<p class="wx-off">Météo indisponible pour le moment.</p>'; return; }
      try {
        var j = JSON.parse(text);
        if (key !== wxKey()) return;
        var days = [];
        each(j.daily.time, function (date, i) { days.push({ date: date, code: j.daily.weather_code[i], max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i] }); });
        wx = { key: key, t: j.current.temperature_2m, feel: j.current.apparent_temperature, code: j.current.weather_code, day: !!j.current.is_day, days: days };
        save('tvs.weather', wx); renderWeather();
      } catch (e) { /* réponse illisible : on garde l'ancienne météo */ }
    });
  }
  function searchCities(q, done) {
    var isPostcode = /^\d{4,5}$/.test(q);
    get('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) + '&count=8&language=fr&format=json' + (isPostcode ? '&countryCode=FR' : ''),
      function (status, text) {
        if (status !== 200) return done(null);
        var out = [];
        try {
          each(JSON.parse(text).results || [], function (x) {
            var pcs = x.postcodes || [];
            out.push({ name: x.name, postcode: isPostcode && pcs.indexOf(q) >= 0 ? q : (pcs[0] || ''), region: x.admin2 || x.admin1 || '', lat: x.latitude, lon: x.longitude });
          });
        } catch (e) { return done(null); }
        done(out);
      });
  }

  /* ---------- Fonds d'écran (photos incluses dans le site) ---------- */
  function wallPool(cat) {
    var cats = [], out = [];
    if (!cat || cat === 'none') return out;
    if (cat === 'random') each(WALL_CATS, function (c) { if (c.key !== 'none' && c.key !== 'random') cats.push(c.key); });
    else cats.push(cat);
    each(cats, function (k) { for (var n = 1; n <= WALL_COUNT; n++) out.push('../wallpapers/' + k + '/' + pad(n) + '.jpg'); });
    return out;
  }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function crossfade(a, b, src, state) {
    var next = state.cur === 0 ? b : a, prev = state.cur === 0 ? a : b;
    var img = new Image();
    img.onload = function () {
      next.style.backgroundImage = 'url("' + src + '")';
      setClass(next, 'on', true); setClass(prev, 'on', false);
      state.cur = 1 - state.cur;
    };
    img.src = src;
  }
  var bgState = { cur: 1 }, wallTimer = 0;
  function applyWallpaper() {
    clearInterval(wallTimer);
    var pool = wallPool(prefs.wall);
    setClass($('bg'), 'no-photo', !pool.length);
    if (!pool.length) { setClass($('bg0'), 'on', false); setClass($('bg1'), 'on', false); return; }
    crossfade($('bg0'), $('bg1'), pick(pool), bgState);
    wallTimer = setInterval(function () { crossfade($('bg0'), $('bg1'), pick(wallPool(prefs.wall)), bgState); }, 15 * 60000);
  }

  /* ---------- Veille ---------- */
  var idleTimer = 0, saverOn = false, saverTimer = 0, svState = { cur: 1 };
  function resetIdle() {
    clearTimeout(idleTimer);
    if (prefs.sleep > 0) idleTimer = setTimeout(startSaver, prefs.sleep * 60000);
  }
  function startSaver() {
    if (saverOn || hasClass($('settings'), 'open')) return resetIdle();
    saverOn = true; setClass($('saver'), 'on', true);
    var pool = wallPool(prefs.wall === 'none' ? 'random' : prefs.wall);
    crossfade($('sv0'), $('sv1'), pick(pool), svState);
    saverTimer = setInterval(function () { crossfade($('sv0'), $('sv1'), pick(pool), svState); }, 45000);
  }
  function stopSaver() { saverOn = false; clearInterval(saverTimer); setClass($('saver'), 'on', false); resetIdle(); }

  /* ---------- Maison : Voice Monkey ---------- */
  var BULB_ON = '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4" stroke="currentColor" stroke-width="1.8"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" fill="currentColor"/><path d="M3.2 4.2l1.5 1.4M20.8 4.2l-1.5 1.4M1.5 10.5h2M20.5 10.5h2" stroke="currentColor" stroke-width="1.8"/></svg>';
  var BULB_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';
  var HOUSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M12 13v4M10 15h4"/></svg>';
  var busy = {};
  function homeReady() {
    if (!home.key.replace(/\s/g, '')) return false;
    for (var i = 0; i < home.devices.length; i++) if (home.devices[i].on || home.devices[i].off) return true;
    return false;
  }
  function devState(d) { return home.state[d.id] === 'on' ? 'on' : 'off'; }

  function renderTiles() {
    var box = $('tiles'), html = '';
    if (!homeReady()) {
      html = '<button class="tile setup focusable" type="button" data-setup="1"><span class="ic">' + HOUSE + '</span><span class="nm">' +
        (home.key ? 'Ajoute tes appareils dans les paramètres' : 'Configure tes appareils dans les paramètres') + '</span></button>';
    } else {
      each(home.devices, function (d) {
        if (!d.on && !d.off) return;
        var on = devState(d) === 'on';
        html += '<button class="tile focusable' + (on ? ' on' : '') + (busy[d.id] ? ' busy' : '') + '" type="button" data-dev="' + esc(d.id) + '">' +
          '<span class="ic">' + (on ? BULB_ON : BULB_OFF) + '</span><span class="spin"></span><span class="nm">' + esc(d.name) + '</span>' +
          '<span class="st">' + (busy[d.id] ? (on ? 'Allumage…' : 'Extinction…') : (on ? 'Allumée' : 'Éteinte')) + '</span></button>';
      });
    }
    box.innerHTML = html;
  }
  function vmMessage(status, text, routine) {
    var err = '';
    try { err = String(JSON.parse(text).error || ''); } catch (e) { err = /^[A-Z_]+/.test(text) ? text : ''; }
    err = err.split(':')[0];
    if (status === 200 && !err) return null;
    var badKey = 'Clé Voice Monkey refusée : vérifie-la dans les paramètres (Maison).';
    var M = {
      UNAUTHORIZED: badKey, INVALID_TOKEN: badKey, USER_NOT_FOUND: badKey,
      DEVICE_NOT_FOUND: 'Routine « ' + routine + ' » introuvable sur ton compte Voice Monkey.',
      THROTTLED: 'Trop de commandes d’affilée : réessaie dans un instant.',
      MONTHLY_QUOTA_EXCEEDED: 'Quota mensuel Voice Monkey atteint.',
      ALEXA_TRIGGER_FAILED: 'Alexa n’a pas pu lancer la routine : réessaie.'
    };
    if (M[err]) return M[err];
    if (status === 401 || status === 403) return badKey;
    if (status === 404) return M.DEVICE_NOT_FOUND;
    return 'La commande a échoué (erreur ' + status + ').';
  }
  function setDevice(d, want) {
    if (busy[d.id]) return;
    var routine = String((want === 'on' ? d.on : d.off) || '').replace(/^\s+|\s+$/g, '');
    if (!routine) return toast(d.name + ' : aucune routine pour ' + (want === 'on' ? 'allumer' : 'éteindre') + '.', true);
    var had = home.state.hasOwnProperty(d.id), prev = home.state[d.id];
    home.state[d.id] = want; busy[d.id] = true; renderTiles();
    var url = VM_API + 'trigger?token=' + encodeURIComponent(home.key.replace(/\s/g, '')) + '&device=' + encodeURIComponent(routine);
    get(url, function (status, text) {
      delete busy[d.id];
      var msg = status === 0 ? null : vmMessage(status, text, routine);
      if (msg) { if (had) home.state[d.id] = prev; else delete home.state[d.id]; toast(d.name + ' : ' + msg, true); }
      else if (status === 0) toast(d.name + ' : commande envoyée (sans confirmation du navigateur)');
      saveHome(); renderTiles();
    });
  }

  /* ---------- Paramètres ---------- */
  var tab = 'ville', cityResults = null, cityStatus = '', devEdit = null;
  function openSettings(t) {
    tab = t || 'ville'; setClass($('settings'), 'open', true); renderPane(); fit();
    setTimeout(function () { focusEl(document.querySelector('.tab.cur')); }, 30);
  }
  function closeSettings() {
    setClass($('settings'), 'open', false);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    renderTiles(); focusEl($('setBtn'));
  }
  function choice(label, cur, attr) { return '<button class="choice focusable' + (cur ? ' cur' : '') + '" type="button" ' + attr + '>' + label + '</button>'; }

  function renderPane() {
    each(document.querySelectorAll('.tab'), function (b) { setClass(b, 'cur', b.getAttribute('data-tab') === tab); });
    var h = '';
    if (tab === 'ville') {
      h = '<h2>Météo</h2><p>Ville actuelle : <b>' + esc(prefs.city.name) + (prefs.city.postcode ? ' (' + esc(prefs.city.postcode) + ')' : '') + '</b></p>' +
        '<label for="cityQ">Nom de ville ou code postal</label><div class="line"><input id="cityQ" type="text" placeholder="Exemple : Sedan ou 08200">' +
        '<button class="btn primary focusable" type="button" data-act="search">Rechercher</button></div>' +
        (cityStatus ? '<p class="small">' + esc(cityStatus) + '</p>' : '');
      each(cityResults || [], function (c, i) {
        h += '<button class="result focusable" type="button" data-city="' + i + '">' + esc(c.name) + '<span>' + esc([c.postcode, c.region].join(' ').replace(/^\s+|\s+$/g, '')) + '</span></button>';
      });
      h += '<p style="margin-top:20px">Unité : ' + choice('°C', prefs.unit === 'C', 'data-unit="C"') + choice('°F', prefs.unit === 'F', 'data-unit="F"') + '</p>';
    } else if (tab === 'fond') {
      h = '<h2>Fond d’écran</h2><p>Photos libres de droits, changées toutes les 15 minutes.</p><div>';
      each(WALL_CATS, function (c) { h += choice(c.label, prefs.wall === c.key, 'data-wall="' + c.key + '"'); });
      h += '</div>';
    } else if (tab === 'veille') {
      h = '<h2>Veille</h2><p>Photos en plein écran avec l’heure, après un moment sans utiliser la télécommande.</p><div>';
      each(SLEEP_CHOICES, function (m) { h += choice(m ? m + ' min' : 'Jamais', prefs.sleep === m, 'data-sleep="' + m + '"'); });
      h += '</div><p><button class="btn focusable" type="button" data-act="saver">Lancer la veille maintenant</button></p>';
    } else if (tab === 'maison' && devEdit) {
      h = '<h2>' + (devEdit.id ? esc(devEdit.name || 'Appareil') : 'Ajouter un appareil') + '</h2>' +
        '<label for="dName">Nom (ex. Lampe salon)</label><input id="dName" type="text" maxlength="30" value="' + esc(devEdit.name) + '">' +
        '<div class="cols"><div><label for="dOn">Routine pour allumer</label><input id="dOn" type="text" maxlength="120" value="' + esc(devEdit.on) + '"></div>' +
        '<div><label for="dOff">Routine pour éteindre</label><input id="dOff" type="text" maxlength="120" value="' + esc(devEdit.off) + '"></div></div>' +
        '<p style="margin-top:24px"><button class="btn primary focusable" type="button" data-act="devSave">Enregistrer</button>' +
        '<button class="btn focusable" type="button" data-act="devCancel">Annuler</button>' +
        (devEdit.id ? '<button class="btn danger focusable" type="button" data-act="devDel">Retirer</button>' : '') + '</p>';
    } else if (tab === 'maison') {
      var k = home.key.replace(/\s/g, '');
      h = '<h2>Maison</h2><label for="vmKey">Clé Voice Monkey (enregistrée uniquement dans ce navigateur)</label>' +
        '<div class="line"><input id="vmKey" type="password" autocomplete="off" placeholder="' + (k ? 'Clé enregistrée (se termine par ' + esc(k.slice(-4)) + ')' : 'Tape ou colle ta clé') + '">' +
        '<button class="btn primary focusable" type="button" data-act="keySave">Enregistrer</button></div>';
      if (k) h += '<p class="small">Clé enregistrée sur cette TV (se termine par ' + esc(k.slice(-4)) + '). <button class="btn danger focusable" type="button" data-act="keyDel">Effacer la clé</button></p>';
      h += '<p style="margin-top:18px">Appareils :</p>';
      each(home.devices, function (d, i) {
        h += '<div class="dev"><span class="n">' + esc(d.name) + '</span>' +
          '<button class="btn focusable" type="button" data-up="' + i + '">Monter</button>' +
          '<button class="btn focusable" type="button" data-edit="' + i + '">Modifier</button></div>';
      });
      h += '<button class="btn primary focusable" type="button" data-act="devAdd">Ajouter un appareil</button>';
    } else { closeSettings(); return; }
    $('pane').innerHTML = h;
  }

  function onPaneClick(t) {
    var a = t.getAttribute('data-act');
    if (t.getAttribute('data-tab')) { tab = t.getAttribute('data-tab'); devEdit = null; if (tab === 'fermer') return closeSettings(); return renderPane(); }
    if (a === 'search') {
      var q = ($('cityQ').value || '').replace(/^\s+|\s+$/g, '');
      if (q.length < 2) { cityStatus = 'Tape au moins 2 caractères.'; return renderPane(); }
      cityStatus = 'Recherche en cours…'; cityResults = null; renderPane();
      return searchCities(q, function (list) {
        cityResults = list || [];
        cityStatus = list === null ? 'La recherche n’a pas abouti. Réessaie dans un instant.' : (list.length ? list.length + ' résultat(s) : choisis ta ville.' : 'Aucune ville trouvée.');
        renderPane(); var first = document.querySelector('.result'); if (first) focusEl(first);
      });
    }
    if (t.getAttribute('data-city') !== null) {
      var c = cityResults[+t.getAttribute('data-city')];
      prefs.city = { name: c.name, postcode: c.postcode, region: c.region, lat: c.lat, lon: c.lon };
      savePrefs(); cityResults = null; cityStatus = ''; renderWeather(); updateWeather(); toast('Météo : ' + c.name); return renderPane();
    }
    if (t.getAttribute('data-unit')) { prefs.unit = t.getAttribute('data-unit'); savePrefs(); renderWeather(); updateWeather(); return renderPane(); }
    if (t.getAttribute('data-wall')) { prefs.wall = t.getAttribute('data-wall'); savePrefs(); applyWallpaper(); return renderPane(); }
    if (t.getAttribute('data-sleep') !== null) { prefs.sleep = +t.getAttribute('data-sleep'); savePrefs(); resetIdle(); return renderPane(); }
    if (a === 'saver') { closeSettings(); return startSaver(); }
    if (a === 'keySave') {
      var v = ($('vmKey').value || '').replace(/\s/g, '');
      if (!v) return toast('Tape ou colle d’abord ta clé.', true);
      home.key = v; saveHome(); toast('Clé enregistrée sur cette TV'); return renderPane();
    }
    if (a === 'keyDel') { home.key = ''; saveHome(); toast('Clé effacée'); return renderPane(); }
    if (a === 'devAdd') { devEdit = { id: '', name: '', on: '', off: '' }; renderPane(); return focusEl($('dName')); }
    if (t.getAttribute('data-edit') !== null) { var d = home.devices[+t.getAttribute('data-edit')]; devEdit = { id: d.id, name: d.name, on: d.on || '', off: d.off || '' }; return renderPane(); }
    if (t.getAttribute('data-up') !== null) {
      var i = +t.getAttribute('data-up'); if (i > 0) { var x = home.devices[i]; home.devices[i] = home.devices[i - 1]; home.devices[i - 1] = x; saveHome(); }
      return renderPane();
    }
    if (a === 'devCancel') { devEdit = null; return renderPane(); }
    if (a === 'devSave') {
      var name = $('dName').value.replace(/^\s+|\s+$/g, ''), on = $('dOn').value.replace(/^\s+|\s+$/g, ''), off = $('dOff').value.replace(/^\s+|\s+$/g, '');
      if (!name) return toast('Donne un nom à l’appareil.', true);
      if (!on && !off) return toast('Indique au moins une routine (allumer ou éteindre).', true);
      if (devEdit.id) each(home.devices, function (dv) { if (dv.id === devEdit.id) { dv.name = name; dv.on = on; dv.off = off; } });
      else home.devices.push({ id: 'dev-' + new Date().getTime().toString(36), name: name, on: on, off: off });
      saveHome(); devEdit = null; toast(name + ' enregistré'); return renderPane();
    }
    if (a === 'devDel') {
      var keep = [];
      each(home.devices, function (dv) { if (dv.id !== devEdit.id) keep.push(dv); });
      home.devices = keep; delete home.state[devEdit.id]; saveHome(); toast('Appareil retiré'); devEdit = null; return renderPane();
    }
  }

  /* ---------- Clics (pointeur Samsung) et télécommande (flèches) ---------- */
  function closestFocusable(el) {
    while (el && el !== document.body) { if (el.className && hasClass(el, 'focusable')) return el; el = el.parentNode; }
    return null;
  }
  function activate(t) {
    if (!t) return;
    if (hasClass($('settings'), 'open')) return onPaneClick(t);
    if (t.id === 'setBtn') return openSettings('ville');
    if (t.id === 'wxPill') return openSettings('ville');
    if (t.getAttribute('data-setup')) return openSettings('maison');
    var id = t.getAttribute('data-dev');
    if (id) each(home.devices, function (d) { if (d.id === id) setDevice(d, devState(d) === 'on' ? 'off' : 'on'); });
  }
  document.addEventListener('click', function (e) {
    resetIdle();
    if (saverOn) { stopSaver(); return; }
    var t = closestFocusable(e.target);
    if (!t) { if (hasClass($('settings'), 'open') && e.target === $('settings')) closeSettings(); return; }
    e.preventDefault(); activate(t);
  }, false);
  each(['mousemove', 'touchstart'], function (ev) { document.addEventListener(ev, function () { if (!saverOn) resetIdle(); }, false); });

  var selected = null;
  function focusEl(el) {
    if (!el) return;
    if (selected) setClass(selected, 'sel', false);
    selected = el; setClass(el, 'sel', true);
    try { el.focus(); } catch (e) { /* ignoré */ }
  }
  function visibleFocusables() {
    var root = hasClass($('settings'), 'open') ? $('settings') : $('stage'), out = [];
    each(root.querySelectorAll('.focusable, input'), function (el) { var r = el.getBoundingClientRect(); if (r.width && r.height) out.push(el); });
    return out;
  }
  // Déplacement vers l'élément le plus proche dans la direction de la flèche
  function moveFocus(dir) {
    var list = visibleFocusables(); if (!list.length) return;
    var cur = selected && list.indexOf(selected) >= 0 ? selected : null;
    if (!cur) return focusEl(list[0]);
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bestScore = 1e9;
    each(list, function (el) {
      if (el === cur) return;
      var b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay;
      var ok = dir === 'left' ? dx < -5 : dir === 'right' ? dx > 5 : dir === 'up' ? dy < -5 : dy > 5;
      if (!ok) return;
      var main = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy), side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      var score = main + side * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) focusEl(best);
  }
  var KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 10009: 'back', 8: 'back', 27: 'back', 461: 'back' };
  document.addEventListener('keydown', function (e) {
    var k = KEYS[e.keyCode]; resetIdle();
    if (saverOn) { e.preventDefault(); stopSaver(); return; }
    var ae = document.activeElement, typing = ae && ae.tagName === 'INPUT';
    if (typing) { // saisie : seules Haut/Bas et Retour quittent le champ
      if (k === 'up' || k === 'down') { e.preventDefault(); ae.blur(); selected = ae; moveFocus(k); }
      else if (k === 'back' && e.keyCode !== 8) { e.preventDefault(); ae.blur(); }
      else if (k === 'ok') { e.preventDefault(); var nb = ae.parentNode.querySelector('.btn'); if (nb) activate(nb); }
      return;
    }
    if (!k) return;
    e.preventDefault();
    if (k === 'back') { if (hasClass($('settings'), 'open')) { if (devEdit) { devEdit = null; renderPane(); } else closeSettings(); } return; }
    if (k === 'ok') { if (selected && selected.tagName === 'INPUT') selected.focus(); else activate(selected); return; }
    moveFocus(k);
  }, false);
  // Touche Retour de la télécommande Samsung : déclarée au navigateur quand c'est possible
  try { if (window.tizen && tizen.tvinputdevice) tizen.tvinputdevice.registerKey('Return'); } catch (e) { /* navigateur sans API Tizen */ }

  /* ---------- Message ---------- */
  var toastTimer = 0;
  function toast(msg, err) {
    var t = $('toast'); t.innerHTML = esc(msg); setClass(t, 'error', !!err); setClass(t, 'show', true);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { setClass(t, 'show', false); }, err ? 5000 : 2600);
  }

  /* ---------- Démarrage ---------- */
  fit(); setTimeout(fit, 500); setTimeout(fit, 2000);
  tick(); setInterval(tick, 5000);
  renderWeather(); updateWeather(); setInterval(updateWeather, 15 * 60000);
  renderTiles(); applyWallpaper(); resetIdle();
  focusEl(document.querySelector('#tiles .tile') || $('setBtn'));
})();
