import {createOrder, searchClients} from '../store.js';
import {accessories} from '../seed.js';
import {esc, validEmail} from '../emails.js';
import {page, field, textarea, select, checks, bindForm, readPhotos, empty} from './common.js';

export function reception(main,ctx) {
  const steps=['Cliente','Equipo','Solicitud'];
  let step=0, client=null, lookupVersion=0;
  main.innerHTML=page('Nueva orden','Registra el ingreso del equipo y genera el comprobante de recepción.')
    + `<ol class="stepper">${steps.map((label,i)=>`<li${i===0?' aria-current="step"':''}><span>${i+1}</span>${label}</li>`).join('')}</ol>
    <form class="form-panel wizard">
      <section data-step="0"><h2>Datos del cliente</h2>
        <div class="client-lookup"><label>Buscar cliente por nombre o teléfono<input type="search" id="client-query" autocomplete="off"></label>
          <div id="client-matches" aria-live="polite"></div><p id="client-selected" hidden></p></div>
        <fieldset id="new-client"><legend>Registrar cliente nuevo</legend><div class="form-grid">
          ${field('Nombre o razón social','name','','required maxlength="120"')}
          ${field('Teléfono','phone','','type="tel" required maxlength="30"')}
          ${field('Correo','email','','inputmode="email" maxlength="160"')}
          ${field('Cédula o NIT (opcional)','document','','maxlength="35"')}
        </div><p class="muted">Puedes continuar si el correo falta o es inválido.</p></fieldset>
      </section>
      <section data-step="1" hidden><h2>Equipo recibido</h2><div class="form-grid">
        ${field('Tipo','type','','required maxlength="50" placeholder="Ej. Televisor"')}
        ${field('Marca','brand','','required maxlength="50"')}
        ${field('Modelo','model','','required maxlength="50"')}
        ${field('Serie','serial','','maxlength="60"')}
        ${field('Ubicación en taller','location','','required maxlength="70" placeholder="Ej. Estante A-3"')}
        <label>Fotos del equipo (máximo 3)<input type="file" name="photos" accept="image/*" multiple></label>
      </div>
      <fieldset><legend>Accesorios recibidos</legend>${checks('accessories',accessories)}</fieldset>
      ${textarea('Estado físico','condition','','required maxlength="700"')}
      </section>
      <section data-step="2" hidden><h2>Solicitud de servicio</h2>
        ${textarea('Falla reportada','fault','','required maxlength="1200"')}
        ${textarea('Observaciones de recepción','observations','','maxlength="1000"')}
        <div class="form-grid">${select('Prioridad','priority',['Normal','Alta'])}
        ${field('Fecha estimada','estimate','','type="date"')}</div>
        <div id="priority-reason" hidden>${field('Motivo de prioridad alta','priorityReason','','maxlength="240"')}</div>
        <p class="warning" id="email-warning" hidden>Notificaciones pendientes: falta correo</p>
      </section>
      <div class="actions"><button type="button" id="wizard-back" hidden>Anterior</button><button type="submit" class="primary" id="wizard-next">Continuar</button></div>
    </form>`;
  const form=main.querySelector('form');
  const search=main.querySelector('#client-query');
  const results=main.querySelector('#client-matches');
  const selected=main.querySelector('#client-selected');
  const clientFields=main.querySelector('#new-client');
  const back=main.querySelector('#wizard-back');
  const next=main.querySelector('#wizard-next');
  const sections=[...form.querySelectorAll('[data-step]')];
  const priority=form.elements.namedItem('priority');
  const reason=main.querySelector('#priority-reason');
  function showStep(focus=true) {
    sections.forEach((section,i)=>{
      section.hidden=i!==step;
      for (const element of section.querySelectorAll('input,select,textarea')) element.disabled=i!==step;
      const marker=main.querySelectorAll('.stepper li')[i];
      if (i===step) marker.setAttribute('aria-current','step'); else marker.removeAttribute('aria-current');
      marker.classList.toggle('done',i<step);
    });
    clientFields.disabled=!!client;
    form.elements.namedItem('priorityReason').required=priority.value==='Alta';
    reason.hidden=priority.value!=='Alta';
    back.hidden=step===0;
    next.textContent=step===2?'Guardar orden':'Continuar';
    main.querySelector('#email-warning').hidden=validEmail(client ? client.email : form.elements.namedItem('email').value.trim());
    if (focus) {
      const title=sections[step].querySelector('h2');
      title.tabIndex=-1;
      title.focus();
    }
  }
  function choose(row) {
    client=row;
    selected.hidden=!row;
    clientFields.hidden=!!row;
    clientFields.disabled=!!row;
    search.closest('label').hidden=!!row;
    results.innerHTML='';
    selected.innerHTML=row ? `<strong>${esc(row.name)}</strong> · ${esc(row.phone)} <button type="button">Cambiar cliente</button>` : '';
    if (row) {
      const button=selected.querySelector('button');
      button.addEventListener('click',()=>{choose(null);search.value='';search.focus();});
      button.focus();
    }
  }
  search.addEventListener('input',async ()=>{
    const version=++lookupVersion;
    try {
      const rows=await searchClients(search.value);
      if (version!==lookupVersion || client) return;
      results.innerHTML=rows.length ? `<ul class="lookup">${rows.slice(0,8).map(row=>`<li><button type="button"><strong>${esc(row.name)}</strong><span class="mono">${esc(row.phone)}</span></button></li>`).join('')}</ul>`
        : search.value.trim() ? empty('Sin coincidencias. Puedes registrar un cliente nuevo.') : '';
      results.querySelectorAll('button').forEach((button,i)=>button.addEventListener('click',()=>choose(rows[i])));
    } catch(error) {ctx.toast(error.message,true);}
  });
  priority.addEventListener('change',()=>showStep(false));
  back.addEventListener('click',()=>{step--;showStep();});
  bindForm(form,async ()=>{
    if (step<2) {step++;showStep();return;}
    const value=name=>form.elements.namedItem(name).value;
    const photos=await readPhotos(form.elements.namedItem('photos').files);
    const order=await createOrder({
      clientId:client?.id, client:{name:value('name'),phone:value('phone'),email:value('email'),document:value('document')},
      device:{type:value('type'),brand:value('brand'),model:value('model'),serial:value('serial'),
        condition:value('condition'),photos,accessories:[...form.querySelectorAll('[name="accessories"]:checked')].map(node=>node.value)},
      location:value('location'),fault:value('fault'),observations:value('observations'),priority:value('priority'),
      priorityReason:value('priorityReason'),estimate:value('estimate')
    });
    ctx.toast(order.id+' creada. El comprobante está disponible en la ficha.');
    location.hash='/ordenes/'+order.id;
  },ctx);
  showStep(false);
}

