const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const safe = u => /^https?:\/\//.test(u || '') ? esc(u.replace(/^http:/, 'https:')) : '';
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let movies = [], free = [], status = {};
const d = new Date(), today = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const all = () => [...free, ...movies.filter(m => !free.some(f => f.id === m.id))];
const poster = m => safe(m.poster) ? `<img loading="lazy" src="${safe(m.poster)}" alt="${esc(m.title)} poster">` : `<div class="ph">${esc(m.title)}</div>`;
const card = m => `<a class="card" href="#movie/${esc(m.id)}">${poster(m)}<div>${esc(m.title)}</div><small>${esc(m.date || m.year)}</small></a>`;
const grid = l => l.length ? `<div class="grid">${l.map(card).join('')}</div>` : '<p>No movies here yet. New entries appear after the daily update.</p>';
const released = () => movies.filter(m => m.date <= today);
const upcoming = () => movies.filter(m => m.date > today).sort((a, b) => a.date.localeCompare(b.date));

function home() {
  const sec = (t, l) => l.length ? `<h2>${t}</h2>${grid(l.slice(0, 8))}` : '';
  const by = c => released().filter(m => m.category === c);
  const recent = store.get('recent', []).map(id => all().find(m => m.id === id)).filter(Boolean);
  app.innerHTML = `<section class="hero"><h1>What’s showing<br>across the world</h1><p>New and upcoming films, updated daily, plus classics you can watch free and legally.</p><a class="btn main" href="#free">Watch free classics</a></section>` +
    sec('Continue browsing', recent) + sec('New Hollywood releases', by('hollywood')) + sec('New Bollywood releases', by('bollywood')) +
    sec('New Pakistani releases', by('pakistani')) + sec('International releases', by('international')) +
    sec('Coming soon', upcoming()) + sec('Free legal movies', free) +
    sec('Recently added', [...movies].sort((a, b) => b.added.localeCompare(a.added)));
  if (!movies.length && !free.length) app.innerHTML += '<p>The database is empty. Run the “Update movies and deploy” workflow once.</p>';
}

function browse(title, list) {
  app.innerHTML = `<h2>${title}</h2><input id="q" placeholder="Title, year, country, language, genre" size="34">
  <select id="c"><option value="">All categories</option>${['hollywood','bollywood','pakistani','international','free'].map(c => `<option>${c}</option>`).join('')}</select>
  <select id="s"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="az">A to Z</option></select><div id="r"></div>`;
  let limit = 60;
  const run = () => {
    const q = $('#q').value.toLowerCase(), c = $('#c').value, s = $('#s').value;
    const l = list.filter(m => (!c || m.category === c) && [m.title, m.year, m.country, m.language, m.genre].join(' ').toLowerCase().includes(q));
    const key = m => String(m.date || m.year);
    l.sort((a, b) => s === 'az' ? a.title.localeCompare(b.title) : s === 'old' ? key(a).localeCompare(key(b)) : key(b).localeCompare(key(a)));
    $('#r').innerHTML = grid(l.slice(0, limit)) + (l.length > limit ? '<button class="btn" id="more">Show more</button>' : '');
    if ($('#more')) $('#more').onclick = () => { limit += 60; run(); };
  };
  $('#q').oninput = $('#c').onchange = $('#s').onchange = run; run();
}

