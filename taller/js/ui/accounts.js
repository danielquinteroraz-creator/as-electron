import * as store from '../store.js';
import {roles} from '../seed.js';
import {passwordHint} from '../passwords.js';
import {esc, sites, stamp} from '../emails.js';
import {logo, page, table, field, select, bindForm} from './common.js';

function inlineError(form,message) {
  const error=form.querySelector('.form-error');
  error.hidden=false;
  error.textContent=message;
  error.focus();
}

export async function loginView(main,ctx) {
  const accounts=await store.demoAccounts();
  main.innerHTML=`<div class="login"><div class="login-brand"><img src="${logo}" alt="AS Electrón"><span>Taller</span></div>
    <h1>Ingreso al taller</h1>
    <form id="login-form" class="credential-form" novalidate>
      <label for="login-username">Usuario</label>
      <input id="login-username" name="username" required maxlength="64" autocomplete="username" autocapitalize="none" spellcheck="false">
      <label for="login-password">Contraseña</label>
      <div class="password-row"><input id="login-password" name="password" type="password" required maxlength="128" autocomplete="current-password">
        <button type="button" id="show-password" aria-controls="login-password" aria-pressed="false">Mostrar</button></div>
      <p class="form-error" id="login-error" tabindex="-1" role="alert" hidden></p>
      <div class="actions"><button class="primary">Ingresar</button></div>
    </form>
    <p class="login-note">En la versión real las contraseñas se guardan cifradas en el servidor.</p>
    <details class="disclosure test-accounts"><summary>Cuentas de prueba (solo en la demo)</summary>
      <ul>${accounts.map((user,index)=>`<li><div><strong>${esc(user.name)}</strong><small>${esc(user.role)} · ${esc(user.site)}</small>
        <div class="demo-credentials"><span>Usuario <code>${esc(user.username)}</code></span><span>Contraseña <code>${esc(user.password)}</code></span></div></div>
        <button type="button" data-demo="${index}" aria-label="Usar cuenta de ${esc(user.name)}">Usar</button></li>`).join('')}</ul>
    </details></div>`;
  const form=main.querySelector('#login-form');
  const username=form.elements.namedItem('username');
  const password=form.elements.namedItem('password');
  const toggle=main.querySelector('#show-password');
  function reveal(visible) {
    password.type=visible?'text':'password';
    toggle.textContent=visible?'Ocultar':'Mostrar';
    toggle.setAttribute('aria-pressed',String(visible));
    toggle.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');
  }
  reveal(false);
  toggle.addEventListener('click',()=>reveal(password.type==='password'));
  const clearError=()=>{
    form.querySelector('.form-error').hidden=true;
    username.removeAttribute('aria-invalid');
    password.removeAttribute('aria-invalid');
  };
  form.addEventListener('input',clearError);
  main.querySelectorAll('[data-demo]').forEach(button=>button.addEventListener('click',()=>{
    const demo=accounts[Number(button.dataset.demo)];
    username.value=demo.username;
    password.value=demo.password;
    reveal(false);
    clearError();
    password.focus();
  }));
  bindForm(form,async data=>{
    clearError();
    try {await ctx.enter(await store.login(data.get('username'),data.get('password')));}
    catch(error) {
      if (error.message==='Usuario o contraseña incorrectos') {
        username.setAttribute('aria-invalid','true');
        password.setAttribute('aria-invalid','true');
      }
      inlineError(form,error.message);
    }
  },ctx);
}

export function accountView(main,ctx) {
  const user=ctx.user;
  main.innerHTML=page('Mi cuenta',`${esc(user.name)} · ${esc(user.role)} · ${esc(user.site)}`)
    + `<section class="form-panel account-panel">
      <h2>Cambiar contraseña</h2>
      <p class="muted">Usuario <span class="mono">${esc(user.username)}</span></p>
      ${user.mustChangePassword?'<p class="warning">Cambia tu contraseña temporal para acceder al taller.</p>':''}
      <form id="change-password" class="credential-form" novalidate>
        ${field('Contraseña actual','current','','type="password" autocomplete="current-password" maxlength="128" required')}
        ${field('Contraseña nueva','password','','type="password" autocomplete="new-password" maxlength="128" required aria-describedby="own-password-hint"')}
        <p id="own-password-hint" class="muted">${passwordHint}</p>
        ${field('Confirmar contraseña nueva','confirm','','type="password" autocomplete="new-password" maxlength="128" required')}
        <p class="form-error" tabindex="-1" role="alert" hidden></p>
        <div class="actions"><button class="primary">Guardar contraseña</button></div>
      </form>
    </section>`;
  const form=main.querySelector('#change-password');
  bindForm(form,async data=>{
    form.querySelector('.form-error').hidden=true;
    try {
      await store.changePassword(Object.fromEntries(data));
      form.reset();
      ctx.toast('Contraseña actualizada.');
      if (user.mustChangePassword) await ctx.enter(await store.session());
    } catch(error) {inlineError(form,error.message);}
  },ctx);
}

