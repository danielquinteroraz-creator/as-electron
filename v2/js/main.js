const select = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const menu = select('#menu');
const contact = select('#contacto');
const menuToggle = select('.menu-toggle');
const workspace = select('.workspace');
const bar = select('.workspace-bar');
const panelStack = select('.panels');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function tabsFor(list, orientation) {
  const tabs = all('a[href^="#"]', list);
  const panels = tabs.map(tab => document.getElementById(tab.hash.slice(1)));
  list.setAttribute('role', 'tablist');
  if (orientation === 'vertical') list.setAttribute('aria-orientation', orientation);
  tabs.forEach((tab, index) => {
    tab.id ||= `tab-${panels[index].id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[index].id);
    panels[index].setAttribute('role', 'tabpanel');
    panels[index].setAttribute('aria-labelledby', tab.id);
    panels[index].tabIndex = 0;
  });

  let current = -1;
  function rove(index, focus = false) {
    tabs.forEach((tab, i) => { tab.tabIndex = i === index ? 0 : -1; });
    const tab = tabs[index];
    if (focus) tab.focus({preventScroll: true});
    if (index === 0 && !list.scrollLeft) return;
    if (list.scrollWidth > list.clientWidth) {
      const viewport = list.getBoundingClientRect();
      const bounds = tab.getBoundingClientRect();
      if (bounds.left < viewport.left) list.scrollLeft += bounds.left - viewport.left;
      if (bounds.right > viewport.right) list.scrollLeft += bounds.right - viewport.right;
    }
  }

  list.addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    const vertical = list.getAttribute('aria-orientation') === 'vertical';
    const previous = vertical ? 'ArrowUp' : 'ArrowLeft';
    const next = vertical ? 'ArrowDown' : 'ArrowRight';
    let destination;
    if (event.key === previous) destination = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === next) destination = (index + 1) % tabs.length;
    else if (event.key === 'Home') destination = 0;
    else if (event.key === 'End') destination = tabs.length - 1;
    else if (event.key === ' ') {
      event.preventDefault();
      tabs[index].click();
      return;
    } else return;
    event.preventDefault();
    rove(destination, true);
  });
  list.addEventListener('focusout', event => {
    if (current >= 0 && !list.contains(event.relatedTarget)) rove(current);
  });

  return {
    list, tabs, panels,
    get selected() { return current; },
    open(index, {focus = false, fade = false} = {}) {
      const changed = current !== index;
      current = index;
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        panels[i].hidden = i !== index;
        if (changed) panels[i].classList.toggle('tab-enter', i === index && fade);
      });
      rove(index, focus);
    }
  };
}

const primary = tabsFor(select('.workspace-tabs'));
const branches = tabsFor(select('.location-nav'), 'vertical');
const branchLayout = matchMedia('(max-width: 1050px)');
function orientBranches() {
  branches.list.setAttribute('aria-orientation', branchLayout.matches ? 'horizontal' : 'vertical');
}
orientBranches();
branchLayout.addEventListener('change', orientBranches);

const first = primary.panels[0].id;
const locationIndex = primary.panels.findIndex(panel => panel.id === 'sedes');
const navLinks = all('.header nav a');
const panelStatus = select('#active-panel');

function workspaceTop() {
  return workspace.getBoundingClientRect().top + scrollY;
}

function scrollToWorkspace() {
  const top = workspaceTop() - select('.header').offsetHeight;
  scrollTo({top, behavior: 'instant'});
}

function openPanel(id, {scroll = false, focus = false, fade = false} = {}) {
  const branch = branches.panels.findIndex(panel => panel.id === id);
  const index = branch < 0 ? primary.panels.findIndex(panel => panel.id === id) : locationIndex;
  if (index < 0) return false;

  if (!scroll && primary.selected >= 0 && index !== primary.selected &&
      bar.getBoundingClientRect().top <= select('.header').offsetHeight) {
    // Keep the current scroll position while a shorter panel replaces a tall one.
    const footerHeight = select('.site-footer').offsetHeight;
    const bottom = innerHeight - panelStack.getBoundingClientRect().top - footerHeight;
    panelStack.style.setProperty('--keep-height', `${Math.max(0, bottom)}px`);
  }
  primary.open(index, {focus: focus && branch < 0, fade: fade && index !== primary.selected});
  if (index === locationIndex) {
    const next = branch < 0 ? 0 : branch;
    branches.open(next, {focus: focus && branch >= 0, fade: fade && branch >= 0});
    const frame = select('iframe[data-src]', branches.panels[next]);
    if (!frame.hasAttribute('src')) frame.src = frame.dataset.src;
    frame.hidden = false;
  }

  panelStatus.textContent = `Panel activo · 0${index + 1}/0${primary.tabs.length}`;
  for (const link of navLinks) {
    if (link.hash === primary.tabs[index].hash) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }

  if (scroll) {
    scrollToWorkspace();
    panelStack.style.removeProperty('--keep-height');
  }
  return true;
}

branches.open(0);
const landing = location.hash.slice(1);
const initial = openPanel(landing);
if (!initial) openPanel(first);
workspace.classList.add('tabs-ready');
select('.workspace-status').hidden = false;

if (initial) {
  // Prevent the browser's initial fragment positioning from landing below the tabs.
  scrollToWorkspace();
  window.addEventListener('load', () => {
    if (location.hash === `#${landing}` && Math.abs(scrollY - workspaceTop()) < innerHeight) {
      scrollToWorkspace();
    }
  }, {once: true});
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const id = link.hash.slice(1);
  if (link.hasAttribute('data-contact')) {
    event.preventDefault();
    showDialog(contact);
    return;
  }
  const inTabs = primary.list.contains(link) || branches.list.contains(link);
  const inMenu = menu.contains(link);
  if (inMenu) menu.close();
  if (!openPanel(id, {scroll: !inTabs, focus: !inTabs, fade: true})) return;
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id) openPanel(id, {scroll: true});
  else {
    openPanel(first);
    scrollTo(0, 0);
  }
});
window.addEventListener('scroll', () => {
  if (panelStack.style.getPropertyValue('--keep-height') && scrollY <= workspaceTop()) {
    panelStack.style.removeProperty('--keep-height');
  }
}, {passive: true});

