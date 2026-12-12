import * as store from '../store.js';
import {esc, equipment, stamp, date, money, validEmail, RECEIVED, DIAGNOSIS, DELIVERED, CANCELED, UNREPAIRED} from '../emails.js';
import {page, chip, field, textarea, select, opts, checks, facts, bindForm, readPhotos, printReceipt} from './common.js';

const budgetTypes=['Mano de obra','Repuestos','Otros'];
const eventLabels={status:'Estado',assignment:'Asignación',technical:'Trabajo técnico',internal:'Nota interna',client:'Mensaje al cliente',email:'Correo',custody:'Recepción y custodia',budget:'Presupuesto'};
const button=(text,style='')=>`<button class="${style}">${text}</button>`;
const panel=(title,body)=>`<section class="order-panel"><h2>${title}</h2>${body}</section>`;
const detail=(title,body)=>`<details class="disclosure"><summary>${title}</summary><div class="disclosure-body">${body}</div></details>`;
const accessoriesText=items=>items.length ? esc(items.join(', ')) : 'Ninguno';

function timeline(order) {
  return `<ol class="timeline">${order.history.slice().reverse().map(item=>`<li class="event event-${item.kind}">
    <div class="event-top"><strong>${eventLabels[item.kind]}</strong><time datetime="${esc(item.at)}" class="mono">${stamp(item.at)}</time></div>
    <div class="event-who">${esc(item.employee)}</div>
    ${item.kind==='status' ? chip(item.status) : ''}
    <p class="preserve">${esc(item.text)}</p>
    ${item.technical ? facts([['Diagnóstico',esc(item.technical.diagnosis)],['Repuestos',esc(item.technical.parts)],['Resultado',esc(item.technical.result)],['Pruebas',item.technical.tested?'Verificadas':'Pendientes']]) : ''}
  </li>`).join('')}</ol>`;
}
function receipt(order,delivery) {
  const shared=facts([['Orden',esc(order.id)],['Sede',esc(order.site)],['Cliente',esc(order.client.name)],['Teléfono',esc(order.client.phone)],
    ['Equipo',esc(equipment(order))],['Serie',esc(order.device.serial)],['Accesorios al recibir',accessoriesText(order.device.accessories)]]);
  const delivered=order.delivery;
  printReceipt(delivery?'Comprobante de entrega':'Comprobante de recepción',shared+(delivery
    ? facts([['Entrega',stamp(delivered.at)],['Entregó',esc(order.history.findLast(item=>item.status===DELIVERED)?.employee)],['Retiró',esc(delivered.pickup)],['Documento',esc(delivered.document)],['Accesorios devueltos',accessoriesText(delivered.accessories)]])
    : facts([['Recepción',stamp(order.receivedAt)],['Recibió',esc(order.receiverName)],['Estado físico',esc(order.device.condition)],['Falla reportada',esc(order.fault)],['Observaciones',esc(order.observations)]])
      +'<p>Las condiciones físicas y los accesorios relacionados corresponden a lo observado al recibir el equipo. Conserva este comprobante para el retiro.</p>')
    +`<div class="signatures"><span>Firma AS Electrón</span><span>Firma de quien ${delivery?'retira':'entrega el equipo'}</span></div>`);
}
const budgetLine=(line={})=>`<div class="budget-line">${select('Concepto','type',budgetTypes,line.type)}
  ${field('Descripción','description',line.description,'required maxlength="150"')}
  ${field('Valor (COP)','amount',line.amount,'type="number" min="1" max="999999999" required')}
  <button type="button" data-remove>Quitar</button></div>`;