export async function usersView(main,ctx) {
  const [users,audit]=await Promise.all([store.listUsers(),store.listUserAudit()]);
  main.innerHTML=page('Usuarios','Administra las cuentas de las tres sedes.')
    +`<details class="form-panel"><summary>Crear usuario</summary><form id="new-user">
      <div class="form-grid">
        ${field('Nombre completo','name','','required maxlength="120"')}
        ${field('Usuario','username','','required maxlength="64" autocapitalize="none" spellcheck="false" aria-describedby="username-hint"')}
        ${select('Rol','role',roles)}${select('Sede','site',sites)}
      </div>
      <p id="username-hint" class="muted">El usuario admite letras minúsculas sin tildes, números y puntos.</p>
      <div class="form-grid account-secret"><div id="manual-password">
        ${field('Contraseña inicial','password','','type="password" autocomplete="new-password" maxlength="128" required aria-describedby="initial-password-hint"')}
        <p id="initial-password-hint" class="muted">${passwordHint}</p>
      </div><div><button type="button" id="generate-password" aria-pressed="false">Generar contraseña</button>
        <p id="generated-hint" class="muted" aria-live="polite" hidden>La contraseña se mostrará una vez al crear la cuenta.</p>
      </div></div>
      <p class="form-error" tabindex="-1" role="alert" hidden></p>
      <div class="actions"><button class="primary">Crear cuenta</button></div></form></details>`
    +table(['Empleado','Usuario','Rol','Sede','Estado','Acciones'],users.map(user=>[
      `<strong>${esc(user.name)}</strong>${user.id===ctx.user.id?'<br><small>Cuenta actual</small>':''}`,
      `<span class="mono">${esc(user.username)}</span>`,esc(user.role),esc(user.site),
      `<span class="chip mail-${user.active?1:0}">${user.active?'Activo':'Inactivo'}</span>`
        +(user.lockedUntil?`<br><span class="chip mail-2">Bloqueado</span><br><small>Hasta ${stamp(user.lockedUntil)}</small>`:'')
        +(user.mustChangePassword?'<br><small>Cambio de contraseña pendiente</small>':''),
      `<div class="account-actions">
        <button type="button" class="compact" data-reset-password="${esc(user.id)}">Restablecer contraseña</button>
        ${user.lockedUntil?`<button type="button" class="compact" data-unlock="${esc(user.id)}">Desbloquear</button>`:''}
        ${user.id!==ctx.user.id?`<button type="button" class="compact" data-toggle="${esc(user.id)}">${user.active?'Desactivar':'Reactivar'}</button>`:''}
      </div>`
    ]))
    +`<section class="board-section account-audit"><h2>Historial de cuentas</h2>${table(
      ['Fecha y hora','Empleado que actuó','Cuenta','Acción'],
      audit.map(item=>[`<span class="mono">${stamp(item.at)}</span>`,esc(item.actorName),`${esc(item.targetName)}<br><span class="mono">${esc(item.username)}</span>`,esc(item.action)]),
      'Los cambios de cuenta aparecerán aquí.')}</section>`;
  const form=main.querySelector('#new-user');
  const generate=main.querySelector('#generate-password');
  const manual=main.querySelector('#manual-password');
  let automatic=false;
  generate.addEventListener('click',()=>{
    automatic=!automatic;
    generate.setAttribute('aria-pressed',String(automatic));
    generate.textContent=automatic?'Ingresar contraseña manual':'Generar contraseña';
    manual.hidden=automatic;
    form.elements.namedItem('password').disabled=automatic;
    if (automatic) form.elements.namedItem('password').value='';
    main.querySelector('#generated-hint').hidden=!automatic;
  });
  function showTemporary(result) {
    const popup=ctx.dialog('Contraseña temporal',`<div class="temporary-password">
      <p>Entrega esta contraseña a <strong>${esc(result.username)}</strong>. Se muestra una sola vez.</p>
      <p><code>${esc(result.temporary)}</code></p><p>La cuenta deberá cambiarla en su próximo ingreso.</p></div>`);
    popup.addEventListener('close',()=>{
      popup.querySelector('.temporary-password')?.remove();
      if (result.self) ctx.run(()=>ctx.enter(ctx.user,true));
    },{once:true});
  }
  bindForm(form,async data=>{
    form.querySelector('.form-error').hidden=true;
    try {
      const result=await store.createUser({...Object.fromEntries(data),generate:automatic});
      form.reset();
      ctx.toast('Cuenta creada.');
      await ctx.refresh();
      if (result.temporary) showTemporary(result);
    } catch(error) {inlineError(form,error.message);}
  },ctx);
  main.querySelectorAll('[data-toggle]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    await store.toggleUser(button.dataset.toggle);
    ctx.toast('Estado de la cuenta actualizado.');
    await ctx.refresh();
  },button)));
  main.querySelectorAll('[data-unlock]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    await store.unlockUser(button.dataset.unlock);
    ctx.toast('Cuenta desbloqueada.');
    await ctx.refresh();
  },button)));
  main.querySelectorAll('[data-reset-password]').forEach(button=>button.addEventListener('click',()=>ctx.run(async ()=>{
    const user=users.find(row=>row.id===button.dataset.resetPassword);
    if (!window.confirm('¿Restablecer la contraseña de '+user.username+'?')) return;
    const result=await store.resetPassword(user.id);
    if (!result.self) await ctx.refresh();
    showTemporary(result);
  },button)));
}

