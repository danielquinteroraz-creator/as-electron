const {gsap, ScrollTrigger, SplitText, Lenis} = window;
const select = (query, root = document) => root.querySelector(query);
const all = (query, root = document) => Array.from(root.querySelectorAll(query));
const header = select('.header');
const contact = select('#contacto');
const menu = select('#menu');
const menuToggle = select('.menu-toggle');
const hero = select('.hero');
const story = select('.story');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function showDialog(dialog) {
  dialog.showModal();
  document.body.style.overflow = 'hidden';
}
for (const dialog of [contact, menu]) {
  select('[data-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = '';
    if (dialog === menu) menuToggle.setAttribute('aria-expanded', 'false');
  });
}
menuToggle.hidden = false;
menuToggle.addEventListener('click', () => {
  showDialog(menu);
  menuToggle.setAttribute('aria-expanded', 'true');
});
all('a[href^="#"]', menu).forEach(link => link.addEventListener('click', () => menu.close()));
all('[data-contact]').forEach(link => link.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showDialog(contact);
}));

const clock = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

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
  for (const badge of all('.status')) {
    badge.hidden = false;
    badge.textContent = open ? 'Abierto ahora' : `Cerrado · abre ${next}`;
    badge.classList.toggle('open', open);
  }
}
updateHours();
setInterval(updateHours, 15000);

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

