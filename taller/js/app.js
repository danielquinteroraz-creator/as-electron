import * as store from './store.js';
import {esc} from './emails.js';
import {roles} from './seed.js';
import {brand, page} from './ui/common.js';
import {reception} from './ui/reception.js';
import {orderView} from './ui/order.js';
import {ordersView, dashboard, outbox} from './ui/lists.js';
import {accountView, loginView, usersView} from './ui/accounts.js';

const main=document.querySelector('main');
const header=document.querySelector('#header');
const dialog=document.querySelector('#dialog');
const announcement=document.querySelector('#toast');
const route=()=>location.hash.slice(1).split('?')[0].split('/').filter(Boolean);
const params=()=>new URLSearchParams(location.hash.split('?')[1]);
const home=user=>user.role==='Jefe'?'panel':user.role==='Técnico'?'cola':'ordenes';
const navItems=[
  ['panel','Panel',['Jefe']], ['ordenes','Órdenes',roles], ['recepcion','Nueva orden',['Recepción','Jefe']],
  ['cola','Cola',['Técnico','Jefe']], ['custodia','Custodia',['Recepción','Jefe']],
  ['salida','Bandeja de salida',['Recepción','Jefe']], ['usuarios','Usuarios',['Jefe']], ['mi-cuenta','Mi cuenta',roles]
];
let toastTimer, revision=0, sessionId='', running=false;

