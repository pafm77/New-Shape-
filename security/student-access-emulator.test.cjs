'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createAccessService} = require('./student-access-emulator.cjs');
const studioId = 'synthetic-studio';
const phone = '900000005';
const root = 'users/' + studioId + '/';
const profileKey = root + 'clients/a';
const grantKey = root + 'student_access/one';
const hash = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';

// In-memory adapter for deterministic expiry and failure cases. Browser tests
// separately exercise the real Auth and Firestore emulator SDKs.
function setup(t) {
  let now = 1000;
  const counts = {reads:0,writes:0,links:0};
  let id = 0;
  const inviteCode = 'synthetic-only';
  const records = new Map([
    ['pt_accounts/'+studioId,{uid:studioId,status:'APPROVED'}],
    [root+'settings/studio',{studentPortalCode:inviteCode}],
    [profileKey,{active:true,phone,loginPinHash:hash}],
    ...['one','two'].map(memberUid => [root+'portal_members/'+memberUid,{memberUid,userId:studioId,inviteCode}])
  ]);
  const snapshot = path => ({id:path.split('/').pop(),exists:records.has(path),data:()=>records.get(path)});
  function doc(path) {
    return {path,id:path.split('/').pop(),get:async()=>{counts.reads++;return snapshot(path);},
      collection:kind=>({
        doc:(key='created'+ ++id)=>doc(path+'/'+kind+'/'+key),
        where:(field,op,values)=>({limit:count=>({get:async()=>{
          assert.equal(op,'in');
          const docs = [...records.keys()].filter(k=>k.startsWith(path+'/'+kind+'/') &&
            values.includes(records.get(k)[field])).slice(0,count).map(snapshot);
          counts.reads+=docs.length;
          return {size:docs.length,docs};
        }})})
      })};
  }
  const update = (ref,value) => {
    counts.writes++;
    if (ref.path.startsWith(root+'portal_members/')) counts.links++;
    records.set(ref.path,{...records.get(ref.path),...value});
  };
  const db = {doc,runTransaction:async fn=>fn({get:ref=>ref.get(),set:update,update})};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(new URL(url).origin,'http://127.0.0.1:9099');
    const body = JSON.parse(options.body);
    const method = new URL(url).pathname.split(':').pop();
    const json = {
      lookup:{users:[{localId:body.idToken,email:'synthetic@portal.newshape.local'}]},
      sendVerificationCode:{sessionInfo:body.phoneNumber},
      signInWithPhoneNumber:body.code === '000123' ? {phoneNumber:body.sessionInfo} : {}
    }[method];
    assert.ok(json);
    return {ok:true,json:async()=>json};
  });
  const access = createAccessService({serverTimestamp:()=>now,now:()=>now});
  const send = (body,uid='one')=>access(db,uid,{studioId,...body});
  return {records,send,counts,advance:ms=>{ now+=ms; }};
}

test('a hint is not a grant and a PIN challenge discloses no student records', async t=>{
  const {send,records} = setup(t);
  assert.deepEqual(await send({action:'begin',hint:'a'}),{mode:'phone'});
  const challenge = await send({action:'begin',phone,memberUid:'two'});
  assert.deepEqual(Object.keys(challenge).sort(),['mode','ticket']);
  assert.equal(challenge.mode,'pin');
  assert.match(challenge.ticket,/^[a-f0-9]{64}$/);
  const proof = {action:'verify',ticket:challenge.ticket,value:'0123'};
  await assert.rejects(send(proof,'two'));
  assert.equal(records.has(grantKey),false);
  assert.deepEqual(await send(proof),{clientId:'a'});
  await assert.rejects(send(proof));
  assert.equal(records.has(root+'student_access/two'),false);
  assert.deepEqual(records.get(profileKey),{active:true,phone,loginPinHash:hash});
});

test('expired, locked and stale phone challenges cannot be replayed',async t=>{
  const {send,records,advance} = setup(t);
  const challenge = async()=>({action:'verify',ticket:(await send({action:'begin',phone})).ticket,value:'0123'});
  const expired = await challenge();
  advance(300000);
  await assert.rejects(send(expired));
  const pending = await challenge();
  await send({action:'lock'});
  await assert.rejects(send(pending));
  const stale = await challenge();
  records.set(profileKey,{...records.get(profileKey),phone:'900000007'});
  assert.deepEqual(await send(stale),{mode:'invalid'});
  assert.equal(records.has(grantKey),false);
});

test('ambiguous legacy numbers, disabled profiles and stale invites fail closed',async t=>{
  const {send,records} = setup(t);
  const start = () => send({action:'begin',phone});
  records.set(root+'clients/b',{active:true,phone:'+351 900 000 005'});
  await assert.rejects(start());
  records.delete(root+'clients/b');
  records.set(profileKey,{active:false,phone});
  await assert.rejects(start());
  records.set(profileKey,{active:true,phone});
  records.set(root+'settings/studio',{studentPortalCode:'different'});
  await assert.rejects(start());
  assert.equal(records.has(grantKey),false);
});

