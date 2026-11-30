// ── Config ─────────────────────────────────────────
const TAG_LABELS = {
  serve:   '<i class="ph ph-hand-heart"></i> Serve',
  make:    '<i class="ph ph-palette"></i> Make',
  meet:    '<i class="ph ph-users-three"></i> Meet',
  dance:   '<i class="ph ph-disco-ball"></i> Dance',
  music:   '<i class="ph ph-music-notes"></i> Music',
  comedy:  '<i class="ph ph-microphone-stage"></i> Comedy',
  theatre: '<i class="ph ph-mask-happy"></i> Theatre',
  film:    '<i class="ph ph-film-slate"></i> Film',
  watch:   '<i class="ph ph-trophy"></i> Watch sports',
  active:  '<i class="ph ph-person-simple-run"></i> Play sports',
  awe:     '<i class="ph ph-sparkle"></i> Awe',
};

const filters = { sf: 'all' };

// Price slider stops; the last one means "no upper limit" (and includes unlisted prices)
const PRICE_STEPS = [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, Infinity];
const price = { min: 0, max: PRICE_STEPS.length - 1 };
let searchTerms = [];
let _events = { events: [], standing: [] };

// ── Date utils ─────────────────────────────────────
function parseDate(str) {
  return new Date(str + 'T12:00:00');
}

function formatDate(str) {
  return parseDate(str).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

function isFutureOrToday(dateStr) {
  const d = parseDate(dateStr);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return d >= now;
}

// ── Theme ──────────────────────────────────────────
// Night is the default; the inline script in index.html applies a saved day choice before paint
function setupThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  const render = () => {
    const isDay = document.documentElement.dataset.theme === 'light';
    const label = isDay ? 'Switch to night mode' : 'Switch to day mode';
    btn.innerHTML = isDay ? '<i class="ph ph-moon-stars"></i>' : '<i class="ph ph-sun"></i>';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  };
  btn.addEventListener('click', () => {
    const isDay = document.documentElement.dataset.theme === 'light';
    if (isDay) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = 'light';
    try { localStorage.setItem('theme', isDay ? 'dark' : 'light'); } catch (e) {}
    render();
  });
  render();
}

// ── Add to calendar ────────────────────────────────
const EVENT_TZ = 'America/Los_Angeles';
const DEFAULT_DURATION_MIN = 120; // listings only give a start time

// Minutes east of UTC for EVENT_TZ at a given instant (e.g. -420 for PDT)
function tzOffsetMinutes(instant) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: EVENT_TZ, timeZoneName: 'shortOffset' })
    .formatToParts(instant).find(p => p.type === 'timeZoneName').value; // "GMT-7"
  const m = part.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!m) return 0;
  const h = Number(m[1]);
  return h * 60 + Math.sign(h) * Number(m[2] || 0);
}

// Event date + local SF time → UTC Date
function eventStartUTC(e) {
  const [y, mo, d] = e.date.split('-').map(Number);
  const [h, mi] = (e.time || '00:00').split(':').map(Number);
  const asUTC = Date.UTC(y, mo - 1, d, h, mi);
  return new Date(asUTC - tzOffsetMinutes(new Date(asUTC)) * 60000);
}

function icsStamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20261101T010000Z
}

function icsEscape(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
}

