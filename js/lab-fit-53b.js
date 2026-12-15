/* V5.3b: laboratorio adaptable, sin desplazamiento. Conserva los nodos y sus eventos. */
(function(){
'use strict';
function init(){
const main=document.querySelector('main.container'),$=id=>document.getElementById(id);
if(!main||!$('stop')||!$('cal'))return;
const imu=!!$('hold'), embedded=window.parent!==window&&new URLSearchParams(location.search).get('integrado')==='1';
const original=[...main.children],header=main.querySelector('header'),rows=[...main.querySelectorAll(':scope > .row')],health=rows[0],columns=rows[1],left=columns?.querySelector('section:first-child > .card'),right=columns?.querySelector('section:nth-child(2) > .card'),login=$('login')?.closest('.card'),guide=original.find(n=>n.querySelector('table')),log=$('log'),footer=main.querySelector('footer');
if(!left||!right||!guide||!log)return;
const make=(tag,cls='',txt='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
const shell=make('div','armo-fit-shell'),bar=make('div','armo-fit-bar'),nav=make('nav','armo-fit-nav'),live=make('div','armo-fit-live'),viewport=make('div','armo-fit-viewport'),pages=[];
nav.setAttribute('aria-label','Secciones del laboratorio');bar.append(make('strong','armo-fit-title',imu?'Sensores inerciales':'Visión por computadora'),$('stop'));
const dl=right.querySelector('dl'),gesture=$('gesture'),command=$('command');
gesture.previousElementSibling?.remove();command.previousElementSibling?.remove();live.append(gesture,command);gesture.classList.add('armo-fit-gesture');command.classList.add('armo-fit-command');
const page=(name,...nodes)=>{const p=make('section','armo-fit-page'),inner=make('div','armo-fit-inner'),b=make('button','armo-fit-tab',name);b.type='button';p.id='armo-fit-page-'+pages.length;b.setAttribute('aria-controls',p.id);inner.append(...nodes.filter(Boolean));p.append(inner);viewport.append(p);nav.append(b);pages.push({p,inner,b});b.onclick=()=>show(pages.length?pages.findIndex(x=>x.b===b):0);return inner;};
const group=(...nodes)=>{const x=make('div','armo-fit-group');x.append(...nodes.filter(Boolean));return x;};
const lbl=id=>$(id)?.closest('label');
if(imu){
 const diag=$('shakeState').parentElement, read=left.querySelector('.readings'), vertical=$('vertical').parentElement, phone=left.querySelector('.phone-stage');
 const op=page('Control',group($('start'),$('end'),$('cal')), $('sensorStatus'),$('hold'),diag);
 const sim=$('sliders');page('Lecturas',phone,read,vertical);
 page('Ajustes',lbl('tilt'),lbl('yaw'),right.querySelector('label[for=sensorMode]'),$('sensorMode'),lbl('shake'),right.querySelector('.extras'));
 page('Simulador',lbl('sim'),sim);
}else{
 const stage=left.querySelector('.stage'),prep=$('prepStatus'),calGroup=$('cal').parentElement;
 page('Control',stage,$('tracking'),calGroup,prep,$('arm'));
 page('Ajustes',lbl('swap'),left.querySelector('label[for=threshold]'),$('threshold'));
}
if(!embedded){const statusPage=page('Sesión',health,login,dl,$('validate'));statusPage.append(make('p','armo-fit-note','Consultas independientes, sin ejecución física.'));}
else{page('Estado',make('p','armo-fit-note','Sesión del comprador en el panel principal. Solo gemelo virtual; no se envían órdenes REST.'),health,dl);}
page('Guía',guide.querySelector('.table-responsive'),...Array.from(guide.querySelectorAll(':scope > p')));
const pager=make('div','armo-fit-pager'),prev=make('button','armo-fit-tab','Anterior'),next=make('button','armo-fit-tab','Siguiente'),counter=make('span','','0 / 0');
prev.type=next.type='button';pager.append(prev,counter,next);
const logs=page('Registro',pager,log);
let offset=0;
function paintLog(){
 const entries=Array.from(log.children);const size=3;offset=Math.max(0,Math.min(offset,Math.max(0,Math.ceil(entries.length/size)-1)));
 entries.forEach((e,i)=>{e.hidden=i<offset*size||i>=(offset+1)*size;});
 counter.textContent=entries.length? (offset+1)+' / '+Math.ceil(entries.length/size):'0 / 0';prev.disabled=offset===0;next.disabled=(offset+1)*size>=entries.length;
}
prev.onclick=()=>{offset--;paintLog();fit();};next.onclick=()=>{offset++;paintLog();fit();};
new MutationObserver(()=>{paintLog();fit();}).observe(log,{childList:true});
let active=-1,raf=0;
function fit(){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const x=pages[active];if(!x)return;const el=x.inner;el.style.transform='';el.style.width='100%';el.style.height='';const available=x.p.clientHeight;const natural=el.scrollHeight;if(available>0&&natural>available+1){const scale=available/natural;el.style.transform='scale('+scale+')';el.style.width='100%';} });}
function show(i){if(i===active)return;if(active>=0)$('stop').click();active=i;pages.forEach(({p,b},j)=>{p.hidden=j!==i;b.setAttribute('aria-current',j===i?'page':'false');});fit();}
main.replaceChildren(shell);shell.append(bar,live,nav,viewport);
if(embedded){const stash=make('div');stash.hidden=true;stash.append(login,$('validate')||right.querySelector('#validate'));shell.append(stash);}
if(!embedded&&footer){footer.className='armo-fit-footer';shell.append(footer);}
if(embedded)document.body.classList.add('armo-fit-embedded');
document.body.classList.add('armo-fit-lab');
if(imu){
 // Hold is also accessible in the simulator, where sliders must be usable while held.
 const hold=$('hold');const originalShow=show;
 pages.forEach(({b,inner},i)=>{b.onclick=()=>{if(i===active)return;if(i===3)inner.prepend(hold);else if(i===0)pages[0].inner.insertBefore(hold,pages[0].inner.lastElementChild);originalShow(i);};});
}
paintLog();show(0);
new ResizeObserver(fit).observe(viewport);
new MutationObserver(fit).observe(viewport,{subtree:true,childList:true,characterData:true,attributes:false});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
