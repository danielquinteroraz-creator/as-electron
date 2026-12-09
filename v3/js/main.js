const tabList = document.querySelector('.tabs');
const tabs = Array.from(tabList.querySelectorAll('button'));
const locations = tabs.map((tab) => {
  const panel = document.getElementById(tab.getAttribute('aria-controls'));
  return { tab, panel, map: panel.querySelector('iframe') };
});

tabList.setAttribute('role', 'tablist');
tabList.setAttribute('aria-labelledby', 'titulo-sedes');
for (const { tab, panel, map } of locations) {
  tab.setAttribute('role', 'tab');
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', tab.id);
  panel.tabIndex = 0;
  map.hidden = false;
}

function selectLocation(selected) {
  for (const location of locations) {
    const active = location === selected;
    location.tab.setAttribute('aria-selected', String(active));
    location.tab.tabIndex = active ? 0 : -1;
    location.panel.hidden = !active;
    if (!active) location.map.removeAttribute('src');
  }
  if (!selected.map.hasAttribute('src')) selected.map.src = selected.map.dataset.src;
}

function locationFromHash() {
  return locations.find(({ panel }) => window.location.hash === '#' + panel.id);
}

function followHash() {
  const location = locationFromHash();
  if (!location) return;
  selectLocation(location);
  tabList.scrollIntoView({ block: 'start' });
}

function activateTab(location) {
  selectLocation(location);
  const hash = '#' + location.panel.id;
  if (window.location.hash !== hash) history.pushState(null, '', hash);
}

tabList.addEventListener('click', (event) => {
  const location = locations.find(({ tab }) => tab === event.target);
  if (location) activateTab(location);
});

tabList.addEventListener('keydown', (event) => {
  const current = tabs.indexOf(event.target);
  if (current < 0) return;
  const last = tabs.length - 1;
  const nextByKey = {
    ArrowLeft: (current + last) % tabs.length,
    ArrowRight: (current + 1) % tabs.length,
    Home: 0,
    End: last,
  };
  if (!Object.hasOwn(nextByKey, event.key)) return;
  event.preventDefault();
  const next = nextByKey[event.key];
  activateTab(locations[next]);
  tabs[next].focus();
});

selectLocation(locationFromHash() ?? locations[0]);
tabList.hidden = false;
window.addEventListener('hashchange', followHash);
if (locationFromHash()) requestAnimationFrame(followHash);

const bogotaTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  weekday: 'long',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

const openingLabels = document.querySelectorAll('.opening');
function updateOpeningHours() {
  const parts = Object.fromEntries(bogotaTime.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const open = parts.weekday === 'sábado'
    ? minutes >= 9 * 60 && minutes < 13 * 60
    : parts.weekday !== 'domingo' && minutes >= 8 * 60 && minutes < 17 * 60;

  for (const label of openingLabels) {
    label.textContent = open ? 'Abierto ahora' : 'Cerrado ahora';
    label.hidden = false;
  }
}
updateOpeningHours();
setInterval(updateOpeningHours, 15000);

for (const { panel } of locations) {
  const button = panel.querySelector('.copy');
  const address = panel.querySelector('.address');
  const status = panel.querySelector('.copy-status');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address.textContent.trim());
      status.textContent = 'Dirección copiada.';
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(address);
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Dirección seleccionada. Puedes copiarla manualmente.';
    }
  });
}