function calendarLinks(e) {
  const start = eventStartUTC(e);
  const end = new Date(start.getTime() + DEFAULT_DURATION_MIN * 60000);
  const location = `${e.venue}, San Francisco, CA`;
  const details = `${e.description}\n\n${e.url}`;
  const q = encodeURIComponent;

  // No listed start time: add it as an all-day event instead of guessing
  const allDay = !e.time;
  const day = e.date.replace(/-/g, '');
  const next = new Date(Date.UTC(...e.date.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) + 86400000)
    .toISOString().slice(0, 10).replace(/-/g, '');

  const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
    + `&text=${q(e.title)}&dates=${allDay ? `${day}/${next}` : `${icsStamp(start)}/${icsStamp(end)}`}`
    + `&details=${q(details)}&location=${q(location)}`;

  const outlookParams = `subject=${q(e.title)}`
    + (allDay ? `&startdt=${e.date}&allday=true` : `&startdt=${q(start.toISOString())}&enddt=${q(end.toISOString())}`)
    + `&body=${q(details)}&location=${q(location)}&path=%2Fcalendar%2Faction%2Fcompose&rru=addevent`;
  const outlook = `https://outlook.live.com/calendar/0/action/compose?${outlookParams}`;
  const office = `https://outlook.office.com/calendar/0/action/compose?${outlookParams}`;

  const yahoo = `https://calendar.yahoo.com/?v=60&title=${q(e.title)}`
    + (allDay ? `&st=${day}&dur=allday` : `&st=${icsStamp(start)}&et=${icsStamp(end)}`)
    + `&desc=${q(details)}&in_loc=${q(location)}`;

  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//present tense//SF events//EN', 'BEGIN:VEVENT',
    `UID:${e.date}-${e.title.replace(/\W+/g, '-').toLowerCase()}@present-tense`,
    `DTSTAMP:${icsStamp(new Date())}`,
    ...(allDay ? [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next}`]
               : [`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`]),
    `SUMMARY:${icsEscape(e.title)}`, `DESCRIPTION:${icsEscape(details)}`,
    `LOCATION:${icsEscape(location)}`, `URL:${e.url}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const icsHref = `data:text/calendar;charset=utf-8,${q(ics)}`;
  const icsName = `${e.date}-${e.title.replace(/\W+/g, '-').toLowerCase()}.ics`;

  return `
    <div class="item-cal">
      <i class="ph ph-calendar-plus"></i> Add to
      <a href="${google}" target="_blank" rel="noopener">Google</a>
      <a href="${icsHref}" download="${icsName}">Apple (.ics)</a>
      <a href="${outlook}" target="_blank" rel="noopener">Outlook</a>
      <a href="${office}" target="_blank" rel="noopener">Office 365</a>
      <a href="${yahoo}" target="_blank" rel="noopener">Yahoo</a>
    </div>`;
}

// ── SF events ──────────────────────────────────────
function costTag(e) {
  if (e.cost == null) return `<span class="tag paid">Paid</span>`; // price not listed
  if (e.cost === 0) return `<span class="tag free">Free</span>`;
  if (e.cost <= 25) return `<span class="tag cheap">$${e.cost}</span>`;
  return `<span class="tag paid">$${e.cost}</span>`;
}

function tagChips(tags) {
  return tags.map(t => `<span class="tag generic">${TAG_LABELS[t] || t}</span>`).join('');
}

function matchesTag(item) {
  return filters.sf === 'all' || (item.tags || []).includes(filters.sf);
}

function matchesPrice(e) {
  const lo = PRICE_STEPS[price.min], hi = PRICE_STEPS[price.max];
  if (e.cost == null) return hi === Infinity && lo === 0; // price not listed: only when unfiltered
  return e.cost >= lo && e.cost <= hi;
}

// Every word typed must appear somewhere in the event's text
function matchesSearch(item) {
  if (!searchTerms.length) return true;
  const hay = [item.title, item.venue, item.neighborhood, item.description, item.cost_notes, item.when,
    ...(item.tags || []).map(t => (TAG_LABELS[t] || t).replace(/<[^>]+>/g, ''))]
    .join(' ').toLowerCase();
  return searchTerms.every(t => hay.includes(t));
}

function priceText(i) {
  const v = PRICE_STEPS[i];
  return v === 0 ? 'Free' : v === Infinity ? `$${PRICE_STEPS[i - 1]}+` : `$${v}`;
}

function renderSF() {
  const body = document.getElementById('sf-body');
  const standing = document.getElementById('sf-standing');
  document.getElementById('sf-updated').textContent = _events.updated
    ? `updated ${parseDate(_events.updated).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : '';

  const upcoming = (_events.events || [])
    .filter(e => isFutureOrToday(e.date) && matchesTag(e) && matchesPrice(e) && matchesSearch(e))
    .sort((a, b) => (a.date + (a.time || '99:99')).localeCompare(b.date + (b.time || '99:99')));

  if (upcoming.length === 0) {
    renderDateNav([]);
    body.innerHTML = `<p class="empty">No upcoming events match. Try different words, another category, or a wider price range.</p>`;
  } else {
    const byDate = {};
    upcoming.forEach(e => { (byDate[e.date] = byDate[e.date] || []).push(e); });
    renderDateNav(Object.keys(byDate));
    body.innerHTML = Object.entries(byDate).map(([date, evs], i) => `
      <div class="event-group${i ? ' event-group--sep' : ''}" id="day-${date}">
        <h3>${formatDate(date)}</h3>
        <div class="card-grid">
          ${evs.map(e => `
            <div class="item-card">
              <div class="item-card-header">
                <a class="item-title" href="${e.url}" target="_blank" rel="noopener">${e.title}</a>
                <span class="item-time">${formatTime(e.time)}</span>
              </div>
              <div class="item-org">${e.venue} · ${e.neighborhood}</div>
              <div class="item-desc">${e.description}</div>
              <div class="item-tags">${costTag(e)}${tagChips(e.tags)}${e.cost_notes && e.cost_notes !== 'Free' ? `<span class="tag note">${e.cost_notes}</span>` : ''}</div>
              ${calendarLinks(e)}
            </div>`).join('')}
        </div>
      </div>
    `).join('');
  }

  const anytime = (_events.standing || []).filter(s => matchesTag(s) && matchesSearch(s));
  standing.innerHTML = anytime.length ? anytime.map(s => `
    <a class="item-card" href="${s.url}" target="_blank" rel="noopener">
      <div class="item-card-header">
        <span class="item-title">${s.title}</span>
        <span class="item-time">${s.when}</span>
      </div>
      <div class="item-desc">${s.description}</div>
      <div class="item-tags">${tagChips(s.tags)}</div>
    </a>`).join('') : `<p class="empty">Nothing here with this tag.</p>`;
}

// ── Date jump bar ──────────────────────────────────
// One chip per day that has events (respecting the tag filter), plus Anytime.
function renderDateNav(dates) {
  const nav = document.getElementById('sf-dates');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let lastMonth = '';
  const chips = dates.map(date => {
    const d = parseDate(date);
    const month = d.toLocaleDateString('en-US', { month: 'short' });
    const showMonth = month !== lastMonth;
    lastMonth = month;
    const isToday = d.toDateString() === today.toDateString();
    const dow = isToday ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });
    return `<a class="date-chip" href="#day-${date}" data-target="day-${date}"
      aria-label="${formatDate(date)}">
      <span class="date-chip-dow">${dow}</span>
      <span class="date-chip-day">${showMonth ? month + ' ' : ''}${d.getDate()}</span>
    </a>`;
  });
  chips.push(`<a class="date-chip date-chip--anytime" href="#anytime" data-target="anytime">
    <span class="date-chip-dow">&nbsp;</span><span class="date-chip-day">Anytime</span></a>`);
  nav.innerHTML = chips.join('');
  updateActiveDate();
}

// Keep the sticky offsets in step with the (variable-height) header and date bar
function syncStickyOffsets() {
  const header = document.querySelector('.site-header');
  const bar = document.querySelector('.sf-toolbar');
  const h = header.offsetHeight;
  document.documentElement.style.setProperty('--header-h', `${h}px`);
  document.documentElement.style.scrollPaddingTop = `${h + bar.offsetHeight + 8}px`;
}

// Highlight the chip for the day currently at the top of the list
function updateActiveDate() {
  const nav = document.getElementById('sf-dates');
  const chips = [...nav.querySelectorAll('.date-chip')];
  if (!chips.length) return;
  const line = nav.getBoundingClientRect().bottom + 16;
  let active = chips[0];
  for (const chip of chips) {
    const el = document.getElementById(chip.dataset.target);
    if (el && el.getBoundingClientRect().top <= line) active = chip;
  }
  if (active.classList.contains('active')) return;
  chips.forEach(c => c.classList.toggle('active', c === active));
  // Bring the active chip into view inside the strip without moving the page
  const left = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  nav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
}

function setupDateNav() {
  syncStickyOffsets();
  window.addEventListener('resize', syncStickyOffsets);
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { updateActiveDate(); ticking = false; });
  }, { passive: true });
}

// ── Price range ────────────────────────────────────
function setupPriceFilter() {
  const minEl = document.getElementById('price-min');
  const maxEl = document.getElementById('price-max');
  const fill = document.getElementById('price-fill');
  const label = document.getElementById('price-label');
  const toggle = document.getElementById('price-toggle');
  const panel = document.getElementById('price-panel');
  const last = PRICE_STEPS.length - 1;
  [minEl, maxEl].forEach(el => { el.max = last; });
  minEl.value = price.min;
  maxEl.value = price.max;

  const paint = () => {
    fill.style.left = `${(price.min / last) * 100}%`;
    fill.style.right = `${100 - (price.max / last) * 100}%`;
    const full = price.min === 0 && price.max === last;
    label.textContent = full ? 'Any price'
      : price.min === price.max ? priceText(price.min)
      : `${priceText(price.min)} – ${priceText(price.max)}`;
    toggle.classList.toggle('is-set', !full);
    document.getElementById('price-lo').textContent = priceText(price.min);
    document.getElementById('price-hi').textContent = priceText(price.max);
    minEl.setAttribute('aria-valuetext', priceText(price.min));
    maxEl.setAttribute('aria-valuetext', priceText(price.max));
    // When both thumbs sit at the top end, keep the min thumb on top so it can still move
    minEl.style.zIndex = price.min >= last - 1 ? 3 : 2;
  };

  let pending;
  const update = (which) => {
    let lo = Number(minEl.value), hi = Number(maxEl.value);
    if (lo > hi) { if (which === 'min') hi = lo; else lo = hi; }
    minEl.value = lo; maxEl.value = hi;
    price.min = lo; price.max = hi;
    paint();
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(renderSF);
  };
  minEl.addEventListener('input', () => update('min'));
  maxEl.addEventListener('input', () => update('max'));
  document.getElementById('price-reset').addEventListener('click', () => {
    minEl.value = 0; maxEl.value = last; update('max');
  });

  const open = (on) => {
    panel.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    if (on) minEl.focus();
  };
  toggle.addEventListener('click', () => open(panel.hidden));
  document.addEventListener('click', ev => {
    if (!panel.hidden && !ev.target.closest('.price-pop')) open(false);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !panel.hidden) { open(false); toggle.focus(); }
  });
  paint();
}

// ── Search ─────────────────────────────────────────
function setupSearch() {
  const input = document.getElementById('sf-search');
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchTerms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      renderSF();
    }, 120);
  });
  input.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { input.value = ''; input.dispatchEvent(new Event('input')); input.blur(); }
  });
  // "/" jumps to search from anywhere (unless you're already typing)
  document.addEventListener('keydown', ev => {
    if (ev.key !== '/' || ev.metaKey || ev.ctrlKey) return;
    if (ev.target.closest('input, textarea, [contenteditable]')) return;
    ev.preventDefault();
    input.focus();
  });
}

// ── Filters ────────────────────────────────────────
function setFilter(section, value) {
  filters[section] = value;
  document.querySelectorAll(`#${section}-filter .sfilt-btn`).forEach(b => {
    const on = b.dataset.filter === value;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  if (section === 'sf') {
    renderSF();
    // If the list's start is scrolled out of view, bring it back so results start from today
    const headerH = document.querySelector('.site-header').offsetHeight;
    const top = document.getElementById('sf-section').getBoundingClientRect().top - headerH;
    if (top < 0) window.scrollTo({ top: window.scrollY + top, behavior: 'smooth' });
  }
}

function setupFilters() {
  ['sf'].forEach(section => {
    document.querySelectorAll(`#${section}-filter .sfilt-btn`).forEach(btn => {
      btn.addEventListener('click', () => setFilter(section, btn.dataset.filter));
      // Touch screens have no hover, so flash the label briefly after a tap
      btn.addEventListener('pointerup', ev => {
        if (ev.pointerType === 'mouse') return;
        document.querySelectorAll('.sfilt-btn.show-tip').forEach(b => b.classList.remove('show-tip'));
        btn.classList.add('show-tip');
        clearTimeout(btn._tipTimer);
        btn._tipTimer = setTimeout(() => btn.classList.remove('show-tip'), 1400);
      });
    });
  });
}

// ── Init ───────────────────────────────────────────
async function loadEvents() {
  try {
    const res = await fetch('data/sf-events.json');
    if (res.ok) _events = await res.json();
  } catch (e) {
    console.warn('Could not load SF events', e);
  }
}

async function init() {
  setupThemeToggle();
  setupFilters();
  setupPriceFilter();
  setupSearch();
  await loadEvents();
  renderSF();
  setupDateNav();
}

document.addEventListener('DOMContentLoaded', init);
