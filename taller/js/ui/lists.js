import * as store from '../store.js';
import {roles} from '../seed.js';
import {esc, sites, statuses, READY, DELIVERED, DIAGNOSIS, REPAIR, APPROVAL, equipment, stamp, validEmail, emailHTML} from '../emails.js';
import {logo, page, chip, table, orderLink, empty, select, field, facts, bindForm} from './common.js';

const mono=value=>`<span class="mono">${esc(value || '—')}</span>`;
const orderQuery=state=>'#/ordenes?estado='+encodeURIComponent(state);

export async function ordersView(main,ctx,mode,params) {
  const queue=mode==='cola', custody=mode==='custodia';
  const office=ctx.user.role!=='Técnico';
  const site=params.get('sede') || '';
  const status=params.get('estado') || '';
  const query=params.get('q') || '';
  const orders=await store.listOrders({queue,custody,site,status,query});
  const title=queue?'Cola sin asignar':custody?'Inventario en custodia':query?'Resultados de búsqueda':ctx.user.role==='Técnico'?'Órdenes de taller':'Órdenes de servicio';
  main.innerHTML=page(title,queue?'Equipos pendientes de asignación técnica.':custody?'Equipos que aún permanecen físicamente en el taller.':query?'Coincidencias para “'+esc(query)+'”.':'Consulta el seguimiento de las órdenes del taller.',
    office && !custody && !queue ? '<a class="button primary" href="#/recepcion">Nueva orden</a>' : '')
    +`<div class="list-toolbar"><form id="filters" class="inline-form">
    ${select('Sede','sede',['Todas las sedes',...sites],site)}
    ${select('Estado','estado',['Todos los estados',...statuses],status)}
    </form><p class="count mono">${orders.length} ${orders.length===1?'orden':'órdenes'}</p></div>`
    +table(custody?['Orden','Cliente / equipo','Serie','Ubicación','Accesorios','Estado','Responsable','Días','Sede']
      : ['Orden','Cliente / equipo','Estado','Responsable','Sede','Recepción',...(queue && !office?['Acción']:[])],
    orders.map(order=>{
      const client=`<strong>${esc(order.client.name)}</strong><br><span class="muted">${esc(equipment(order))}</span>`;
      return custody ? [orderLink(order),client,mono(order.device.serial),esc(order.location),esc(order.device.accessories.join(', ') || 'Ninguno'),
        chip(order.status),esc(order.responsibleName),mono(store.daysInShop(order)),esc(order.site)]
        : [orderLink(order),client,chip(order.status),esc(order.responsibleName),esc(order.site),mono(stamp(order.receivedAt)),
          ...(queue&&!office?[`<button type="button" class="compact" data-claim="${order.id}">Tomar orden</button>`]:[])];
    }),queue?'La cola está al día. Las nuevas órdenes sin técnico aparecerán aquí.':undefined);
  main.querySelector('#filters').addEventListener('change',event=>{
    const values=new FormData(event.currentTarget);
    const next=new URLSearchParams();
    if (query) next.set('q',query);
    if (sites.includes(values.get('sede'))) next.set('sede',values.get('sede'));
    if (statuses.includes(values.get('estado'))) next.set('estado',values.get('estado'));
    location.hash='/'+mode+(next.size?'?'+next:'');
  });
  main.querySelectorAll('[data-claim]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    const order=orders.find(row=>row.id===button.dataset.claim);
    await store.claimOrder(order.id,order.version);
    ctx.toast('Orden asignada. Inicia el diagnóstico desde la ficha.');
    location.hash='/ordenes/'+order.id;
  },button)));
}