function budgets(order,canWork,office) {
  const budget=order.budgets.at(-1);
  const renderVersion=row=>`<p><strong>Versión ${row.version} · ${esc(row.state)}</strong><br><span class="muted">${stamp(row.createdAt)} · ${esc(row.createdByName || order.history.find(event=>event.kind==='budget' && event.text.includes('v'+row.version))?.employee || '—')}</span></p>
    <ul class="budget-items">${row.lines.map(line=>`<li><span>${esc(line.type)} · ${esc(line.description)}</span><strong class="mono">${money(line.amount)}</strong></li>`).join('')}</ul>
    <p class="budget-total">Total <strong class="mono">${money(row.lines.reduce((sum,line)=>sum+line.amount,0))}</strong></p>
    ${row.decidedAt ? `<p class="muted">${esc(row.channel)} · ${stamp(row.decidedAt)} · ${esc(row.decidedByName)}</p>` : ''}`;
  return (budget ? renderVersion(budget) : '<p class="muted">Esta orden aún no tiene presupuesto.</p>')
    + (budget?.state==='Pendiente' && office ? `<form id="budget-decision" class="inline-form">${select('Decisión','state',['Aprobado','Rechazado'])}${select('Canal','channel',['Teléfono','Correo','Presencial'])}${button('Registrar decisión')}</form>` : '')
    + (canWork ? detail(budget?'Editar y crear nueva versión':'Crear presupuesto',`<form id="budget-edit"><div id="budget-lines">${(budget?.lines || [{}]).map(budgetLine).join('')}</div>
        <p class="budget-total">Total <output class="mono" id="budget-preview" aria-live="polite"></output></p>
        <div class="actions"><button type="button" id="add-line">Agregar línea</button>${button('Guardar versión','primary')}</div></form>`) : '')
    + order.budgets.slice(0,-1).reverse().map(row=>detail('Versión anterior '+row.version+' · '+esc(row.state),renderVersion(row))).join('');
}

