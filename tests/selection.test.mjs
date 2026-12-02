import * as api from '../dist/selection.js';
const checks=(function(){

const checks=[]; const check=(name,test)=>{if(!test())throw Error(name);checks.push({name,pass:true});};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const throws=(fn)=>{try{fn();return false}catch{return true}};
check('Question ID export/import round trip',()=>eq(api.parseSelection(api.exportSelection([99,1,42])),[1,42,99]));
check('Canonical sorted unique IDs',()=>eq(api.validateQuestionIds([3,1,3,2]),[1,2,3]));
check('Empty selection backup round trip',()=>eq(api.parseSelection(api.exportSelection([])),[]));
check('Reject unknown IDs',()=>[0,100,-1].every(id=>throws(()=>api.validateQuestionIds([id]))));
check('Reject non-integer and coerced values',()=>[1.5,'2',null,NaN,Infinity].every(id=>throws(()=>api.validateQuestionIds([id]))));
check('Reject sparse JS arrays',()=>throws(()=>api.validateQuestionIds(Array(2))));
check('Reject malformed JSON and wrong schema',()=>['{','null','[]','{}','{"format":"x","version":1,"questionIds":[1]}'].every(s=>throws(()=>api.parseSelection(s))));
check('Reject unsupported version',()=>throws(()=>api.parseSelection(JSON.stringify({format:api.SELECTION_FORMAT,version:2,questionIds:[1]}))));
check('Reject oversized UTF-8 payload',()=>throws(()=>api.parseSelection('Ž'.repeat(9000))));
check('Import merge is additive and idempotent',()=>eq(api.mergeSelection([1,3],[2,3]),[1,2,3])&&eq(api.mergeSelection([1,2,3],[2,3]),[1,2,3]));
check('Invalid import preserves caller selection',()=>{const a=[1,2];throws(()=>api.mergeSelection(a,[100]));return eq(a,[1,2]);});
check('Backup contains IDs only',()=>eq(Object.keys(JSON.parse(api.exportSelection([1]))),['format','version','questionIds']));
check('Blocked storage getter detected',()=>api.readStoredSelection(()=>{throw Error('Blocked')}).status==='unavailable');
check('Empty storage distinguished',()=>api.readStoredSelection(()=>({getItem:()=>null})).status==='empty');
check('Corrupt stored IDs detected',()=>api.readStoredSelection(()=>({getItem:()=>'[1,100]'})).status==='invalid');
check('Legacy numeric stored IDs preserved',()=>eq(api.readStoredSelection(()=>({getItem:()=>'[99,2,2]'})),{ids:[2,99],status:'stored'}));
check('Write quota failure reported',()=>api.writeStoredSelection(()=>({setItem(){throw Error('Quota')}}),[1])===false);
check('Stored write uses existing key and JSON IDs',()=>{let key,text;return api.writeStoredSelection(()=>({setItem(k,v){key=k;text=v}}),[3,1])&&key==='boq-selection'&&text==='[1,3]';});
return checks;

})();
console.log(JSON.stringify({passed:checks.length,checks},null,2));
