import {esc, statuses} from '../emails.js';

export const logo = new URL('../../../assets/img/logo-as.webp',import.meta.url).href;
export const brand = `<img class="logo" src="${logo}" alt="AS Electrón"><span class="brand-divider" aria-hidden="true"></span><span>Taller</span>`;
export const chip = value => `<span class="chip tone-${statuses.indexOf(value)}">${esc(value)}</span>`;
export const orderLink = order => `<a class="mono order-link" href="#/ordenes/${order.id}">${esc(order.id)}</a>`;
export const opts = (list, selected='') => list.map(value=>`<option${value===selected?' selected':''}>${esc(value)}</option>`).join('');
export const page = (title,desc='',action='') => `<div class="page-head"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${action}</div>`;
export const empty = text => `<p class="empty">${esc(text)}</p>`;
export function table(headers,rows, message='No hay registros para estos filtros.') {
  if (!rows.length) return empty(message);
  return `<div class="table-frame"><table><thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(row=>`<tr>${row.map((cell,index)=>`<td data-label="${esc(headers[index])}"><div>${cell}</div></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
}
export const field = (label,name,value='',attrs='') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
export const textarea = (label,name,value='',attrs='') => `<label>${label}<textarea name="${name}" ${attrs}>${esc(value)}</textarea></label>`;
export const select = (label,name,values,value='') => `<label>${label}<select name="${name}">${opts(values,value)}</select></label>`;
export const checks = (name, items, selected=[]) => `<div class="checks">${items.map(item=>`<label><input type="checkbox" name="${name}" value="${esc(item)}"${selected.includes(item)?' checked':''}>${esc(item)}</label>`).join('')}</div>`;
export const facts = pairs => `<dl class="facts">${pairs.map(([key,value])=>`<div><dt>${key}</dt><dd>${value || '—'}</dd></div>`).join('')}</dl>`;
export function bindForm(node,handler,ctx) {
  node.addEventListener('submit',async event=>{
    event.preventDefault();
    const submitter=event.submitter;
    if (submitter?.disabled) return;
    if (submitter) submitter.disabled=true;
    try { await handler(new FormData(node),event); }
    catch(error) {ctx.toast(error.message,true);}
    finally {if (submitter) submitter.disabled=false;}
  });
}
export async function readPhotos(files,limit=3) {
  const list=Array.from(files).filter(file=>file.size);
  if (list.length>limit) throw new Error('Superaste el máximo de tres fotos por orden.');
  return Promise.all(list.map(async file=>{
    let bitmap;
    try { bitmap=await createImageBitmap(file); }
    catch { throw new Error('No pudimos leer una de las imágenes. Prueba con JPG o PNG.'); }
    try {
      const canvas=document.createElement('canvas');
      const ratio=Math.min(1,720/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      for (const quality of [0.72,0.55,0.4,0.25,0.14]) {
        const result=canvas.toDataURL('image/jpeg',quality);
        if (result.length<=160000) return result;
      }
      throw new Error('La imagen es demasiado grande. Selecciona una versión más pequeña.');
    } finally {bitmap.close();}
  }));
}
export function printReceipt(title,body) {
  const print=document.querySelector('#print-area');
  print.innerHTML=`<article class="receipt"><header><img src="${logo}" alt="AS Electrón"><div>AS Electrón · Taller<h1>${title}</h1></div></header>${body}</article>`;
  window.print();
}