const duration=(from,to)=>{
  const minutes=Math.max(0,Math.floor((Date.parse(to)-Date.parse(from))/60000));
  const days=Math.floor(minutes/1440), hours=Math.floor(minutes%1440/60), remaining=minutes%60;
  return [days ? days+' d':'', hours ? hours+' h':'',remaining || !days && !hours ? remaining+' min':''].filter(Boolean).join(' ');
};
function trace(order) {
  let previous=null;
  const stages=order.history.filter(event=>event.kind==='status');
  return facts([['Cliente',esc(order.client.name)],['Equipo',esc(equipment(order))],['Serie',mono(order.device.serial)],['Responsable actual',esc(order.responsibleName)]])
    + table(['Etapa','Empleado','Fecha y hora','Desde etapa anterior'],stages.map(event=>{
      const label={[DIAGNOSIS]:'Diagnóstico',[REPAIR]:'Reparación',[DELIVERED]:'Entrega'}[event.status] || event.status;
      const row=[esc(label),esc(event.employee),mono(stamp(event.at)),previous ? mono(duration(previous,event.at)):'—'];
      previous=event.at;
      return row;
    }));
}
function shortList(orders, description, fallback) {
  if (!orders.length) return empty(fallback);
  return `<ul class="board-list">${orders.map(order=>`<li><div>${orderLink(order)} <strong>${esc(order.client.name)}</strong><small>${esc(equipment(order))}</small></div><span>${description(order)}</span></li>`).join('')}</ul>`;
}
export async function dashboard(main,ctx) {
  const {orders,users,delayedDays,failed}=await store.report();
  const active=orders.filter(order=>order.status!==DELIVERED);
  const unassigned=active.filter(order=>!order.responsible);
  const late=active.filter(order=>store.daysInShop(order)>delayedDays);
  const ready=active.filter(order=>order.status===READY);
  const approvals=active.filter(order=>order.status===APPROVAL || order.budgets.at(-1)?.state==='Pendiente');
  const techs=users.filter(user=>user.role==='Técnico');
  main.innerHTML=page('Panel del taller','Seguimiento de órdenes en Bogotá Sur, Bogotá Norte y Medellín.',
    '<div class="actions head-actions"><button type="button" id="csv">Exportar CSV</button><a class="button primary" href="#/recepcion">Nueva orden</a></div>')
    +`<section class="pipeline-section"><div class="section-title"><h2>Órdenes por estado</h2><span class="mono muted">${orders.length} órdenes</span></div>
    <ul class="pipeline">${statuses.map(state=>`<li><a href="${orderQuery(state)}">${chip(state)}<strong class="mono">${orders.filter(order=>order.status===state).length}</strong></a></li>`).join('')}</ul></section>
    <div class="board">
      <section class="board-section"><div class="section-title"><h2>Sin asignar <span class="mono subtally">${unassigned.length}</span></h2><a href="#/cola">Abrir cola</a></div>
        ${shortList(unassigned,order=>esc(order.site),'Todas las órdenes tienen responsable.')}</section>
      <section class="board-section"><div class="section-title"><h2>Carga por técnico</h2><span class="muted">Órdenes abiertas</span></div>
        <ul class="board-list">${techs.map(user=>`<li><div><strong>${esc(user.name)}</strong><small>${esc(user.site)}${user.active?'':' · Inactivo'}</small></div><strong class="mono">${active.filter(order=>order.responsible===user.id).length}</strong></li>`).join('')}</ul></section>
      <section class="board-section"><div class="section-title"><h2>En demora <span class="mono subtally">${late.length}</span></h2></div>
        <form id="threshold" class="inline-form">${field('Más de N días en taller','days',delayedDays,'type="number" min="1" max="365" required')}<button>Aplicar</button></form>
        ${shortList(late,order=>mono(store.daysInShop(order)+' días'),'Ninguna orden supera el umbral.')}</section>
      <section class="board-section"><div class="section-title"><h2>Pendientes de retiro <span class="mono subtally">${ready.length}</span></h2></div>
        ${shortList(ready,order=>esc(order.site),'No hay equipos listos pendientes de retiro.')}</section>
      <section class="board-section"><div class="section-title"><h2>Aprobaciones pendientes <span class="mono subtally">${approvals.length}</span></h2></div>
        ${shortList(approvals,order=>esc(order.site),'No hay aprobaciones pendientes.')}</section>
      <section class="board-section"><div class="section-title"><h2>Correos fallidos <span class="mono subtally">${failed.length}</span></h2><a href="#/salida?estado=Fallido">Abrir bandeja</a></div>
        ${failed.length ? `<ul class="board-list">${failed.slice(-5).reverse().map(mail=>`<li><div>${orderLink({id:mail.orderId})}<small>${esc(mail.subject)}</small></div></li>`).join('')}</ul>` : empty('No hay correos fallidos.')}</section>
    </div>
    <section class="board-section trace"><div class="section-title"><h2>Informe por orden</h2></div>
      <form id="trace-form" class="inline-form"><label>Orden, cliente o serie<input name="number" list="trace-orders" required placeholder="ASE-000113"></label><datalist id="trace-orders">${orders.map(order=>`<option value="${order.id}">${esc(order.client.name)} · ${esc(order.device.serial)}</option>`).join('')}</datalist><button>Consultar</button></form>
      <div id="trace-results" aria-live="polite"></div>
    </section>`;
  bindForm(main.querySelector('#threshold'),async data=>{await store.setDelayedDays(Number(data.get('days')));ctx.toast('Umbral actualizado.');await ctx.refresh();},ctx);
  bindForm(main.querySelector('#trace-form'),async data=>{
    const value=data.get('number').trim();
    const match=orders.find(order=>order.id.toLowerCase()===value.toLowerCase());
    const matches=match?[match]:await store.listOrders({query:value});
    main.querySelector('#trace-results').innerHTML=matches.length ? matches.map(order=>`<div class="trace-result"><h3>${orderLink(order)}</h3>${trace(order)}</div>`).join('') : empty('No encontramos una orden para esta consulta.');
  },ctx);
  main.querySelector('#csv').addEventListener('click',event=>ctx.run(async ()=>{
    const url=URL.createObjectURL(new Blob([await store.exportOrders()],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='as-electron-ordenes.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    ctx.toast('Listado de órdenes exportado.');
  },event.currentTarget));
}

export async function outbox(main,ctx,params) {
  const emails=await store.listEmails();
  const state=params.get('estado') || '';
  const states=['Pendiente','Aceptado','Fallido'];
  const visible=emails.filter(mail=>!state || mail.state===state);
  main.innerHTML=page('Bandeja de salida','Notificaciones simuladas de recepción y cambios de estado.')
    +`<div class="list-toolbar"><form id="mail-filters" class="inline-form">${select('Estado','state',['Todos los estados',...states],state)}</form>
      <p class="count mono">${visible.length} ${visible.length===1?'correo':'correos'}</p></div>`
    +table(['Destinatario','Asunto','Fecha y hora','Estado','Intentos','Acción'],visible.map(mail=>[
      validEmail(mail.recipient)?esc(mail.recipient):'<span class="muted">Falta correo válido</span>',
      `<button type="button" class="text-button" data-preview="${mail.id}">${esc(mail.subject)}</button>`,mono(stamp(mail.at)),
      `<span class="chip mail-${states.indexOf(mail.state)}">${esc(mail.state)}</span>`,mono(mail.attempts),
      mail.state==='Fallido'?`<button class="compact" type="button" data-retry="${mail.id}">Reintentar</button>`:'—'
    ]),'No hay correos para este estado.');
  main.querySelector('#mail-filters select').addEventListener('change',event=>{
    location.hash='/salida'+(states.includes(event.target.value)?'?estado='+encodeURIComponent(event.target.value):'');
  });
  main.querySelectorAll('[data-preview]').forEach(button=>button.addEventListener('click',()=>{
    const mail=emails.find(row=>row.id===button.dataset.preview);
    ctx.dialog('Vista previa del correo',`<p class="mail-meta"><strong>Para</strong> ${esc(mail.recipient || 'Sin destinatario')}
      · ${esc(mail.state)} · ${mail.attempts} intentos ${mail.lastAttempt?' · '+stamp(mail.lastAttempt):''}</p>
      <iframe title="Contenido del correo de ${esc(mail.orderId)}" sandbox srcdoc="${esc(emailHTML(mail,logo))}"></iframe>`);
  }));
  main.querySelectorAll('[data-retry]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    await store.retryEmail(button.dataset.retry);
    ctx.toast('Correo pendiente de reintento.');
    await ctx.refresh();
  },button)));
}