const locationLinks = all('.location-nav a');
const locations = all('.location');
function syncScroll() {
  header.classList.toggle('compact', scrollY > 35);
  const active = locations.findLastIndex(location => location.getBoundingClientRect().top <= 155);
  locationLinks.forEach((link, index) => {
    if (index === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', syncScroll, {passive: true});
syncScroll();

function intro() {
  if (!gsap || reduced.matches || location.hash) return true;
  try {
    if (sessionStorage.getItem('as-intro')) return true;
    sessionStorage.setItem('as-intro', '1');
  } catch {
    // The intro still works when browser storage is unavailable.
  }
  const overlay = select('.intro');
  overlay.hidden = false;
  const skip = select('button', overlay);
  let powered = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = powered = true;
    overlay.hidden = true;
    document.removeEventListener('keydown', onKey);
  };
  const onKey = event => {
    if (event.key === 'Escape' || event.key === 'Tab') finish();
  };
  skip.addEventListener('click', finish, {once: true});
  document.addEventListener('keydown', onKey);
  for (const path of all('path', overlay)) {
    const length = path.getTotalLength();
    gsap.fromTo(path, {strokeDasharray: length, strokeDashoffset: length}, {strokeDashoffset: 0, duration: 0.8});
  }
  setTimeout(() => { powered = true; }, 620);
  gsap.to(overlay, {opacity: 0, duration: 0.32, delay: 0.85, onComplete: finish});
  setTimeout(finish, 1500);
  return () => powered;
}

const powerState = intro();
const powerOn = typeof powerState === 'function' ? powerState : () => powerState;

if (gsap && ScrollTrigger && SplitText) {
  gsap.registerPlugin(ScrollTrigger, SplitText);
  const motion = gsap.matchMedia();

  motion.add('(prefers-reduced-motion: no-preference)', () => {
    const lenis = Lenis && new Lenis({anchors: false});
    const tick = time => lenis?.raf(time * 1000);
    if (lenis) {
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(tick);
    }
    // The visual is pinned by sticky positioning. The trigger scrubs the model
    // over the same range, leaving all four articles in the document flow.
    const state = {progress: 0};
    gsap.to(state, {
      progress: 1, ease: 'none',
      scrollTrigger: {trigger: story, start: 'top top', end: 'bottom bottom', scrub: 0.48}
    });
    let disposeTV;
    let cancelled = false;
    import('./tv.js').then(({mountTV}) => {
      if (!cancelled) disposeTV = mountTV({hero, story, progress: () => state.progress, powerOn});
    }).catch(() => {
      // The embedded CSS illustration is already visible if the module cannot load.
    });

    const splits = all('.step h2').map(heading => SplitText.create(heading, {
      type: 'lines', mask: 'lines', autoSplit: true,
      onSplit: instance => gsap.from(instance.lines, {
        yPercent: 105, duration: 0.65, stagger: 0.08, ease: 'power3.out',
        scrollTrigger: {trigger: heading, start: 'top 91%', toggleActions: 'play none none reverse'}
      })
    }));

    for (const path of all('.hero-traces path')) {
      const length = path.getTotalLength();
      gsap.fromTo(path, {strokeDasharray: length, strokeDashoffset: length}, {
        strokeDashoffset: 0, duration: 1.35, delay: 0.4, ease: 'power2.out'
      });
    }
    for (const figure of all('.reveal-image')) {
      gsap.from(figure, {
        clipPath: 'inset(10% 0 18% 0)', duration: 0.95, ease: 'power3.out',
        scrollTrigger: {trigger: figure, start: 'top 87%', once: true}
      });
      gsap.fromTo(select('img', figure), {yPercent: -4, scale: 1.1}, {
        yPercent: 4, scale: 1.1, ease: 'none',
        scrollTrigger: {trigger: figure, start: 'top bottom', end: 'bottom top', scrub: true}
      });
    }
    for (const counter of all('[data-count]')) {
      const value = counter.dataset.count;
      const accessibleValue = document.createElement('span');
      accessibleValue.className = 'sr-only';
      accessibleValue.textContent = value;
      counter.replaceChildren(accessibleValue);
      const roll = gsap.timeline({
        scrollTrigger: {trigger: counter, start: 'top 94%', once: true}
      });
      [...value].forEach((number, index) => {
        const window = document.createElement('span');
        const strip = document.createElement('span');
        window.className = 'digit-window';
        window.setAttribute('aria-hidden', 'true');
        strip.className = 'digit-strip';
        for (let digit = 0; digit <= Number(number); digit++) {
          const row = document.createElement('span');
          row.textContent = digit;
          strip.append(row);
        }
        window.append(strip);
        counter.append(window);
        roll.to(strip, {
          yPercent: -100 * Number(number) / (Number(number) + 1),
          ease: 'power3.out', duration: 1.15
        }, index * 0.08);
      });
    }

    const marquee = select('.marquee-track');
    const setMarquee = gsap.quickSetter(marquee, 'xPercent');
    let offset = 0;
    let impulse = 0;
    let inView = false;
    const marqueeTrigger = ScrollTrigger.create({
      trigger: marquee, start: 'top bottom', end: 'bottom top',
      onToggle: trigger => { inView = trigger.isActive; },
      onUpdate: trigger => { impulse = gsap.utils.clamp(-4, 7, trigger.getVelocity() * 0.004); }
    });
    inView = marqueeTrigger.isActive;
    const marqueeTick = (_, delta) => {
      if (!inView) return;
      offset = gsap.utils.wrap(0, 50, offset + (0.8 + impulse) * Math.min(delta, 40) / 1000);
      impulse *= 0.94;
      setMarquee(-offset);
    };
    gsap.ticker.add(marqueeTick);

    return () => {
      cancelled = true;
      disposeTV?.();
      splits.forEach(split => split.revert());
      gsap.ticker.remove(marqueeTick);
      marquee.style.removeProperty('transform');
      gsap.ticker.remove(tick);
      lenis?.destroy();
      all('[data-count]').forEach(counter => { counter.textContent = counter.dataset.count; });
    };
  });

  motion.add('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)', () => {
    const cursor = select('.cursor');
    const cursorX = gsap.quickTo(cursor, 'x', {duration: 0.19});
    const cursorY = gsap.quickTo(cursor, 'y', {duration: 0.19});
    const buttons = all('.magnetic');
    let active;

    function reset() {
      if (!active) return;
      gsap.to([active, select('span', active)], {
        x: 0, y: 0, duration: 0.65, ease: 'elastic.out(1, 0.42)', overwrite: 'auto'
      });
      active = null;
    }

    function track(event) {
      if (event.pointerType === 'touch') return;
      const {clientX: x, clientY: y} = event;
      const dialog = select('dialog[open]');
      cursor.classList.toggle('visible', !dialog);
      cursor.classList.toggle('hot', Boolean(event.target.closest('a,button,iframe')));
      cursorX(x);
      cursorY(y);
      let closest;
      let distance = Infinity;
      for (const button of buttons) {
        if (dialog && !dialog.contains(button)) continue;
        const rect = button.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const dx = x - rect.left - rect.width / 2 - Number(gsap.getProperty(button, 'x'));
        const dy = y - rect.top - rect.height / 2 - Number(gsap.getProperty(button, 'y'));
        const relative = Math.hypot(dx / rect.width, dy / rect.height);
        if (relative < 1.15 && relative < distance) {
          closest = {button, dx, dy};
          distance = relative;
        }
      }
      if (!closest || active !== closest.button) reset();
      if (!closest) return;
      active = closest.button;
      gsap.to(active, {
        x: gsap.utils.clamp(-26, 26, closest.dx * 0.3), y: gsap.utils.clamp(-18, 18, closest.dy * 0.38),
        ease: 'power3.out', duration: 0.33, overwrite: 'auto'
      });
      gsap.to(select('span', active), {
        x: gsap.utils.clamp(-12, 12, closest.dx * 0.16), y: gsap.utils.clamp(-8, 8, closest.dy * 0.2),
        ease: 'power3.out', duration: 0.33, overwrite: 'auto'
      });
    }
    function leave() {
      reset();
      cursor.classList.remove('visible');
    }
    window.addEventListener('pointermove', track, {passive: true});
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      window.removeEventListener('pointermove', track);
      document.documentElement.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      leave();
      const animated = buttons.flatMap(button => [button, select('span', button)]);
      gsap.killTweensOf(animated);
      gsap.set(animated, {clearProps: 'transform'});
    };
  });
}