export async function orderView(main,ctx,id) {
  const order=await store.getOrder(id);
  const boss=ctx.user.role==='Jefe';
  const office=boss || ctx.user.role==='Recepción';
  const active=order.status!==DELIVERED;
  const canWork=active && (boss || ctx.user.role==='Técnico' && order.responsible===ctx.user.id);
  const canClaim=active && ctx.user.role==='Técnico' && !order.responsible;
  const next=store.transitions[order.status].filter(state=>state!==DELIVERED);
  const technicians=boss && active ? await store.listTechnicians() : [];
  const statusActions=canWork && next.length ? `<form id="status-form" class="inline-form">
    <label>Nuevo estado<select name="status">${opts([order.status,...next],order.status)}</select></label>
    <div id="status-reason" hidden>${field('Motivo','reason','','maxlength="500"')}</div>
    ${button('Guardar estado','primary')}</form>` : '';
  const technical=order.technical;
  main.innerHTML=`<a class="back-link" href="#/ordenes">Volver a órdenes</a>`
    + page(`<span class="mono">${esc(order.id)}</span>`,`${esc(order.client.name)} · ${esc(equipment(order))}`,`<div class="actions head-actions">${office ? '<button type="button" id="print-reception">Imprimir recepción</button>' : ''}
      ${office && order.delivery ? '<button type="button" id="print-delivery" class="primary">Imprimir entrega</button>' : ''}
      ${canClaim ? '<button type="button" id="claim" class="primary">Tomar orden</button>' : ''}</div>`)
    + `<div class="order-banner"><div>${chip(order.status)} <span class="muted">${active?'Bajo custodia':'Fuera de custodia'}</span></div>
      <span><strong>Responsable</strong> ${esc(order.responsibleName)}</span><span><strong>Sede</strong> ${esc(order.site)}</span></div>
      ${!validEmail(order.client.email) ? '<p class="warning">Notificaciones pendientes: falta correo</p>' : ''}
      <div class="order-layout"><div class="order-main">
      ${panel('Progreso de la orden',`
        ${canWork && order.status===RECEIVED ? '<div class="actions"><button type="button" id="start" class="primary">Iniciar diagnóstico</button></div>' : ''}
        ${statusActions || (!canWork && active ? '<p class="muted">Sigue las novedades de la orden en el historial.</p>' : '')}
        ${boss && active ? detail(order.responsible?'Reasignar técnico':'Asignar técnico',`<form id="assignment" class="inline-form"><label>Técnico<select name="to" required><option value="">Seleccionar</option>${technicians.map(user=>`<option value="${esc(user.id)}">${esc(user.name)} · ${esc(user.site)}</option>`).join('')}</select></label>
        ${field('Motivo','reason','','required maxlength="400"')}${button('Guardar asignación')}</form>`) : ''}
        ${office && active && store.transitions[order.status].includes(DELIVERED) ? detail('Registrar entrega',`<form id="deliver"><div class="form-grid">
          ${field('Nombre de quien retira','pickup','','required maxlength="120"')}${field('Documento de quien retira','document','','required maxlength="35"')}</div>
          <p>Entrega ${esc(ctx.user.name)}. La fecha y hora se registran al guardar.</p>
          <fieldset><legend>Accesorios devueltos</legend>${order.device.accessories.length?checks('returned',order.device.accessories):'<p>Ningún accesorio recibido.</p>'}</fieldset>
          <div class="actions">${button('Confirmar entrega','primary')}</div></form>`) : ''}
        ${order.delivery ? facts([['Entregó',esc(order.history.findLast(item=>item.status===DELIVERED)?.employee)],['Retiró',esc(order.delivery.pickup)],['Documento',esc(order.delivery.document)],['Fecha y hora',stamp(order.delivery.at)],['Accesorios devueltos',accessoriesText(order.delivery.accessories)]]) : ''}
      `)}
      ${panel('Recepción y equipo',facts([
        ['Recibió',esc(order.receiverName)],['Fecha y hora',`<span class="mono">${stamp(order.receivedAt)}</span>`],['Teléfono',esc(order.client.phone)],['Correo',esc(order.client.email)],
        ['Serie',`<span class="mono">${esc(order.device.serial || '—')}</span>`],['Accesorios',accessoriesText(order.device.accessories)],['Ubicación',esc(order.location)],['Pago',esc(order.payment)],
        ['Prioridad',esc(order.priority+(order.priorityReason?' · '+order.priorityReason:''))],['Fecha estimada',order.estimate?date(order.estimate+'T12:00:00-05:00'):'—'],
        ['Estado físico',esc(order.device.condition)],['Falla reportada',esc(order.fault)],['Observaciones',esc(order.observations)]
      ])+(order.device.photos.length ? `<div class="photos">${order.device.photos.map((photo,i)=>`<img src="${esc(photo)}" alt="Foto ${i+1} del equipo" loading="lazy">`).join('')}</div>` : '')
        +(office && active ? detail('Actualizar ubicación y pago',`<form id="custody-form" class="inline-form">${field('Ubicación','location',order.location,'required maxlength="70"')}
          ${select('Pago','payment',['Pendiente','Abono','Pagado','Sin cobro'],order.payment)}${button('Guardar')}</form>`) : '')
        +(office && active && order.device.photos.length<3 ? detail('Adjuntar fotos',`<form id="photos-form" class="inline-form"><label>Fotos (hasta ${3-order.device.photos.length} adicionales)<input type="file" name="photos" accept="image/*" multiple required></label>${button('Guardar fotos')}</form>`) : '')
        +(office && !validEmail(order.client.email) ? detail('Actualizar correo del cliente',`<form id="email-form" class="inline-form">${field('Correo','email','','required type="email" maxlength="160"')}${button('Guardar correo')}</form>`) : '')
      )}
      ${panel('Trabajo técnico',canWork && order.status!==RECEIVED ? `<form id="technical">
        ${textarea('Diagnóstico','diagnosis',technical.diagnosis,'maxlength="2500"')}${textarea('Repuestos utilizados o requeridos','parts',technical.parts,'maxlength="1500"')}
        ${textarea('Resultado técnico','result',technical.result,'maxlength="2500"')}${checks('tested',['Pruebas verificadas'],technical.tested?['Pruebas verificadas']:[])}
        <div class="actions">${button('Guardar trabajo técnico')}</div></form>` :
        facts([['Diagnóstico',esc(technical.diagnosis)],['Repuestos',esc(technical.parts)],['Resultado técnico',esc(technical.result)],['Pruebas',technical.tested?'Verificadas':'Pendientes']])
      )}
      ${panel('Presupuesto y aprobación',budgets(order,canWork,office && active))}
      </div><aside class="order-side order-panel"><h2>Historial de la orden</h2>
        ${active && (office || canWork) ? `<form id="note" class="note-form">
          ${canWork ? select('Tipo de nota','audience',['Nota interna','Mensaje al cliente']) : '<p><strong>Mensaje al cliente</strong></p>'}
          ${textarea('Nota de seguimiento','text','','required maxlength="2000"')}${button('Registrar nota')}</form>` : ''}
        ${timeline(order)}</aside></div>`;
  const form=(selector,handler,message)=>{
    const node=main.querySelector(selector);
    if (node) bindForm(node,async data=>{await handler(data);ctx.toast(message);await ctx.refresh();},ctx);
  };
  const action=(selector,handler)=>main.querySelector(selector)?.addEventListener('click',event=>ctx.run(handler,event.currentTarget));
  action('#print-reception',()=>receipt(order,false));
  action('#print-delivery',()=>receipt(order,true));
  action('#claim',async()=>{await store.claimOrder(id,order.version);ctx.toast('Orden asignada a tu usuario.');await ctx.refresh();});
  action('#start',async()=>{await store.changeStatus(id,DIAGNOSIS);ctx.toast('Diagnóstico iniciado.');await ctx.refresh();});
  const status=main.querySelector('#status-form select');
  status?.addEventListener('change',()=>{
    const box=main.querySelector('#status-reason');
    box.hidden=![CANCELED,UNREPAIRED].includes(status.value);
    box.querySelector('input').required=!box.hidden;
  });
  form('#status-form',data=>store.changeStatus(id,data.get('status'),data.get('reason')),'Estado guardado.');
  form('#assignment',data=>store.assignOrder(id,data.get('to'),data.get('reason')),'Asignación guardada.');
  form('#technical',data=>store.saveTechnical(id,{...Object.fromEntries(data),tested:data.has('tested')}),'Trabajo técnico guardado.');
  form('#note',data=>store.addNote(id,data.get('text'),data.get('audience')==='Nota interna'?'internal':'client'),'Nota registrada.');
  form('#custody-form',data=>store.updateCustody(id,data.get('location'),data.get('payment')),'Custodia actualizada.');
  form('#photos-form',async data=>store.attachPhotos(id,await readPhotos(data.getAll('photos'),3-order.device.photos.length)),'Fotos guardadas.');
  form('#email-form',data=>store.updateEmail(id,data.get('email')),'Correo actualizado.');
  form('#deliver',data=>store.deliverOrder(id,{pickup:data.get('pickup'),document:data.get('document'),accessories:data.getAll('returned')}),'Entrega registrada. Ya puedes imprimir el comprobante.');
  const version=order.budgets.at(-1)?.version || 0;
  form('#budget-decision',data=>store.decideBudget(id,data.get('state'),data.get('channel'),version),'Decisión registrada.');
  const lines=main.querySelector('#budget-lines');
  if (lines) {
    const estimate=()=>main.querySelector('#budget-preview').value=money([...lines.querySelectorAll('[name="amount"]')].reduce((sum,input)=>sum+(Number(input.value)||0),0));
    lines.addEventListener('input',estimate);
    lines.addEventListener('click',event=>{
      if (!event.target.matches('[data-remove]')) return;
      if (lines.children.length===1) {ctx.toast('El presupuesto debe tener al menos una línea.',true);return;}
      event.target.closest('.budget-line').remove();
      estimate();
      lines.lastElementChild.querySelector('select').focus();
    });
    main.querySelector('#add-line').addEventListener('click',()=>{
      lines.insertAdjacentHTML('beforeend',budgetLine());
      lines.lastElementChild.querySelector('select').focus();
      estimate();
    });
    estimate();
    form('#budget-edit',data=>store.saveBudget(id,data.getAll('type').map((type,i)=>({type,description:data.getAll('description')[i],amount:Number(data.getAll('amount')[i])})),version),'Nueva versión pendiente de aprobación.');
  }
}

