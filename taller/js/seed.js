import {statuses, sites, makeEmail, READY, DELIVERED, APPROVAL} from './emails.js';
import {hashPassword, temporaryPassword} from './passwords.js';

export const roles = ['Recepción', 'Técnico', 'Jefe'];
export const accessories = ['Cable de poder', 'Control remoto', 'Cargador', 'Base', 'Adaptador', 'Estuche'];
const people = ['Laura Rojas', 'Daniela Gómez', 'Andrés Pardo', 'Camilo Torres', 'Valentina Ruiz', 'Mateo Restrepo', 'Marcela Cárdenas'];
const usernameFrom = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().trim().replace(/[^a-z0-9]+/g,'.').replace(/^\.|\.$/g,'').slice(0,56) || 'empleado';
const demos = people.map((name, i) => ({
  id:'u'+i, name, username:usernameFrom(name), role:roles[i < 2 ? 0 : i < 6 ? 1 : 2],
  site:sites[[0,1,0,1,2,2,0][i]], password:name.split(' ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g,'')+'2026!'
}));

export function testAccounts() {
  return demos.map(account=>({...account}));
}

export async function migrateAccounts(data) {
  const occupied = new Set([...demos.map(account=>account.username), ...data.users.map(user=>user.username).filter(Boolean)]);
  const users = await Promise.all(data.users.map(async user=>{
    if (user.credential && user.username) return user;
    const demo = demos.find(account=>account.id===user.id);
    const base = usernameFrom(user.name);
    let username = demo?.username || base;
    if (!demo) {
      for (let n=2; occupied.has(username); n++) username=base+'.'+n;
      occupied.add(username);
    }
    return {...user, username, credential:await hashPassword(demo?.password || temporaryPassword()),
      mustChangePassword:!demo, authVersion:crypto.randomUUID()};
  }));
  return {...data, schema:2, users, loginAttempts:[], userAudit:data.userAudit || []};
}
const names = ['Paola Ramírez', 'Jorge Medina', 'Natalia Castaño', 'Santiago Arias', 'Lucía Bernal', 'Hernán Salazar', 'Andrea López', 'Carlos Ospina', 'Gabriela Mejía', 'Ricardo Peña', 'Diana Valencia', 'Mónica Castro', 'Felipe Marín', 'Óscar Quintero', 'Tatiana Silva', 'Muebles Córdoba S.A.S.', 'Sandra Gutiérrez', 'Hugo Acosta', 'Claudia León', 'Julián Vargas', 'Lina Henao', 'Sebastián Patiño', 'Rosa Martínez', 'Iván Suárez', 'Martha Ríos', 'Miguel Pérez', 'Patricia Ochoa', 'Diego Herrera', 'Sara Jaramillo', 'Manuel Rincón'];
const devices = [
  ['Televisor', 'Sony', 'Bravia KD-55X75K', 'Enciende y luego se apaga'],
  ['Televisor', 'Kalley', 'K-LED43FHDS', 'Se escucha el audio pero queda sin imagen'],
  ['Televisor', 'Philips', '50PUD7408', 'La pantalla parpadea al encender'],
  ['Monitor', 'AOC', '24G2', 'No reconoce la entrada HDMI'],
  ['Equipo de sonido', 'Pioneer', 'VSX-534', 'El canal izquierdo no tiene audio'],
  ['Portátil', 'Samsung', 'Galaxy Book2', 'Solo funciona conectado al cargador'],
  ['Portátil', 'LG', 'Gram 14', 'Se recalienta durante el uso'],
  ['Portátil', 'HP', 'Pavilion 15', 'No inicia después de una actualización'],
  ['Portátil', 'Lenovo', 'ThinkPad E14', 'El teclado responde de forma intermitente']
];

export async function seed() {
  const now = Date.now();
  const at = (days, hours = 0) => new Date(now - days * 86400000 + hours * 3600000).toISOString();
  const users = people.map((name, i) => ({id:'u'+i, name, role:roles[i < 2 ? 0 : i < 6 ? 1 : 2], site:sites[[0,1,0,1,2,2,0][i]], active:true}));
  const clients = names.map((name, i) => ({
    id:'c'+i, name, phone:String(3104126300+i*173), email:i===4 ? '' : 'cliente'+(i+1)+'@'+([2,13,27].includes(i) ? 'fallo.test' : 'ejemplo.test'), document:''
  }));
  const emails = [];
  const orders = clients.map((client, i) => {
    const [type,brand,model,fault] = devices[i % devices.length];
    const step = i === 29 ? 0 : i % statuses.length;
    const status = statuses[step];
    const site = sites[i % sites.length];
    const receiver = i % 3 === 1 ? 'u1' : 'u0';
    const tech = i % 3 === 2 && i % 2 ? 'u5' : ['u2','u3','u4'][i % 3];
    const receivedAt = at([12,21].includes(i) ? 22+i%5 : 1+i%8);
    const stageAt = hour => new Date(Date.parse(receivedAt) + hour*3600000).toISOString();
    const event = (kind, actor, text, hour, extra = {}) => ({kind, actor, text, at:stageAt(hour), ...extra});
    const items = type === 'Portátil' ? ['Cargador'] : type === 'Televisor' ? ['Cable de poder','Control remoto'] : ['Cable de poder'];
    const order = {
      id:'ASE-'+String(94+i).padStart(6,'0'), version:1, clientId:client.id,
      device:{type,brand,model,serial:brand.slice(0,2).toUpperCase()+'-CO-'+String(584210+i*731), accessories:items, condition:i%4 ? 'Marcas leves de uso en la carcasa' : 'Rayón visible en la parte posterior', photos:[]},
      site, status, responsible:step || i===10 ? tech : '', receiver, receivedAt, fault,
      observations:i%4 ? '' : 'Cliente solicita llamada antes de intervenir el equipo.',
      priority:i===12 ? 'Alta' : 'Normal', priorityReason:i===12 ? 'Equipo de trabajo del cliente' : '',
      estimate:'', location:'Estante '+['A','B','C'][i%3]+'-'+(1+i%8), payment:i%5===0 ? 'Abono' : 'Pendiente',
      technical:{diagnosis:step>=2 ? 'Se verificó la falla reportada en banco de trabajo.' : '', parts:step>=4 && step<=6 || step===9 ? 'Conector compatible y material de soldadura' : '', result:step===6 || step===9 ? 'Equipo operativo después de la intervención.' : '', tested:step===6 || step===9},
      budgets:status===APPROVAL ? [{version:1, lines:[{type:'Mano de obra', description:'Diagnóstico e instalación', amount:85000},{type:'Repuestos', description:'Módulo compatible', amount:165000+i*2500}], state:'Pendiente', createdBy:tech, createdAt:stageAt(5)}] : [],
      delivery:status===DELIVERED ? {by:receiver,pickup:client.name,document:'1020'+(450000+i),accessories:items,at:stageAt(17)} : null,
      history:[event('status',receiver,'Ingreso del equipo',0,{status:statuses[0]})]
    };
    if (order.responsible) order.history.push(event('assignment',tech,'Tomó la orden',1,{from:'',to:tech}));
    if (step>0) {
      const route = [statuses[1], ...(step===9 ? [statuses[4],statuses[5],READY,DELIVERED] : step===6 ? [statuses[4],statuses[5],READY] : step===5 ? [statuses[4],statuses[5]] : step===1 ? [] : [status])];
      route.forEach((next,j) => order.history.push(event('status',next===DELIVERED ? receiver : tech, next===DELIVERED ? 'Entrega registrada' : [statuses[7],statuses[8]].includes(next) ? (next===statuses[7] ? 'Repuesto descontinuado' : 'Cliente solicitó cancelar el servicio') : 'Cambio de estado', next===DELIVERED ? 17 : 2+j*2,{status:next})));
      if (order.budgets.length) order.history.push(event('budget',tech,'Presupuesto v1 registrado',5));
    }
    for (const change of order.history.filter(item => item.kind==='status')) {
      if (!client.email) continue;
      const mail = makeEmail({...order,status:change.status},client,change.at,'m'+emails.length);
      mail.state = client.email.endsWith('@fallo.test') ? 'Fallido' : 'Aceptado';
      mail.attempts = 1;
      mail.lastAttempt = change.at;
      emails.push(mail);
      order.history.push(event('email',change.actor,mail.state+' · '+mail.subject,(Date.parse(change.at)-Date.parse(receivedAt))/3600000));
    }
    order.history.sort((a,b)=>a.at.localeCompare(b.at));
    return order;
  });
  return migrateAccounts({nextOrder:124, delayedDays:14, users, clients, orders, emails});
}
