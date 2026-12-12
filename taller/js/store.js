import {seed, roles, accessories} from './seed.js';
import {sites, statuses, RECEIVED, DIAGNOSIS, APPROVAL, PARTS, REPAIR, TESTS, READY, UNREPAIRED, CANCELED, DELIVERED, validEmail, makeEmail, equipment} from './emails.js';

export const transitions = {
  [RECEIVED]: [DIAGNOSIS, CANCELED],
  [DIAGNOSIS]: [APPROVAL, PARTS, REPAIR, UNREPAIRED, CANCELED],
  [APPROVAL]: [REPAIR, PARTS, UNREPAIRED, CANCELED, DIAGNOSIS],
  [PARTS]: [REPAIR, DIAGNOSIS, UNREPAIRED, CANCELED],
  [REPAIR]: [TESTS, PARTS, APPROVAL, UNREPAIRED, CANCELED],
  [TESTS]: [READY, REPAIR, UNREPAIRED, CANCELED],
  [READY]: [DELIVERED], [UNREPAIRED]: [DELIVERED], [CANCELED]: [DELIVERED], [DELIVERED]: []
};
const key = 'ase-taller-v1';
const sessionKey = key + '-usuario';
const office = ['Recepción', 'Jefe'];
const channels = ['Teléfono', 'Correo', 'Presencial'];
const budgetTypes = ['Mano de obra', 'Repuestos', 'Otros'];
const clean = value => String(value ?? '').trim();
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const currentBudget = order => order.budgets.at(-1);
const snapshot = () => JSON.parse(localStorage.getItem(key));
const db = () => snapshot() || seed();
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
const allowed = (user, ...allowedRoles) => requireThat(allowedRoles.includes(user.role), 'Tu rol no tiene permiso para esta acción.');
const account = data => data.users.find(user => user.id === sessionStorage.getItem(sessionKey) && user.active);
const actor = data => {
  const user = account(data);
  requireThat(user, 'Selecciona una cuenta activa para continuar.');
  return user;
};
const findOrder = (data,id) => {
  const order = data.orders.find(row => row.id===id);
  requireThat(order,'La orden no existe.');
  return order;
};
const canSee = (user, order) => user.role !== 'Técnico' || order.responsible === user.id || !order.responsible && order.status !== DELIVERED;
const canWork = (user, order) => user.role === 'Jefe' || user.role === 'Técnico' && order.responsible === user.id;
const open = order => requireThat(order.status !== DELIVERED, 'La orden ya fue entregada.');
const lookup = (data,id) => id==='system' ? 'Sistema' : data.users.find(user=>user.id===id)?.name || 'Sin asignar';
const present = (data, order) => ({...order, client:data.clients.find(client=>client.id===order.clientId),
  responsibleName:lookup(data,order.responsible), receiverName:lookup(data,order.receiver),
  history:order.history.map(item=>({...item, employee:lookup(data,item.actor)}))});
const history = (order,user,kind,text,extra={}) => {
  order.history.push({kind,text,actor:user.id,at:now(),...extra});
  order.version++;
};
const queueEmail = (data,order,at) => {
  const client = data.clients.find(item=>item.id===order.clientId);
  data.emails.push(makeEmail(order,client,at,uid()));
};

