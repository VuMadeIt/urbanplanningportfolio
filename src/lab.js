import './styles/lab.css';

/**
 * The test site: the real page with a panel of things to try. Every choice is one attribute on <html>
 * (data-lab-*), styled in lab.css, so what looks good here can be moved into tokens.css as it is.
 */
const KNOBS = [
  ['header', 'Station header', [['short', '3D station'], ['tall', 'Full screen'], ['plain', 'Just the name']]],
  ['order', 'Home page starts with', [['work', 'Experience'], ['person', 'Who he is'], ['proof', 'Results']]],
  ['line', 'Experience and conferences', [['table', 'List'], ['line', 'Line'], ['train', 'Line + train'], ['cards', 'Cards']]],
  ['layout', 'Section headings', [['side', 'On the left'], ['top', 'On top'], ['centre', 'Centred']]],
  ['type', 'Headline style', [['light', 'Light'], ['calm', 'Bold'], ['signage', 'Signage']]],
  ['page', 'Page colour', [['warm', 'Warm'], ['white', 'White'], ['night', 'Night']]],
  ['accent', 'Accent', [['ink', 'Black'], ['station', 'Per station'], ['red', 'TTC red']]],
  ['nav', 'Navigation bar', [['text', 'Plain'], ['line', 'Line map'], ['float', 'Floating']]],
  ['corners', 'Corners', [['soft', 'Soft'], ['square', 'Square'], ['round', 'Round']]],
  ['space', 'Spacing', [['normal', 'Normal'], ['tight', 'Tight'], ['airy', 'Airy']]],
];
const LIVE = Object.fromEntries(KNOBS.map(([k, , o]) => [k, o[0][0]]));
const BOLD = { type: 'calm', page: 'white', accent: 'station' };
const LOOKS = [
  ['Main site', 'Gallery look, recruiter layout', {}],
  ['Before', 'The site as it was', { ...BOLD, header: 'tall', order: 'person', line: 'line', nav: 'line' }],
  ['Signage', 'Big capitals, square, loud', { type: 'signage', page: 'white', header: 'tall', order: 'person', nav: 'line', corners: 'square', layout: 'top', line: 'train' }],
  ['Gallery', 'Quiet, warm, lots of air', { header: 'tall', order: 'person', line: 'line', space: 'airy' }],
  ['Recruiter', 'Everything in one minute', { ...BOLD, space: 'tight' }],
  ['Night ride', 'The page stays underground', { ...BOLD, page: 'night', header: 'tall', order: 'person', nav: 'float', corners: 'round', line: 'train' }],
];
const KEY = 'lv-lab';

