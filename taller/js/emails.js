export const statuses = ['Recibido', 'En diagnóstico', 'Esperando aprobación', 'Esperando repuesto', 'En reparación', 'En pruebas', 'Listo para recoger', 'Sin reparación', 'Cancelado', 'Entregado'];
export const [RECEIVED, DIAGNOSIS, APPROVAL, PARTS, REPAIR, TESTS, READY, UNREPAIRED, CANCELED, DELIVERED] = statuses;
export const contacts = {
  'Bogotá Sur': ['310 217 0750', '601 461 3622'],
  'Bogotá Norte': ['310 886 5746', '601 627 8634'],
  'Medellín': ['301 285 1485', '301 285 1485']
};
export const sites = Object.keys(contacts);
const dateFormat = new Intl.DateTimeFormat('es-CO', {day:'2-digit', month:'2-digit', year:'numeric', timeZone:'America/Bogota'});
export const date = value => value ? dateFormat.format(new Date(value)) : '—';
export const time = value => value ? new Intl.DateTimeFormat('es-CO', {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:'America/Bogota'}).format(new Date(value)) : '—';
export const stamp = value => value ? date(value) + ' · ' + time(value) : '—';
export const money = value => new Intl.NumberFormat('es-CO', {style:'currency', currency:'COP', maximumFractionDigits:0}).format(value);
export const equipment = order => [order.device.type, order.device.brand, order.device.model].filter(Boolean).join(' ');
export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
export const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
const messages = [
  ['Confirmación de recepción', 'Registramos tu equipo en nuestro taller.', 'Conserva el número de orden para consultar el avance.'],
  ['Diagnóstico en curso', 'El técnico está revisando el equipo.', 'Espera nuestra próxima actualización.'],
  ['Aprobación pendiente', 'Necesitamos tu autorización para continuar.', 'Comunícate con la sede para revisar el presupuesto.'],
  ['Repuesto pendiente', 'El equipo está a la espera de un repuesto.', 'Te avisaremos cuando podamos continuar.'],
  ['Reparación en curso', 'El técnico está realizando la intervención.', 'Espera nuestra próxima actualización.'],
  ['Equipo en pruebas', 'Estamos verificando el funcionamiento del equipo.', 'Te avisaremos cuando termine la verificación.'],
  ['Equipo listo para recoger', 'Tu equipo está listo para entrega.', 'Acércate a la sede con tu número de orden y documento.'],
  ['Equipo sin reparación', 'La revisión concluyó sin reparación.', 'Coordina el retiro del equipo con la sede.'],
  ['Orden cancelada', 'Cancelamos el servicio. El equipo permanece en la sede.', 'Coordina el retiro del equipo con la sede.'],
  ['Equipo entregado', 'Registramos la entrega del equipo.', 'Si tienes alguna pregunta sobre el servicio, comunícate con la sede.']
];
export function makeEmail(order, client, at, id) {
  const [title, explanation, next] = messages[statuses.indexOf(order.status)];
  return {id, orderId:order.id, recipient:client.email || '', client:client.name, equipment:equipment(order),
    status:order.status, site:order.site, subject:'AS Electrón · Orden ' + order.id + ' · ' + title,
    explanation, next, at, state:'Pendiente', attempts:0};
}
export function emailHTML(mail, logo) {
  const [whatsapp, phone] = contacts[mail.site];
  return `<!doctype html><html lang="es-CO"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <body style="margin:0;background:#f6f4ef;color:#141414;font:15px/1.55 Arial,sans-serif;overflow-wrap:anywhere">
  <article style="margin:18px auto;max-width:560px;background:white;border:1px solid #d9d5cc">
  <header style="background:#141414;color:white;padding:16px 22px"><img src="${esc(logo)}" width="84" alt="AS Electrón"></header>
  <div style="padding:22px"><h1 style="font-size:21px;margin-top:0">${esc(mail.subject)}</h1>
  <p>Hola, ${esc(mail.client)}.</p><p>${esc(mail.explanation)}</p>
  <dl style="background:#f6f4ef;padding:14px"><dt>Orden</dt><dd>${esc(mail.orderId)}</dd><dt>Equipo</dt><dd>${esc(mail.equipment)}</dd>
  <dt>Estado</dt><dd>${esc(mail.status)}</dd><dt>Fecha y hora</dt><dd>${stamp(mail.at)}</dd></dl>
  <p><strong>Próximo paso</strong><br>${esc(mail.next)}</p>
  <footer style="border-top:1px solid #d9d5cc;padding-top:12px"><strong>AS Electrón · ${esc(mail.site)}</strong><br>WhatsApp ${whatsapp} · Tel. ${phone}</footer>
  </div></article></body></html>`;
}