function toast(message,error=false) {
  clearTimeout(toastTimer);
  announcement.textContent=message;
  announcement.classList.toggle('error',error);
  announcement.classList.add('visible');
  toastTimer=setTimeout(()=>announcement.classList.remove('visible'),error?7500:4700);
}
function openDialog(title,content) {
  const opener=document.activeElement;
  dialog.innerHTML=`<div class="dialog-title"><h2 id="dialog-title">${esc(title)}</h2><form method="dialog"><button autofocus>Cerrar</button></form></div>${content}`;
  dialog.addEventListener('close',()=>{if(opener?.isConnected) opener.focus();else main.focus();},{once:true});
  dialog.showModal();
  return dialog;
}
async function run(action,button) {
  if (button?.disabled) return;
  if (button) button.disabled=true;
  try {await action();}
  catch(error) {toast(error.message,true);}
  finally {if (button) button.disabled=false;}
}
async function enter(user,force=false) {
  if (dialog.open) dialog.close();
  history.replaceState(null,'','#/'+(force || user.mustChangePassword?'mi-cuenta':home(user)));
  await render(true);
}
async function exit(expired=false) {
  await store.logout();
  if (dialog.open) dialog.close();
  history.replaceState(null,'',location.pathname+location.search);
  if (expired) toast('Tu sesión terminó. Inicia sesión nuevamente.');
  await render(true);
}
function setupHeader(user,segment) {
  if (!user) {header.innerHTML='';return;}
  const forced=user.mustChangePassword;
  header.innerHTML=`<div class="header-top"><div class="wrap toolbar${forced?' account-only':''}">
    <a href="#/${forced?'mi-cuenta':home(user)}" class="brand" aria-label="AS Electrón Taller, inicio">${brand}</a>
    ${forced?'':`<form id="global-search" role="search"><label for="search" class="sr-only">Búsqueda global</label>
      <input type="search" id="search" name="q" placeholder="Orden, cliente, serie…" value="${esc(params().get('q') || '')}" required><kbd aria-hidden="true">/</kbd><button type="submit" aria-label="Buscar">Buscar</button></form>`}
    <div class="identity"><a href="#/mi-cuenta" aria-label="Mi cuenta, ${esc(user.name)}"${segment==='mi-cuenta'?' aria-current="page"':''}>${esc(user.name)}</a><small>${esc(user.role)} · ${esc(user.site)}</small></div>
    <button type="button" id="logout">Cerrar sesión</button>
    </div></div>
    ${forced?'':`<nav aria-label="Navegación de Taller"><div class="wrap navigation">${navItems.filter(item=>item[0]!=='mi-cuenta' && item[2].includes(user.role)).map(([path,label])=>
      `<a href="#/${path}"${segment===path?' aria-current="page"':''}>${label}</a>`).join('')}</div></nav>`}`;
  header.querySelector('#logout').addEventListener('click',event=>run(()=>exit(),event.currentTarget));
  header.querySelector('#global-search')?.addEventListener('submit',event=>{
    event.preventDefault();
    const value=header.querySelector('#search').value.trim();
    if (value) location.hash='/ordenes?q='+encodeURIComponent(value);
  });
}
async function render(focus=false, preserveHeader=false) {
  const version=++revision;
  const user=await store.session();
  if (version!==revision) return;
  sessionId=user?.id || '';
  let [segment,id]=route();
  if (user?.mustChangePassword && segment!=='mi-cuenta') {
    segment='mi-cuenta';
    history.replaceState(null,'','#/mi-cuenta');
  }
  const query=params();
  if (user && !segment) {location.hash='/'+home(user);return;}
  const screen=document.createElement('div');
  const ctx={user,toast,run,enter,dialog:openDialog,refresh:()=>render(false,true)};
  if (!preserveHeader || !user) setupHeader(user,segment);
  try {
    if (!user) await loginView(screen,ctx);
    else {
      const nav=navItems.find(item=>item[0]===segment);
      if (!nav) throw new Error('La página solicitada no existe.');
      if (!nav[2].includes(user.role)) throw new Error('Tu rol no tiene acceso a esta sección.');
      switch (segment) {
        case 'panel': await dashboard(screen,ctx); break;
        case 'ordenes': if (id) await orderView(screen,ctx,id); else await ordersView(screen,ctx,segment,query); break;
        case 'cola': case 'custodia': await ordersView(screen,ctx,segment,query); break;
        case 'recepcion': reception(screen,ctx); break;
        case 'salida': await outbox(screen,ctx,query); break;
        case 'usuarios': await usersView(screen,ctx); break;
        case 'mi-cuenta': accountView(screen,ctx); break;
      }
    }
  } catch(error) {
    screen.innerHTML=page('Página no disponible',esc(error.message),`<a class="button" href="#/${user?home(user):''}">Volver al inicio</a>`);
    toast(error.message,true);
  }
  if (version!==revision) return;
  const restore=main.contains(document.activeElement);
  main.replaceChildren(screen);
  if (focus || restore) (screen.querySelector('#login-username') || main).focus({preventScroll:!focus});
  if (focus) window.scrollTo(0,0);
  document.title=(screen.querySelector('h1')?.textContent || 'Taller')+' · AS Electrón';
}
function notifySync() {
  if (main.querySelector('#sync')) return;
  const line=document.createElement('div');
  line.id='sync';
  line.className='sync';
  line.innerHTML='<span>Hay cambios guardados en otra pestaña.</span> <button type="button">Actualizar vista</button>';
  line.querySelector('button').addEventListener('click',()=>run(()=>{
    if ((route()[0]==='recepcion' || route()[1]) && main.querySelector('form') && !window.confirm('¿Actualizar la vista? Se perderán los cambios sin guardar.')) return;
    return render(false,true);
  }));
  main.prepend(line);
}
window.addEventListener('hashchange',()=>run(()=>render(true)));
for (const eventName of ['pointerdown','keydown','input','wheel','touchmove']) {
  document.addEventListener(eventName,event=>{if (event.isTrusted && sessionId) store.recordActivity();},{passive:true});
}
document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();main.focus();});
document.addEventListener('keydown',event=>{
  if (event.key==='/' && !event.altKey && !event.ctrlKey && !event.metaKey && !dialog.open &&
    !event.target.closest?.('input, textarea, select, [contenteditable]')) {
    const search=header.querySelector('#search');
    if (search) {event.preventDefault();search.focus();}
  }
});
document.querySelector('#reset').addEventListener('click',event=>run(async ()=>{
  if (!window.confirm('¿Restablecer los datos de prueba? Se borrarán los cambios de este navegador.')) return;
  await store.reset();
  if (dialog.open) dialog.close();
  history.replaceState(null,'',location.pathname+location.search);
  await render(true);
  toast('Datos de prueba restablecidos.');
},event.currentTarget));

try {
  await store.init();
  await render();
  store.subscribe(()=>run(async ()=>{
    const user=await store.session();
    if (!user) {
      if (sessionId) await exit(true);
    } else if (['salida','cola','custodia','ordenes'].includes(route()[0]) && !route()[1] && !dialog.open && !main.contains(document.activeElement)) {
      await render(false,true);
    } else notifySync();
  }));
  setInterval(async ()=>{
    if (running || !sessionId) return;
    running=true;
    try {
      const user=await store.session();
      if (!user) await exit(true);
      else if (!user.mustChangePassword && await store.processEmails() && route()[0]==='salida' && !dialog.open) await render(false,true);
    } catch(error) {toast(error.message,true);}
    finally {running=false;}
  },1200);
} catch(error) {
  main.innerHTML=page('Taller no pudo iniciar',esc(error.message));
  toast(error.message,true);
}