export function openLab({ refresh }) {
  const html = document.documentElement;
  const home = document.getElementById('home');
  let state = { ...LIVE, ...read() };
  let settle;

  const el = document.createElement('aside');
  el.className = 'lab';
  el.setAttribute('aria-label', 'Test site controls');
  el.setAttribute('data-lenis-prevent', '');
  el.innerHTML = `
    <button class="lab-tab" type="button" aria-expanded="false"><span class="bullet" aria-hidden="true">?</span>Try styles</button>
    <div class="lab-panel" hidden>
      <header><strong>Test site</strong><button type="button" data-lab-close aria-label="Close the panel"><svg class="i"><use href="#i-x"/></svg></button></header>
      <div class="lab-scroll">
        <fieldset class="lab-looks"><legend>Start from a look</legend>${LOOKS.map(([n, d], i) => `<button type="button" data-look="${i}"><b>${n}</b><small>${d}</small></button>`).join('')}</fieldset>
        ${KNOBS.map(([k, label, opts]) => `<fieldset data-knob="${k}"><legend>${label}</legend><div class="lab-seg">${opts.map(([v, n]) => `<label><input type="radio" name="lab-${k}" value="${v}"><span>${n}</span></label>`).join('')}</div></fieldset>`).join('')}
      </div>
      <footer><button type="button" data-lab-hold>Hold to see main site</button><button type="button" data-lab-shuffle>Surprise me</button><button type="button" data-lab-copy>Copy choices</button></footer>
    </div>`;
  document.body.append(el);
  const tab = el.querySelector('.lab-tab'), panel = el.querySelector('.lab-panel');

  function read() {
    const q = new URLSearchParams(location.search).get('look');
    try { return q ? JSON.parse(q) : JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }
  /** Put a set of choices on the page */
  function wear(s) {
    // keep your place: the section you are reading stays where it is while the page changes around it
    const mark = [...document.querySelectorAll('.station.is-current :is(.sec, .case)')].find((x) => x.getBoundingClientRect().bottom > 120);
    const before = mark?.getBoundingClientRect().top;
    KNOBS.forEach(([k]) => { html.dataset[`lab${k[0].toUpperCase()}${k.slice(1)}`] = s[k]; });
    const parts = { person: ['about-liam', 'proof', 'experience', 'conferences'], proof: ['proof', 'about-liam', 'experience', 'conferences'], work: ['experience', 'about-liam', 'proof', 'conferences'] }[s.order];
    const end = document.getElementById('education');
    parts.forEach((id) => home.insertBefore(document.getElementById(id), end));
    if (mark && window.scrollY > innerHeight * 0.6) window.scrollBy({ top: mark.getBoundingClientRect().top - before, behavior: 'instant' });
    clearTimeout(settle);
    settle = setTimeout(() => { window.dispatchEvent(new Event('resize')); refresh(); }, 60);
  }
  function show() {
    wear(state);
    KNOBS.forEach(([k]) => { el.querySelector(`[name="lab-${k}"][value="${state[k]}"]`).checked = true; });
    el.querySelectorAll('[data-look]').forEach((b) => {
      const look = { ...LIVE, ...LOOKS[b.dataset.look][2] };
      b.setAttribute('aria-pressed', String(KNOBS.every(([k]) => look[k] === state[k])));
    });
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private window */ }
  }
  const set = (next) => { state = { ...state, ...next }; show(); };

  const toggle = (open) => { panel.hidden = !open; tab.hidden = open; html.classList.toggle('lab-open', open); window.dispatchEvent(new Event('resize')); setTimeout(refresh, 80); tab.setAttribute('aria-expanded', String(open)); (open ? panel.querySelector('button') : tab).focus({ preventScroll: true }); };
  tab.addEventListener('click', () => toggle(true));
  el.querySelector('[data-lab-close]').addEventListener('click', () => toggle(false));
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); } });
  el.addEventListener('change', (e) => { if (e.target.name) set({ [e.target.name.slice(4)]: e.target.value }); });
  el.addEventListener('click', (e) => {
    const look = e.target.closest('[data-look]');
    if (look) set({ ...LIVE, ...LOOKS[look.dataset.look][2] });
    if (e.target.closest('[data-lab-shuffle]')) set(Object.fromEntries(KNOBS.map(([k, , o]) => [k, o[Math.floor(Math.random() * o.length)][0]])));
    const copy = e.target.closest('[data-lab-copy]');
    if (copy) {
      const text = `Liam Vu site, my choices:\n${KNOBS.map(([k, label, o]) => `${label}: ${o.find(([v]) => v === state[k])[1]}`).join('\n')}`;
      navigator.clipboard.writeText(text).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Could not copy'; });
      setTimeout(() => { copy.textContent = 'Copy choices'; }, 1600);
    }
  });
  // hold to compare with the main site
  const hold = el.querySelector('[data-lab-hold]');
  const down = (e) => { if (e.type === 'keydown' && ![' ', 'Enter'].includes(e.key)) return; e.preventDefault(); wear(LIVE); hold.classList.add('is-held'); };
  const up = () => { if (hold.classList.contains('is-held')) { hold.classList.remove('is-held'); wear(state); } };
  hold.addEventListener('pointerdown', down); hold.addEventListener('keydown', down);
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); hold.addEventListener('keyup', up); hold.addEventListener('blur', up);

  show();
  if (innerWidth > 900 && !html.classList.contains('is-intro')) toggle(true);
}
