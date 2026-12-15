'use strict';
(function(g){
 const KEY='armo.45b.transfer', roles=['administrador','comprador'];
 function validate(data,role,now=Date.now()){
  return !!(data&&roles.includes(role)&&data.role===role&&typeof data.token==='string'&&data.token.length>20&&Number.isFinite(data.expires)&&data.expires>now&&data.expires<=now+900000&&Number.isFinite(data.until)&&data.until>now&&data.until<=now+30000);
 }
 function prepare(role, response, now=Date.now()){
  if(!roles.includes(role)||typeof response?.access_token!=='string'||response.access_token.length<=20||String(response.token_type).toLowerCase()!=='bearer'||!Number.isFinite(response.expires_in)||response.expires_in<=0)throw Error('Respuesta de sesión inválida');
  const expires=now+Math.min(response.expires_in,900)*1000;return {role,token:response.access_token,expires,until:Math.min(expires,now+30000)};
 }
 function store(storage,role,response,now=Date.now()){const d=prepare(role,response,now);storage.setItem(KEY,JSON.stringify(d));}
 function take(storage,role,now=Date.now()){let raw;try{raw=storage.getItem(KEY);storage.removeItem(KEY);const d=JSON.parse(raw);return validate(d,role,now)?d:null;}catch{return null;}}
 function clear(storage){try{storage.removeItem(KEY);}catch{}}
 const api={store,take,clear,prepare,validate,KEY};
 if(typeof module==='object'&&module.exports)module.exports=api;else g.ARMO45=Object.freeze(api);
})(globalThis);