test('parallel verification and logout finish locked, revocation stays permanent',async t=>{
  const {send,records} = setup(t);
  const {ticket} = await send({action:'begin',phone});
  await Promise.all([send({action:'verify',ticket,value:'0123'}),send({action:'lock'})]);
  assert.equal(records.get(grantKey).locked,true);
  records.set(grantKey,{...records.get(grantKey),active:false});
  await assert.rejects(send({action:'begin',phone}));
  assert.equal(records.get(grantKey).active,false);
});

test('an unverified phone cannot register and registration requires consent',async t=>{
  const {send,records} = setup(t);
  records.delete(profileKey);
  const begin = await send({action:'begin',phone});
  assert.equal(begin.mode,'code');
  const draft = {action:'register',phone,name:'Perfil Sintético',notes:'sem consentimento'};
  await assert.rejects(send({...draft,ticket:'missing'}));
  const verify = {action:'verify',ticket:begin.ticket};
  assert.deepEqual(await send({...verify,value:'999999'}),{mode:'invalid'});
  const registration = await send({...verify,value:'000123'});
  assert.equal(registration.mode,'register');
  await assert.rejects(send({...draft,ticket:registration.ticket}));
  assert.equal(records.has(grantKey),false);
});

test('fresh confirmation preserves the legacy phone and a closed session survives an expired invite',async t=>{
  const {send,records} = setup(t);
  const old = {active:true,phone:'+351 900 000 005',loginPinHash:''};
  records.set(profileKey,old);
  const {ticket} = await send({action:'begin',phone});
  assert.deepEqual(await send({action:'verify',ticket,value:'000123'}),{clientId:'a',setup:true});
  assert.deepEqual(records.get(profileKey),old);
  records.delete(root+'settings/studio');
  await send({action:'lock'});
  assert.equal(records.get(grantKey).locked,true);
  await assert.rejects(send({action:'begin',phone}));
});

test('registration stores a trusted consent stamp once and cannot overwrite a profile',async t=>{
  const {send,records} = setup(t);
  records.delete(profileKey);
  const advance = async uid=>{
    const {ticket} = await send({action:'begin',phone},uid);
    const proof = await send({action:'verify',ticket,value:'000123'},uid);
    return {action:'register',ticket:proof.ticket,name:'Teste Local',consent:true,phone,notes:'ignored'};
  };
  const draft = await advance('one');
  const other = await advance('two');
  const {clientId} = await send(draft);
  const profile = records.get(root+'clients/'+clientId);
  assert.match(profile.notes,/^RGPD aceite em \d\d\/\d\d\/\d{4} às \d\d:\d\d$/);
  assert.equal(profile.phone,phone);
  await assert.rejects(send(draft));
  await assert.rejects(send(other,'two'));
  assert.equal(records.has(root+'student_access/two'),false);
  assert.deepEqual(records.get(root+'clients/'+clientId),profile);
});

test('finishing a login retires older device tickets and uses only the service clock',async t=>{
  const {send,records} = setup(t);
  const old = await send({action:'begin',phone});
  const current = await send({action:'begin',phone});
  const verify = {action:'verify',value:'0123',confirmedAt:99999999};
  await send({...verify,ticket:current.ticket});
  assert.equal(records.get(grantKey).confirmedAt,1000);
  await assert.rejects(send({...verify,ticket:old.ticket}));
});

test('trusted access counts for a retry and returning device without a redundant link write',async t=>{
  const {send,counts,records} = setup(t);
  const started = await send({action:'begin',phone});
  const proof = {action:'verify',ticket:started.ticket};
  assert.deepEqual(counts,{reads:5,writes:0,links:0});
  assert.deepEqual(await send({...proof,value:'9999'}),{mode:'invalid'});
  assert.deepEqual(counts,{reads:7,writes:1,links:0});
  assert.deepEqual(await send({...proof,value:'0123'}),{clientId:'a'});
  assert.deepEqual(counts,{reads:14,writes:4,links:1});
  assert.equal(records.get(root+'portal_members/one').clientId,'a');
  await send({action:'lock'});
  const next = await send({action:'begin',hint:'a'});
  assert.deepEqual(await send({action:'verify',ticket:next.ticket,value:'0123'}),{clientId:'a'});
  assert.deepEqual(counts,{reads:27,writes:7,links:1});
});

test('studio membership is checked at commit time, including after a PIN challenge',async t=>{
  const {send,records} = setup(t);
  const {ticket} = await send({action:'begin',phone});
  records.set('pt_accounts/'+studioId,{uid:studioId,status:'PENDING'});
  await assert.rejects(send({action:'verify',ticket,value:'0123'}));
  assert.equal(records.has(grantKey),false);
  assert.equal(records.get(root+'portal_members/one').clientId,undefined);
});