function detail(id) {
  const m = all().find(x => x.id === id);
  if (!m) return app.innerHTML = '<p>Movie not found.</p>';
  store.set('recent', [id, ...store.get('recent', []).filter(x => x !== id)].slice(0, 8));
  const row = (k, v) => { v = [].concat(v || []).slice(0, 8).join(', '); return v ? `<p><b>${k}:</b> ${esc(v)}</p>` : ''; };
  const trailer = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${m.title} ${m.year} official trailer`);
  const similar = all().filter(x => x.id !== id && x.genre?.some(g => m.genre?.includes(g))).slice(0, 6);
  app.innerHTML = `<div class="detail"><div class="card">${poster(m)}</div><div><h1>${esc(m.title)}</h1><p>${esc(m.description)}</p>
    ${row('Release date', m.date || m.year)}${row('Genre', m.genre)}${row('Country', m.country)}${row('Language', m.language)}${row('Director', m.director)}${row('Cast', m.cast)}
    <a class="btn" target="_blank" rel="noopener" href="${esc(trailer)}">Search trailer on YouTube</a>
    <button class="btn" id="save"></button><a class="btn" target="_blank" rel="noopener" href="${safe(m.sourceUrl)}">Original source</a>
    ${m.verified && safe(m.streamingUrl) ? `<button class="btn main" id="watch">Watch full movie</button>${row('License', m.copyrightStatus)}${row('Verification', m.notes)}` : '<p>Streaming not legally available.</p>'}</div></div>
    <div id="player"></div>${similar.length ? '<h2>More like this</h2>' + grid(similar) : ''}`;
  const label = () => $('#save').textContent = store.get('saved', []).includes(id) ? 'Remove from watchlist' : 'Add to watchlist';
  $('#save').onclick = () => { const s = store.get('saved', []); store.set('saved', s.includes(id) ? s.filter(x => x !== id) : [...s, id]); label(); };
  label();
  if ($('#watch')) $('#watch').onclick = () => play(m);
}

function play(m) {
  $('#player').innerHTML = `<video controls playsinline autoplay src="${safe(m.streamingUrl)}"></video>
    <label>Speed <select id="speed">${[0.5,1,1.25,1.5,2].map(x => `<option ${x === 1 ? 'selected' : ''}>${x}</option>`).join('')}</select></label><p id="err"></p>`;
  const v = $('video'), key = 'pos:' + m.id;
  v.onloadedmetadata = () => v.currentTime = store.get(key, 0);
  v.ontimeupdate = () => store.set(key, v.currentTime);
  v.onended = () => setTimeout(() => store.set(key, 0));
  v.onerror = () => $('#err').innerHTML = `This video could not play here. <a href="${safe(m.sourceUrl)}">Watch on the Internet Archive</a>.`;
  $('#speed').onchange = e => v.playbackRate = +e.target.value;
  v.scrollIntoView();
}

const pages = {
  about: 'CINEVERSE lists film information from open data and plays only films that pass its public-domain checks.',
  contact: 'Report a wrong entry or a rights concern by opening an issue in this site’s GitHub repository.',
  privacy: 'No accounts or tracking by this site. Your watchlist and playback position stay in your browser. GitHub, Google Fonts and the Internet Archive may log requests.',
  terms: 'Information may be incomplete or wrong. Public-domain status differs between countries; check the law where you live. Rights holders can request removal.'
};
function route() {
  const [p, id] = location.hash.slice(1).split('/');
  if (p === 'movie') detail(id);
  else if (p === 'all') browse('All movies', all());
  else if (p === 'upcoming') browse('Upcoming movies', upcoming());
  else if (p === 'free') browse('Free legal movies', free);
  else if (p === 'saved') app.innerHTML = '<h2>Your watchlist</h2>' + grid(all().filter(m => store.get('saved', []).includes(m.id)));
  else if (p === 'status') app.innerHTML = `<h2>Update status</h2><p>Last run: ${esc(status.lastRun || 'never')}<br>Discovered: ${movies.length}<br>Upcoming: ${upcoming().length}<br>Free: ${free.length}<br>Failed sources: ${(status.sources || []).filter(s => !s.ok).length}</p>` +
    (status.sources || []).map(s => `<p>${esc(s.source)}: ${s.ok ? esc(s.count) + ' found' : 'failed, ' + esc(s.error)}</p>`).join('');
  else if (pages[p]) app.innerHTML = `<h2>${p[0].toUpperCase() + p.slice(1)}</h2><p>${pages[p]}</p>`;
  else home();
  scrollTo(0, 0);
}
const load = (f, d) => fetch(`data/${f}.json`, {cache: 'no-cache'}).then(r => r.ok ? r.json() : d).catch(() => d);
Promise.all([load('movies', []), load('free', []), load('status', {})]).then(r => { [movies, free, status] = r; addEventListener('hashchange', route); route(); });
