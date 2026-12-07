const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
const model=script.slice(script.indexOf('/* ===== utils ===== */'),script.indexOf('/* ===== GitHub come database'));
const totals=script.slice(script.indexOf('function totals('),script.indexOf('function renderOggi('));
const bridge=script.slice(script.indexOf('/* ===== collegamento al planner'),script.indexOf('/* ===== boot ===== */'));
function fixture(){
 const storage=new Map(),events={},listeners=new Map();
 const win={opener:{},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
 const ctx=vm.createContext({structuredClone,URLSearchParams,URL,location:{hash:''},window:win,setInterval:()=>1,clearInterval(){},setTimeout:()=>2,clearTimeout(){},document:{addEventListener:(key,cb)=>events[key]=cb},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 vm.runInContext(model+totals+";let tab='oggi',gh=null;"+bridge+';globalThis.api={normalize,blankState,costOverview,sampleState,materialPacket,nextMaterials,materialGroup,receiveMaterials,readMaterials,materialItemKey,supplierTargets,keepMaterials,totals,bridgePeer,listenMaterials,setState:v=>{state=v;},setAccount:v=>{gh=v}}',ctx);
 return {api:ctx.api,storage,events,listeners};
}
const invoice={id:'s',name:'Rivenditore',kind:'fornitore',net:0,vat:0,items:[{id:'p',name:'Fornitura bagno',amount:150,category:'Bagno',vendor:'Negozio'}],payments:[{id:'a',itemId:'p',planned:{amount:150,month:'2026-12'},actual:{amount:80,date:'2026-12-01'}}]};
const architect={id:'a',kind:'professionista',name:'Progettazione',net:5000,vat:22,items:[{id:'a1',name:'Progetto',amount:6100}],payments:[{id:'acconto',actual:{amount:600,date:'2026-11-01'}}]};
const row={key:'lavabo',productId:'abc',name:'Lavabo',category:'Bagno',room:'Bagno',vendor:'Negozio',quantity:1,unit:'pz',unitPrice:90,shipping:null,paidReference:null,purchased:false,amount:90};
const wrap=(items,issuedAt='2026-01-01T09:00:00.000Z')=>({format:'ristruttura-materiali-economici-2',project:'via-corsica-3',currency:'EUR',issuedAt,items});
test('import, real supplier grouping and repeated refresh preserve the entire financial archive and totals',()=>{
 const {api,storage,events}=fixture(),s=api.normalize({...api.blankState(),contracts:[architect,invoice]});api.setState(s);
 const original=JSON.stringify(s),balance=JSON.stringify(api.totals(s));storage.set('finanze-lavori:v3',original);
 const second={...row,key:'bidet',productId:'bbb',amount:50,unitPrice:50};api.receiveMaterials(wrap([row,second]));
 const link=api.supplierTargets(s)[0].key;assert.equal(api.supplierTargets(s).length,1);
 for(const r of [row,second])events.change({target:{hasAttribute:()=>true,dataset:{materialIdentity:api.materialItemKey(r)},value:link}});
 api.receiveMaterials(wrap([row,second]));const groups=api.materialGroup(api.readMaterials(),s).groups;
 assert.equal(groups.size,1);assert.equal(groups.get(link).amount,140);assert.equal(groups.get(link).target.amount,150);
 assert.equal(JSON.stringify(s),original);assert.equal(storage.get('finanze-lavori:v3'),original);assert.equal(JSON.stringify(api.totals(s)),balance);
 assert.equal([...storage.keys()].filter(k=>k.startsWith('cantiere:set-materiali:')).length,1);
 assert.equal(api.costOverview(s).cost,6850);assert.equal(api.costOverview(s).paid,680);assert.equal(api.costOverview(api.sampleState()),null);
});
test('absent prices, paid references and legitimate zero remain distinct; reject bad data and stale versions',()=>{
 const {api}=fixture();const noPrice={...row,unitPrice:null,amount:null};
 assert.equal(api.materialPacket(wrap([noPrice])).items[0].amount,null);
 assert.equal(api.materialPacket(wrap([{...noPrice,purchased:true,paidReference:0,amount:0}])).items[0].amount,0);
 assert.throws(()=>api.materialPacket(wrap([{...row,amount:0}])));assert.throws(()=>api.materialPacket(wrap([row,row])));
 const old={format:'ristruttura-materiali-1',items:[{key:'s',name:'Prodotto',category:'Materiali',vendor:'Negozio',amount:0}]};
 assert.equal(api.materialPacket(old).items[0].amount,0);
 api.receiveMaterials(wrap([row]));assert.throws(()=>api.receiveMaterials(old));assert.throws(()=>api.receiveMaterials(wrap([row],'2025-01-01T00:00:00Z')));
 assert.throws(()=>api.receiveMaterials({...wrap([row]),project:'altro'}));
});
test('substitutions, unrelated accounts and removed supplier links never inherit another financial association',()=>{
 const {api}=fixture(),s=api.normalize({...api.blankState(),contracts:[architect,invoice]});api.setState(s);api.receiveMaterials(wrap([row]));
 const original=api.readMaterials();const target=api.supplierTargets(s)[0].key;
 api.keepMaterials({...original,links:{[api.materialItemKey(row)]:target}});
 api.receiveMaterials(wrap([{...row,productId:'replacement'}]));assert.equal(api.materialGroup(api.readMaterials(),s).linked.size,0);
 api.setState(api.sampleState());assert.equal(api.readMaterials().packet,null);
 api.setState(s);api.setAccount({repo:'owner/secondo',path:'project.json'});assert.equal(api.readMaterials().packet,null);
});
test('window exchange accepts one packet from the requested Planner, for both directions',()=>{
 const origin='https://ristruttura-planner-cagliari.gcapp.chatgpt.site',channel='ristruttura-materiali/2',nonce='73b6d21a-bb36-494f-9214-cffd91f62a19';
 for(const mode of ['push','pull']){
  const {api,listeners,storage}=fixture(),messages=[];
  const peer={postMessage:(message,to)=>messages.push([message.type,to])};
  const state=api.normalize({...api.blankState(),contracts:[architect,invoice]});api.setState(state);const before=JSON.stringify(state);
  api.listenMaterials(peer,nonce,mode);const listener=listeners.get('message');
  const event={source:peer,origin,data:{channel,nonce,type:'set',packet:wrap([row])}};
  listener({...event,origin:'https://example.org'});listener({...event,source:{}});listener({...event,data:{...event.data,nonce:'invalid'}});
  assert.equal(api.readMaterials().packet,null);
  if(mode==='pull')listener({...event,data:{channel,nonce,type:'ready'}});
  listener(event);assert.deepEqual(messages,[[mode==='pull'?'read':'ready',origin],['received',origin]]);
  assert.equal(api.readMaterials().packet.items.length,1);assert.equal(listeners.has('message'),false);
  assert.equal(JSON.stringify(state),before);assert.ok([...storage.keys()].every(k=>k.startsWith('cantiere:set-materiali:')));
 }
});