let coordination;
function coordinationDB() {
  if (!coordination) coordination=new Promise((resolve,reject)=>{
    const request=indexedDB.open(key+'-coordinacion',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('revision');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(new Error('No se pudo sincronizar el almacenamiento del taller.'));
  });
  return coordination;
}
async function revision(value) {
  const connection=await coordinationDB();
  return new Promise((resolve,reject)=>{
    const transaction=connection.transaction('revision',value===undefined?'readonly':'readwrite');
    const objectStore=transaction.objectStore('revision');
    const request=value===undefined?objectStore.get('latest'):objectStore.put(value,'latest');
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(new Error('No se pudo sincronizar el almacenamiento del taller.'));
  });
}
function exclusive(task) {
  requireThat(navigator.locks, 'Abre Taller por HTTPS o desde localhost para guardar cambios.');
  return navigator.locks.request(key,async ()=>{
    // La revisión compartida evita escribir sobre una copia todavía en caché en otra pestaña.
    const expected=await revision();
    let data=snapshot();
    const deadline=Date.now()+2000;
    const ready=()=>!data || !expected || data.revision===expected || data.previousRevision===expected;
    while (!ready() && Date.now()<deadline) {
      await new Promise(resolve=>setTimeout(resolve,20));
      data=snapshot();
    }
    requireThat(ready(),'Los datos están cambiando en otra pestaña. Inténtalo de nuevo.');
    if (data && expected && data.revision!==expected) await revision(data.revision);
    return task(data);
  });
}
async function persist(data) {
  data.previousRevision=data.revision || null;
  data.revision=uid();
  localStorage.setItem(key,JSON.stringify(data));
  await revision(data.revision);
}
const change = operation => exclusive(async stored => {
  const data=stored || seed();
  const result = operation(data);
  if (result !== false) await persist(data);
  return result;
});
export async function init() {
  if (!localStorage.getItem(key)) await exclusive(data=>data ? undefined : persist(seed()));
}
export function subscribe(callback) {
  window.addEventListener('storage', event => { if (event.key === key) callback(); });
}
export async function demoAccounts() { return db().users.filter(user=>user.active); }
export async function session() { return account(db()) || null; }
export async function login(id) {
  requireThat((await demoAccounts()).some(user=>user.id===id),'Esta cuenta está inactiva.');
  sessionStorage.setItem(sessionKey,id);
}
export async function logout() { sessionStorage.removeItem(sessionKey); }
export async function reset() {
  await exclusive(data=>persist({...seed(),revision:data?.revision}));
  await logout();
}

const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const digits = value => String(value || '').replace(/\D/g,'');
export async function listOrders({query='', queue=false, custody=false, site='', status=''}={}) {
  const data = db();
  const user = actor(data);
  if (custody) allowed(user,...office);
  const terms = normalized(query).trim().split(/\s+/);
  return data.orders.filter(order=>canSee(user,order)
    && (!queue || !order.responsible && order.status !== DELIVERED)
    && (!custody || order.status !== DELIVERED)
    && (!site || order.site===site) && (!status || order.status===status))
    .map(order=>present(data,order))
    .filter(order=>terms.every(term=>normalized([order.id,order.client.name,order.client.phone,digits(order.client.phone),equipment(order),order.device.serial,order.responsibleName,order.status,order.site].join(' ')).includes(term)))
    .sort((a,b)=>b.id.localeCompare(a.id));
}
export async function getOrder(id) {
  const data = db();
  const user = actor(data);
  const order = findOrder(data,id);
  requireThat(canSee(user,order),'Tu rol no tiene acceso a esta orden.');
  return present(data,order);
}
export async function searchClients(query) {
  const data = db();
  allowed(actor(data),...office);
  const term = normalized(query).trim();
  const phone = digits(query);
  return term ? data.clients.filter(client=>normalized(client.name).includes(term) || (/^[\d\s()+-]+$/.test(term) && phone && digits(client.phone).includes(phone))) : [];
}
export async function createOrder(input) {
  return change(data=>{
    const user = actor(data);
    allowed(user,...office);
    const {clientId, client, device} = input;
    let customer = data.clients.find(row=>row.id===clientId);
    if (clientId) requireThat(customer,'El cliente seleccionado no existe.');
    if (!customer) {
      const name = clean(client?.name), phone = clean(client?.phone), document = clean(client?.document);
      requireThat(name && digits(phone).length>=7,'Escribe el nombre y un teléfono válido.');
      requireThat(!data.clients.some(row=>digits(row.phone)===digits(phone) || document && row.document===document),
        'Ya existe un cliente con ese teléfono o documento. Búscalo y selecciónalo.');
      customer = {id:uid(),name,phone,document,email:clean(client.email)};
      data.clients.push(customer);
    }
    const photos = device?.photos || [];
    requireThat(photos.length<=3 && photos.every(photo=>photo.length<=160000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)), 'Adjunta hasta tres fotos comprimidas.');
    requireThat(clean(device?.type) && clean(device.brand) && clean(device.model) && clean(device.condition) && clean(input.location) && clean(input.fault),
      'Completa los datos del equipo, su ubicación y la falla reportada.');
    const priority = input.priority === 'Alta' ? 'Alta' : 'Normal';
    requireThat(priority==='Normal' || clean(input.priorityReason),'Escribe el motivo de la prioridad alta.');
    const order = {
      id:'ASE-'+String(data.nextOrder++).padStart(6,'0'), version:0, clientId:customer.id,
      device:{type:clean(device.type),brand:clean(device.brand),model:clean(device.model),serial:clean(device.serial),
        condition:clean(device.condition),accessories:accessories.filter(item=>device.accessories?.includes(item)),photos},
      site:user.site, status:RECEIVED, responsible:'', receiver:user.id, receivedAt:now(), fault:clean(input.fault),
      observations:clean(input.observations), priority, priorityReason:priority==='Alta' ? clean(input.priorityReason) : '',
      estimate:clean(input.estimate), location:clean(input.location), payment:'Pendiente',
      technical:{diagnosis:'',parts:'',result:'',tested:false},budgets:[],delivery:null,history:[]
    };
    history(order,user,'status','Ingreso del equipo',{status:RECEIVED});
    data.orders.push(order);
    queueEmail(data,order,order.receivedAt);
    return present(data,order);
  });
}
export async function claimOrder(id, expectedVersion) {
  return change(data=>{
    const user = actor(data);
    allowed(user,'Técnico');
    const order = findOrder(data,id);
    requireThat(!order.responsible,'Otro técnico ya tomó esta orden');
    open(order);
    requireThat(order.version===expectedVersion,'La orden cambió. Actualiza la ficha e inténtalo de nuevo.');
    order.responsible=user.id;
    history(order,user,'assignment','Tomó la orden',{from:'',to:user.id});
  });
}
export async function assignOrder(id,to,reason) {
  return change(data=>{
    const user = actor(data);
    allowed(user,'Jefe');
    const order = findOrder(data,id);
    open(order);
    requireThat(data.users.some(row=>row.id===to && row.active && row.role==='Técnico'),'Selecciona un técnico activo.');
    requireThat(clean(reason),'Escribe el motivo de la asignación.');
    if (order.responsible===to) return false;
    const from = order.responsible;
    order.responsible=to;
    history(order,user,'assignment',lookup(data,from)+' → '+lookup(data,to)+' · '+clean(reason),{from,to});
  });
}
function statusChange(data,order,user,status,text) {
  order.status=status;
  history(order,user,'status',text,{status});
  queueEmail(data,order,order.history.at(-1).at);
}
export async function changeStatus(id,status,reason='') {
  return change(data=>{
    const user = actor(data);
    const order = findOrder(data,id);
    requireThat(canWork(user,order),'Solo el responsable técnico o el jefe puede cambiar este estado.');
    if (order.status===status) return false;
    requireThat(status!==DELIVERED && transitions[order.status].includes(status),'Ese cambio de estado no está permitido.');
    if (status===READY) requireThat(order.technical.result && order.technical.tested,'Registra el resultado técnico y confirma las pruebas.');
    if (status===APPROVAL) requireThat(currentBudget(order)?.state==='Pendiente','Registra un presupuesto pendiente antes de solicitar aprobación.');
    if (status===REPAIR && (currentBudget(order) || order.status===APPROVAL)) requireThat(currentBudget(order)?.state==='Aprobado','El presupuesto requiere aprobación antes de reparar.');
    if ([UNREPAIRED,CANCELED].includes(status)) requireThat(clean(reason),'Escribe el motivo del cierre.');
    statusChange(data,order,user,status,clean(reason) || 'Cambio de estado');
  });
}
export async function saveTechnical(id,input) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    requireThat(canWork(user,order),'Solo el responsable técnico o el jefe puede editar el historial técnico.');
    open(order);
    requireThat(order.status!==RECEIVED,'Inicia el diagnóstico antes de guardar datos técnicos.');
    order.technical={diagnosis:clean(input.diagnosis),parts:clean(input.parts),result:clean(input.result),tested:input.tested===true};
    history(order,user,'technical','Actualización técnica',{technical:{...order.technical}});
  });
}
export async function addNote(id,text,audience) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    requireThat(canWork(user,order) || user.role==='Recepción' && audience==='client','Tu rol no puede registrar esta nota.');
    open(order);
    requireThat(clean(text) && ['internal','client'].includes(audience),'Escribe una nota válida.');
    history(order,user,audience,clean(text));
  });
}
export async function updateCustody(id,location,payment) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    allowed(user,...office);
    open(order);
    requireThat(clean(location) && ['Pendiente','Abono','Pagado','Sin cobro'].includes(payment),'Completa la ubicación y el estado de pago.');
    order.location=clean(location);
    order.payment=payment;
    history(order,user,'custody','Ubicación: '+order.location+' · Pago: '+payment);
  });
}
export async function attachPhotos(id,photos) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    allowed(user,...office);
    open(order);
    requireThat(photos.length && photos.length + order.device.photos.length<=3 && photos.every(photo=>photo.length<=160000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)), 'Adjunta hasta tres fotos comprimidas por orden.');
    order.device.photos.push(...photos);
    history(order,user,'custody','Agregó fotos del equipo');
  });
}
export async function updateEmail(id,value) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    allowed(user,...office);
    const email=clean(value);
    requireThat(validEmail(email),'Escribe un correo válido.');
    const client=data.clients.find(row=>row.id===order.clientId);
    client.email=email;
    const orders=data.orders.filter(row=>row.clientId===client.id).map(row=>row.id);
    for (const mail of data.emails.filter(row=>orders.includes(row.orderId) && !validEmail(row.recipient))) {
      mail.recipient=email;
      mail.at=mail.at || now();
    }
    history(order,user,'custody','Actualizó el correo del cliente');
  });
}
export async function saveBudget(id,lines,expectedVersion) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    requireThat(canWork(user,order),'Tu rol no puede editar este presupuesto.');
    open(order);
    requireThat((currentBudget(order)?.version || 0)===expectedVersion,'El presupuesto cambió. Vuelve a abrir la ficha.');
    requireThat(lines.length && lines.every(line=>budgetTypes.includes(line.type) && clean(line.description) && Number.isSafeInteger(line.amount) && line.amount>0),'Completa las líneas con descripción y valor en pesos.');
    const version=expectedVersion+1;
    order.budgets.push({version,lines:lines.map(line=>({type:line.type,description:clean(line.description),amount:line.amount})),state:'Pendiente',createdAt:now(),createdBy:user.id,createdByName:user.name});
    history(order,user,'budget','Presupuesto v'+version+' registrado');
  });
}
export async function decideBudget(id,state,channel,version) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    allowed(user,...office);
    open(order);
    const budget=currentBudget(order);
    requireThat(budget?.version===version && budget.state==='Pendiente','El presupuesto ya cambió o tiene una decisión registrada.');
    requireThat(['Aprobado','Rechazado'].includes(state) && channels.includes(channel),'Selecciona la decisión y el canal.');
    Object.assign(budget,{state,channel,decidedAt:now(),decidedBy:user.id,decidedByName:user.name});
    history(order,user,'budget','Presupuesto v'+version+' · '+state+' · '+channel);
  });
}
export async function deliverOrder(id,{pickup,document,accessories:returned}) {
  return change(data=>{
    const user=actor(data), order=findOrder(data,id);
    allowed(user,...office);
    requireThat(transitions[order.status].includes(DELIVERED),'El equipo aún no puede entregarse.');
    requireThat(clean(pickup) && clean(document),'Registra el nombre y documento de quien retira.');
    order.delivery={by:user.id,pickup:clean(pickup),document:clean(document),accessories:order.device.accessories.filter(item=>returned?.includes(item)),at:now()};
    statusChange(data,order,user,DELIVERED,'Entrega registrada');
  });
}
export async function listEmails() {
  const data=db();
  allowed(actor(data),...office);
  return [...data.emails].reverse();
}
export async function retryEmail(id) {
  return change(data=>{
    const user=actor(data);
    allowed(user,...office);
    const mail=data.emails.find(row=>row.id===id);
    requireThat(mail?.state==='Fallido','Solo puedes reintentar un correo fallido.');
    requireThat(validEmail(mail.recipient),'El correo del destinatario no es válido.');
    mail.state='Pendiente';
    mail.queuedAt=now();
    history(findOrder(data,mail.orderId),user,'email','Reintento · '+mail.subject);
  });
}
export async function processEmails() {
  const due = mail => mail.state==='Pendiente' && validEmail(mail.recipient) && Date.now()-Date.parse(mail.queuedAt || mail.at)>=1200;
  if (!db().emails.some(due)) return false;
  return change(data=>{
    const user=account(data);
    if (!user || !data.emails.some(due)) return false;
    for (const mail of data.emails.filter(due)) {
      mail.attempts++;
      mail.lastAttempt=now();
      mail.state=/@fallo\.test$/i.test(mail.recipient) || Math.random()<0.1 ? 'Fallido' : 'Aceptado';
      const order=findOrder(data,mail.orderId);
      history(order,{id:'system'},'email',mail.state+' · '+mail.subject);
    }
    return true;
  });
}

