import {seed, migrateAccounts, testAccounts, roles, accessories} from './seed.js';
import {hashPassword, matchesPassword, validPassword, passwordHint, temporaryPassword} from './passwords.js';
import {sites, date, RECEIVED, DIAGNOSIS, APPROVAL, PARTS, REPAIR, TESTS, READY, UNREPAIRED, CANCELED, DELIVERED, validEmail, makeEmail, equipment} from './emails.js';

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
const sessionKey = key + '-sesion';
const idleLimit = 8*60*60*1000;
const lockLength = 5*60*1000;
const lockTime = new Intl.DateTimeFormat('es-CO',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'America/Bogota'});
const usernameRule = /^[a-z0-9.]{1,64}$/;
const wrongCredentials = 'Usuario o contraseña incorrectos';
const dummyCredential = {salt:'0'.repeat(32),hash:'0'.repeat(64)};
const office = ['Recepción', 'Jefe'];
const channels = ['Teléfono', 'Correo', 'Presencial'];
const budgetTypes = ['Mano de obra', 'Repuestos', 'Otros'];
const clean = value => String(value ?? '').trim();
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const currentBudget = order => order.budgets.at(-1);
const snapshot = () => JSON.parse(localStorage.getItem(key));
const db = () => {
  const data=snapshot();
  requireThat(data?.schema===2,'Los datos del taller aún no están disponibles.');
  return data;
};
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
const allowed = (user, ...allowedRoles) => requireThat(allowedRoles.includes(user.role), 'Tu rol no tiene permiso para esta acción.');
function sessionRecord() {
  const record=JSON.parse(sessionStorage.getItem(sessionKey));
  if (record && Date.now()-record.lastActivity<idleLimit) return record;
  if (record) sessionStorage.removeItem(sessionKey);
  return null;
}
function beginSession(user) {
  sessionStorage.setItem(sessionKey,JSON.stringify({id:user.id, version:user.authVersion, lastActivity:Date.now()}));
}
function account(data) {
  const record=sessionRecord();
  if (!record) return null;
  const user=data.users.find(row=>row.id===record.id && row.active && row.authVersion===record.version);
  if (!user) sessionStorage.removeItem(sessionKey);
  return user || null;
}
function lockFor(data,username) {
  return data.loginAttempts.find(item=>item.username===username)?.lockedUntil || 0;
}
function publicUser(data,user) {
  const {id,name,username,role,site,active,mustChangePassword}=user;
  const lockedUntil=lockFor(data,username);
  return {id,name,username,role,site,active,mustChangePassword,lockedUntil:lockedUntil>Date.now()?lockedUntil:0};
}
const actor = data => {
  const user = account(data);
  requireThat(user, 'Inicia sesión para continuar.');
  requireThat(!user.mustChangePassword, 'Cambia tu contraseña en Mi cuenta para continuar.');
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
  const data=stored || await seed();
  const result = await operation(data);
  if (result !== false) await persist(data);
  return result;
});
export async function init() {
  if (snapshot()?.schema!==2) await exclusive(async data=>{
    if (!data) await persist(await seed());
    else if (data.schema!==2) await persist(await migrateAccounts(data));
  });
  sessionStorage.removeItem(key+'-usuario');
}
export function subscribe(callback) {
  window.addEventListener('storage', event => { if (event.key === key) callback(); });
}
export async function demoAccounts() { return testAccounts(); }
export async function session() {
  const data=db();
  const user=account(data);
  return user ? publicUser(data,user) : null;
}
export function recordActivity() {
  const record=sessionRecord();
  if (record) sessionStorage.setItem(sessionKey,JSON.stringify({...record,lastActivity:Date.now()}));
}
function lockMessage(until) {
  const retryAt=Math.ceil(until/1000)*1000;
  return 'Cuenta bloqueada temporalmente. Puedes volver a intentar el '+date(retryAt)+' a las '+lockTime.format(retryAt)+'.';
}
const clearAttempts = (data,username) => {data.loginAttempts=data.loginAttempts.filter(item=>item.username!==username);};
export async function login(username,password) {
  username=clean(username).slice(0,65).toLowerCase();
  requireThat(usernameRule.test(username) && typeof password==='string' && password.length<=128 && password.length>0, wrongCredentials);
  const result=await change(async data=>{
    const current=Date.now();
    const lockedUntil=lockFor(data,username);
    requireThat(lockedUntil<=current,lockMessage(lockedUntil));
    data.loginAttempts=data.loginAttempts.filter(item=>!item.lockedUntil || item.lockedUntil>current);
    const user=data.users.find(row=>row.username===username);
    const matches=await matchesPassword(password,user?.credential || dummyCredential);
    if (user && matches) {
      requireThat(user.active,'Cuenta desactivada. Contacta al administrador.');
      clearAttempts(data,username);
      return {user:publicUser(data,user),sessionUser:user};
    }
    let attempt=data.loginAttempts.find(item=>item.username===username);
    if (!attempt) {
      attempt={username,count:0,lockedUntil:0};
      data.loginAttempts.push(attempt);
    }
    if (++attempt.count>=5) attempt.lockedUntil=Date.now()+lockLength;
    return {error:attempt.lockedUntil?lockMessage(attempt.lockedUntil):wrongCredentials};
  });
  if (result.error) throw new Error(result.error);
  beginSession(result.sessionUser);
  return result.user;
}
export async function logout() { sessionStorage.removeItem(sessionKey); }
export async function reset() {
  await exclusive(async data=>persist({...await seed(),revision:data?.revision}));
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
    if (!user || user.mustChangePassword || !data.emails.some(due)) return false;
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
  return data.users.map(user=>publicUser(data,user));
}
export async function listTechnicians() { return (await listUsers()).filter(user=>user.role==='Técnico' && user.active); }
function userEvent(data,user,target,action) {
  data.userAudit.push({actorId:user.id,actorName:user.name,targetId:target.id,targetName:target.name,username:target.username,action,at:now()});
}
function findUser(data,id) {
  const target=data.users.find(row=>row.id===id);
  requireThat(target,'La cuenta no existe.');
  return target;
}
export async function listUserAudit() {
  const data=db();
  allowed(actor(data),'Jefe');
  return [...data.userAudit].reverse();
}
export async function createUser({name,username,role,site,password,generate=false}) {
  return change(async data=>{
    const user=actor(data);
    allowed(user,'Jefe');
    requireThat(clean(name) && roles.includes(role) && sites.includes(site),'Completa nombre, rol y sede.');
    username=clean(username);
    requireThat(usernameRule.test(username),'El usuario solo admite letras minúsculas sin tildes, números y puntos (máximo 64 caracteres).');
    requireThat(!data.users.some(row=>row.username===username),'Ese nombre de usuario ya existe.');
    const initial=generate===true ? temporaryPassword() : password;
    requireThat(validPassword(initial),passwordHint);
    const target={id:uid(),name:clean(name),username,role,site,active:true,mustChangePassword:true,
      authVersion:uid(),credential:await hashPassword(initial)};
    data.users.push(target);
    clearAttempts(data,username);
    userEvent(data,user,target,'Creó la cuenta');
    return {username, temporary:generate===true ? initial : null};
  });
}
export async function toggleUser(id) {
  return change(data=>{
    const user=actor(data);
    allowed(user,'Jefe');
    const target=findUser(data,id);
    requireThat(target.id!==user.id,'Tu propia cuenta debe permanecer activa.');
    target.active=!target.active;
    target.authVersion=uid();
    userEvent(data,user,target,target.active?'Reactivó la cuenta':'Desactivó la cuenta');
  });
}
export async function unlockUser(id) {
  return change(data=>{
    const user=actor(data);
    allowed(user,'Jefe');
    const target=findUser(data,id);
    requireThat(lockFor(data,target.username)>Date.now(),'La cuenta ya está desbloqueada.');
    clearAttempts(data,target.username);
    userEvent(data,user,target,'Desbloqueó la cuenta');
  });
}
export async function resetPassword(id) {
  const result=await change(async data=>{
    const user=actor(data);
    allowed(user,'Jefe');
    const target=findUser(data,id);
    const temporary=temporaryPassword();
    target.credential=await hashPassword(temporary);
    target.authVersion=uid();
    target.mustChangePassword=true;
    clearAttempts(data,target.username);
    userEvent(data,user,target,'Restableció la contraseña');
    return {username:target.username,temporary,self:user.id===id,sessionUser:target};
  });
  if (result.self) beginSession(result.sessionUser);
  return {username:result.username,temporary:result.temporary,self:result.self};
}
export async function changePassword({current,password,confirm}) {
  const result=await change(async data=>{
    const user=account(data);
    requireThat(user,'Inicia sesión para continuar.');
    requireThat(validPassword(password),passwordHint);
    requireThat(password===confirm,'Las contraseñas nuevas no coinciden.');
    requireThat(typeof current==='string' && current.length<=128 && current.length>0 &&
      await matchesPassword(current,user.credential),'La contraseña actual es incorrecta.');
    requireThat(password!==current,'La contraseña nueva debe ser diferente de la actual.');
    user.credential=await hashPassword(password);
    user.authVersion=uid();
    user.mustChangePassword=false;
    clearAttempts(data,user.username);
    userEvent(data,user,user,'Cambió su contraseña');
    return user;
  });
  beginSession(result);
}
export const daysInShop = order => Math.max(0,Math.floor((Date.now()-Date.parse(order.receivedAt))/86400000));
export async function report() {
  const data=db();
  allowed(actor(data),'Jefe');
  return {orders:await listOrders(), users:data.users.map(user=>publicUser(data,user)), delayedDays:data.delayedDays,
    failed:data.emails.filter(mail=>mail.state==='Fallido')};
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

