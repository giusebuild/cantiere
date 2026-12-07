const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const model=script.slice(script.indexOf('/* ===== utils ===== */'),script.indexOf('/* ===== GitHub come database'));
const totals=script.slice(script.indexOf('function totals('),script.indexOf('function renderOggi('));
const bridge=script.slice(script.indexOf('/* ===== collegamento al planner'),script.indexOf('/* ===== boot ===== */'));
const ctx=vm.createContext({structuredClone,URLSearchParams,URL,location:{hash:''},window:{opener:{}}});
vm.runInContext(model+totals+bridge+';globalThis.api={normalize,blankState,costOverview,preparePlannerDraft,plannerRows,sampleState,bridgePeer}',ctx);
const {normalize,blankState,costOverview,preparePlannerDraft,plannerRows,sampleState}=ctx.api;
const c={id:'c',name:'Opere',net:1000,vat:10,items:[],payments:[{id:'a',planned:{amount:500,month:'2026-12'},actual:{amount:480,date:'2026-12-01'}},{id:'b',actual:{amount:80,date:'2026-12-02'}}]};
const r={key:'armadio',name:'Armadio',category:'Camera',vendor:'Esempio',amount:300};
test('returns only the three accounting totals and revision, omits demo and empty archives',()=>{
 const st=normalize({...blankState(),contracts:[c]}),x=costOverview(st);
 assert.equal(x.cost,1180);assert.equal(x.paid,560);assert.equal(x.remaining,620);
 assert.deepEqual(Object.keys(x).sort(),['format','cost','paid','remaining','updatedAt'].sort());
 assert.equal(costOverview(blankState()),null);assert.equal(costOverview(sampleState()),null);
});
test('repeat import reuses stable item and safeguards booked amounts',()=>{
 const st=blankState();let {draft}=preparePlannerDraft(st,'',[r],new Map([['armadio','new']]));st.contracts=[draft];normalize(st);
 const id=draft.items[0].id;assert.equal(st.contracts[0].items[0].plannerKey,'armadio');
 assert.equal(preparePlannerDraft(st,draft.id,[r],new Map([['armadio',id]])).changed,0);
 assert.throws(()=>preparePlannerDraft(st,'',[r],new Map([['armadio','new']])));
 st.contracts[0].payments=[{id:'paid',itemId:id,actual:{amount:300}}];
 const updated=preparePlannerDraft(st,draft.id,[{...r,amount:400}],new Map([['armadio',id]]));
 assert.equal(updated.draft.items[0].amount,300);assert.equal(updated.draft.payments[0].actual.amount,300);assert.equal(updated.changed,0);
});
test('existing estimate requires a match, lump-sum contracts cannot be accidentally replaced',()=>{
 const st=normalize({...blankState(),contracts:[{...c,items:[{...r,id:'old',name:r.name}]}]});
 assert.throws(()=>preparePlannerDraft(st,'',[r],new Map([['armadio','new']])));
 const link=preparePlannerDraft(st,'c',[r],new Map([['armadio','old']]));
 assert.equal(link.draft.items.length,1);assert.equal(link.draft.items[0].id,'old');assert.equal(st.contracts[0].items[0].plannerKey,undefined);
 assert.throws(()=>preparePlannerDraft(normalize({...blankState(),contracts:[c]}),'c',[r],new Map([['armadio','new']])));
 assert.throws(()=>plannerRows({format:'ristruttura-materiali-1',items:[r,r]}));
});