function showDialog(dialog) {
  dialog.showModal();
  document.body.classList.add('dialog-open');
}
for (const dialog of [contact, menu]) {
  select('[data-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!select('dialog[open]')) document.body.classList.remove('dialog-open');
    if (dialog === menu) menuToggle.setAttribute('aria-expanded', 'false');
  });
}
menuToggle.hidden = false;
menuToggle.addEventListener('click', () => {
  showDialog(menu);
  menuToggle.setAttribute('aria-expanded', 'true');
});

const clock = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const badges = all('.status');
const statusDots = all('[data-live-dot]');
const summaries = all('[data-summary-status]');

function updateHours() {
  const parts = Object.fromEntries(clock.formatToParts().map(({type, value}) => [type, value]));
  const day = weekdays.indexOf(parts.weekday);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const saturday = day === 6;
  const start = saturday ? 540 : 480;
  const end = saturday ? 780 : 1020;
  const open = day > 0 && minutes >= start && minutes < end;
  let next = 'el lunes a las 8:00 am';
  if (day > 0 && minutes < start) next = saturday ? 'hoy a las 9:00 am' : 'hoy a las 8:00 am';
  else if (day === 5) next = 'el sábado a las 9:00 am';
  else if (day > 0 && !saturday) next = 'mañana a las 8:00 am';
  for (const badge of badges) {
    badge.hidden = false;
    badge.textContent = open ? 'Abierto ahora' : `Cerrado · abre ${next}`;
    badge.classList.toggle('open', open);
  }
  statusDots.forEach(dot => dot.classList.toggle('open', open));
  summaries.forEach(summary => { summary.textContent = open ? 'Abierto ahora' : 'Cerrado'; });
}
updateHours();
setInterval(updateHours, 30000);

for (const button of all('.copy')) {
  button.hidden = false;
  const label = select('span', button);
  const status = select('[role="status"]', button.parentElement);
  let timer;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.address);
      label.textContent = 'Copiado';
      status.textContent = 'Dirección copiada';
    } catch {
      label.textContent = 'No se pudo copiar';
      status.textContent = 'Puedes seleccionar y copiar la dirección.';
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      label.textContent = 'Copiar dirección';
      status.textContent = '';
    }, 2200);
  });
}

performance.mark('as-electron-interactive');

const hero = select('.hero');
const tvView = select('.hero-tv');
let tv;
let loading = false;
let scheduled = false;
let visible = false;

function whenIdle(callback) {
  requestAnimationFrame(() => {
    if ('requestIdleCallback' in window) requestIdleCallback(callback);
    else setTimeout(callback, 1);
  });
}

function syncTV() {
  const shouldPlay = visible && !document.hidden && !reducedMotion.matches;
  tv?.setActive(shouldPlay);
  if (!shouldPlay || tv || loading || scheduled) return;
  scheduled = true;
  whenIdle(async () => {
    scheduled = false;
    if (!visible || document.hidden || reducedMotion.matches || tv || loading) return;
    loading = true;
    try {
      const {mountTV} = await import('./tv.js');
      // Fetch and evaluate first, then let the browser choose an idle slot for GPU setup.
      whenIdle(() => {
        loading = false;
        if (!visible || document.hidden || reducedMotion.matches || tv) return;
        try {
          tv = mountTV(tvView);
          tv?.setActive(true);
          if (!tv) loading = true; // Keep the CSS TV after an unavailable context.
        } catch {
          loading = true;
        }
      });
    } catch {
      // The CSS TV is already present if the module cannot load.
    }
  });
}

const heroObserver = new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  syncTV();
});
heroObserver.observe(hero);
document.addEventListener('visibilitychange', syncTV);
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches && tv) {
    tv.dispose();
    tv = undefined;
  }
  syncTV();
});