export async function usersView(main,ctx) {
  const users=await store.listUsers();
  main.innerHTML=page('Usuarios','Administra las cuentas de las tres sedes.')
    +`<details class="form-panel"><summary>Crear usuario</summary><form id="new-user" class="inline-form">
      ${field('Nombre completo','name','','required maxlength="120"')}${select('Rol','role',roles)}${select('Sede','site',sites)}
      <button class="primary">Crear cuenta</button></form></details>`
    +table(['Empleado','Rol','Sede','Estado','Acción'],users.map(user=>[
      `<strong>${esc(user.name)}</strong>`,esc(user.role),esc(user.site),
      `<span class="chip mail-${user.active?1:0}">${user.active?'Activo':'Inactivo'}</span>`,
      user.id===ctx.user.id?'Cuenta actual':`<button type="button" class="compact" data-toggle="${esc(user.id)}">${user.active?'Desactivar':'Reactivar'}</button>`
    ]));
  bindForm(main.querySelector('#new-user'),async data=>{await store.createUser(Object.fromEntries(data));ctx.toast('Cuenta creada.');await ctx.refresh();},ctx);
  main.querySelectorAll('[data-toggle]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    await store.toggleUser(button.dataset.toggle);
    ctx.toast('Estado de la cuenta actualizado.');
    await ctx.refresh();
  },button)));
}

