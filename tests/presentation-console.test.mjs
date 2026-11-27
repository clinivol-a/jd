import test from 'node:test';
import assert from 'node:assert/strict';
import {presentationConsoleState} from '../scripts/presentation/v38/demoConsole.mjs';

test('report console exposes only the current browser codes and allowlisted demo accounts',()=>{
 const auth={now:()=>1000,codes:new Map([
  ['browser-a:13800000001:login',{sentAt:1,expires:2000,attempts:0}],
  ['browser-b:13800000002:login',{sentAt:2,expires:2000,attempts:0}],
  ['browser-a:13800000003:reset',{sentAt:3,expires:999,attempts:0}]
 ]),accounts:[
  {id:'demo',name:'陈屿',phone:'13800000001',role:'designer',status:'approved',passwordHash:'PRIVATE-HASH',salt:'PRIVATE-SALT'},
  {id:'other',name:'Other',phone:'13900000099',role:'sales',status:'approved',passwordHash:'OTHER-HASH'}
 ]};
 const state={demoCodes:{'browser-a:13800000001:login':'123456','browser-b:13800000002:login':'654321','browser-a:13800000003:reset':'987654'}},before=JSON.stringify(state);
 const result=presentationConsoleState(auth,state,{id:'browser-a'});
 assert.equal(result.readOnly,true);assert.equal(result.accounts.length,1);assert.equal(result.accounts[0].hasPassword,true);
 assert.equal(result.codes.length,2);assert.equal(result.codes.find(c=>c.purpose==='login').code,'123456');assert.equal(result.codes.find(c=>c.purpose==='reset').code,null);
 for(const privateValue of ['654321','987654','PRIVATE-HASH','PRIVATE-SALT','OTHER-HASH','13900000099'])assert(!JSON.stringify(result).includes(privateValue));
 assert.equal(JSON.stringify(state),before);
});

test('expired and exhausted codes are unavailable and empty browsers receive none',()=>{
 const auth={now:()=>1000,accounts:[],codes:new Map([['a:13800000001:login',{expires:2000,sentAt:1,attempts:5}]])};
 const result=presentationConsoleState(auth,{demoCodes:{'a:13800000001:login':'123456'}},{id:'a'});
 assert.equal(result.codes[0].code,null);assert.equal(result.codes[0].status,'consumed');
 assert.deepEqual(presentationConsoleState(auth,{}, {id:'unrelated'}).codes,[]);
});