export async function listUsers() {
  const data=db();
  allowed(actor(data),'Jefe');
  return data.users;
}
export async function listTechnicians() { return (await listUsers()).filter(user=>user.role==='Técnico' && user.active); }
export async function createUser({name,role,site}) {
  return change(data=>{
    allowed(actor(data),'Jefe');
    requireThat(clean(name) && roles.includes(role) && sites.includes(site),'Completa nombre, rol y sede.');
    data.users.push({id:uid(),name:clean(name),role,site,active:true});
  });
}
export async function toggleUser(id) {
  return change(data=>{
    const user=actor(data);
    allowed(user,'Jefe');
    const target=data.users.find(row=>row.id===id);
    requireThat(target && target.id!==user.id,'Tu propia cuenta debe permanecer activa.');
    target.active=!target.active;
  });
}
export const daysInShop = order => Math.max(0,Math.floor((Date.now()-Date.parse(order.receivedAt))/86400000));
export async function report() {
  const data=db();
  allowed(actor(data),'Jefe');
  return {orders:await listOrders(), users:data.users, delayedDays:data.delayedDays, failed:data.emails.filter(mail=>mail.state==='Fallido')};
}
export async function setDelayedDays(days) {
  return change(data=>{
    allowed(actor(data),'Jefe');
    requireThat(Number.isInteger(days) && days>=1 && days<=365,'El umbral debe estar entre 1 y 365 días.');
    data.delayedDays=days;
  });
}
export async function exportOrders() {
  const {orders}=await report();
  const quote = value => {
    const text=String(value ?? '');
    return '"'+(/^[\s]*[=+\-@\t\r]/.test(text) ? "'" : '')+text.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[['Orden','Cliente','Teléfono','Equipo','Serie','Sede','Estado','Responsable','Ubicación','Pago'],
    ...orders.map(order=>[order.id,order.client.name,order.client.phone,equipment(order),order.device.serial,order.site,order.status,order.responsibleName,order.location,order.payment])]
    .map(row=>row.map(quote).join(';')).join('\r\n');
}

