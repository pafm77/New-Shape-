import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savePortalWeek} from '../student-week-emulator.mjs';
import {studentWeekDigest,studentBookingIds} from '../src/services/bookingChanges.ts';

// Decision tests use a strict memory store. Rules, SDK retries and independent
// trainer/student sessions are covered by the separate emulator jobs.
const clientId = 'a';
const studioId = 'pt';
const weekKey = '2026-W51';
const booking = {id:'old',clientId,weekKey,userId:studioId,sessionId:'one',status:'CONFIRMED',requestedAtMillis:22};
const slot = {userId:studioId,weekKey,startMillis:Date.now()+3600000,capacity:4,dayOfWeek:1,bookedCount:1};
const base = {studioId,clientId,weekKey,selected:['one'],unavailable:false,digest:await studentWeekDigest([])};
const stamp = ()=>123;
function fixture() {
  const values = new Map([
    ['clients/a',{userId:studioId,active:true}],
    ['settings/studio',{userId:studioId,clientsCanEdit:true,cutoffMinutes:5}],
    ['weeks/'+weekKey,{userId:studioId,weekKey,published:true}],
    ['sessions/one',{...slot}], ['sessions/two',{...slot,dayOfWeek:2,bookedCount:0}]
  ]);
  const writes = [];
  const reads = [];
  const counts = {queries:0,documents:0};
  let beforeTransaction;
  const snapshot = path=>({id:path.split('/').pop(),exists:values.has(path),data:()=>values.get(path)});
  const db = {
    doc(path) {
      assert.equal(path,'users/pt');
      return {collection:name=>({
        doc:id=>name+'/'+id,
        where:(...args)=>{
          assert.equal(name,'bookings');
          assert.deepEqual(args,['clientId','==',clientId]);
          return {where:(...week)=>{
            assert.deepEqual(week,['weekKey','==',weekKey]);
            return {get:async options=>{
              assert.equal(options.source,'server');
              const docs = [...values.keys()].filter(k=>k.startsWith('bookings/')).map(snapshot);
              counts.queries++;
              counts.documents+=docs.length;
              return {docs};
            }};
          }};
        }
      })};
    },
    async runTransaction(work) {
      beforeTransaction?.();
      return work({
        get:async path=>{assert.equal(writes.length,0);reads.push(path);return snapshot(path);},
        set:(path,data)=>writes.push(['set',path,data]),
        update:(path,data)=>writes.push(['update',path,data]),
        delete:path=>writes.push(['delete',path])
      });
    }
  };
  return {values,writes,reads,counts,interleave:fn=>{beforeTransaction=fn;},
    save:options=>savePortalWeek(db,{...base,...options},stamp,settings=>settings.cutoffMinutes)};
}

test('invalid inputs never reach the database',async()=>{
  for (const change of [{clientId:'a/b'},{weekKey:'..'},{studioId:'studio/path'},{digest:null},
    {selected:['one','one']},{selected:['one/other']},{selected:[1]}, {unavailable:true}]) {
    assert.deepEqual(await savePortalWeek(null,{...base,...change},stamp,()=>0),{saved:false});
  }
});

test('server decisions use current session, publication, profile and trainer settings',async()=>{
  for (const [key,change] of [
    ['weeks/'+weekKey,{published:false}],['weeks/'+weekKey,{weekKey:'other'}],
    ['settings/studio',{clientsCanEdit:false}],['settings/studio',{cutoffMinutes:90}],
    ['clients/a',{active:false}],['clients/a',{userId:'other'}],
    ['sessions/one',{ptPrivatePersonal:true}],['sessions/one',{capacity:1}],
    ['sessions/one',{note:'Personalizado'}],['sessions/one',{weekKey:'2026-W52'}],
    ['sessions/one',{startMillis:0}],['sessions/one',{userId:'other'}]
  ]) {
    const {save,values,writes} = fixture();
    Object.assign(values.get(key),change);
    assert.deepEqual(await save(),{saved:false});
    assert.deepEqual(writes,[]);
  }
});

test('session limits and duplicate days are checked without trusting a supplied count',async()=>{
  for (const restricted of [true,false]) {
    const {save,values,writes} = fixture();
    if (restricted) values.get('clients/a').weeklySessionLimit=1;
    else values.get('sessions/two').dayOfWeek=1;
    assert.deepEqual(await save({selected:['one','two'],weeklySessionLimit:2}),{saved:false});
    assert.deepEqual(writes,[]);
  }
  const {save,writes} = fixture();
  assert.deepEqual(await save({selected:['one','two'],status:'CONFIRMED',bookedCount:100}),{saved:true});
  assert.equal(writes.length,2);
  assert.deepEqual(writes.map(r=>r[2].status),['PENDING','PENDING']);
  assert.notEqual(writes[0][1],writes[1][1]);
});

test('a concurrent trainer insertion takes precedence over stale unavailability',async()=>{
  const {interleave,save,values,writes} = fixture();
  const [id] = await studentBookingIds(studioId,weekKey,clientId,[],1);
  interleave(()=>values.set('bookings/'+id,{...booking,id}));
  assert.deepEqual(await save({selected:[],unavailable:true}),{saved:false});
  assert.deepEqual(writes,[]);
});

test('a concurrent confirmation or attendance change invalidates the displayed selection',async()=>{
  for (const change of [{status:'CONFIRMED'},{attendanceStatus:'PRESENT'},{makeup:true}]) {
    const {save,interleave,values,writes} = fixture();
    const old = {...booking,status:'PENDING'};
    values.set('bookings/old',old);
    interleave(()=>values.set('bookings/old',{...old,...change}));
    assert.deepEqual(await save({selected:[],digest:await studentWeekDigest([old])}),{saved:false});
    assert.deepEqual(writes,[]);
  }
});

test('a valid cancellation adjusts occupancy once and excludes private bookings',async()=>{
  const {save,values,writes,reads} = fixture();
  values.set('bookings/old',booking);
  values.set('bookings/private',{...booking,id:'private',sessionId:'two'});
  values.get('sessions/two').ptPrivatePersonal=true;
  const result = await save({selected:[],digest:await studentWeekDigest([booking])});
  assert.equal(result.saved,true);
  assert.equal(reads.filter(r=>r==='sessions/one').length,1);
  assert.deepEqual(writes.map(([op,key,d])=>[op,key,d.bookedCount ?? d.status]),
    [['update','sessions/one',0],['update','bookings/old','CANCELLED']]);
});

test('a no-op week does not write or clear an unrelated reply',async()=>{
  const {save,values,writes} = fixture();
  values.set('bookings/old',booking);
  const digest = await studentWeekDigest([booking]);
  assert.deepEqual(await save({digest}),{saved:true});
  values.set('week_responses/'+weekKey+'_a',{userId:studioId,weekKey,clientId:'other'});
  assert.deepEqual(await save({digest}),{saved:false});
  assert.deepEqual(writes,[]);
});

test('one weekly query and no duplicate reads or writes inside each transaction attempt',async()=>{
  const pending = {...booking,status:'PENDING'};
  const personal = {...booking,id:'private',sessionId:'two'};
  const answer = {weekKey,clientId,userId:studioId,status:'UNAVAILABLE'};
  // The totals below count calls inside one transaction attempt, excluding
  // the initial query and any rule checks. They do not predict billing.
  const cases = [
    {rows:[],selected:['one'],expected:[6,1]},
    {rows:[],selected:['one','two'],expected:[8,2]},
    {rows:[pending],selected:['one'],expected:[7,0]},
    {rows:[pending],selected:[],expected:[7,1]},
    {rows:[booking],selected:[],expected:[7,2]},
    {rows:[booking],selected:['two'],expected:[8,3]},
    {rows:[booking],selected:[],unavailable:true,expected:[7,3]},
    {rows:[],selected:[],unavailable:true,answer,expected:[5,0]},
    {rows:[],selected:['one'],answer,expected:[6,2]},
    {rows:[booking],selected:[],screen:[pending],stale:true,expected:[7,0]},
    {rows:[personal,booking],selected:[],unavailable:true,screen:[booking],expected:[9,3]},
  ];
  for (const c of cases) {
    const {values,writes,reads,save,counts} = fixture();
    if (c.answer) values.set('week_responses/'+weekKey+'_a',c.answer);
    for (const row of c.rows) values.set('bookings/'+row.id,row);
    if (c.rows.includes(personal)) values.get('sessions/two').ptPrivatePersonal=true;
    const digest = await studentWeekDigest(c.screen ?? c.rows,!!c.answer && !c.unavailable);
    const result = await save({selected:c.selected,unavailable:c.unavailable ?? false,digest});
    assert.equal(result.saved,!c.stale);
    assert.deepEqual(counts,{queries:1,documents:c.rows.length});
    assert.equal(new Set(reads).size,reads.length);
    assert.equal(new Set(writes.map(r=>r[1])).size,writes.length);
    assert.deepEqual([reads.length,writes.length],c.expected);
  }
});

test('the last place is rechecked when requesting a new slot, not when keeping or leaving it',async()=>{
  for (const count of [4,5,-1,'bad']) {
    const {save,values,interleave,writes} = fixture();
    interleave(()=>{ values.get('sessions/one').bookedCount=count; });
    assert.deepEqual(await save(),{saved:false});
    assert.deepEqual(writes,[]);
  }
  for (const selected of [['one'],[]]) {
    const {save,values,writes} = fixture();
    values.set('bookings/old',booking);
    values.get('sessions/one').bookedCount=4;
    assert.deepEqual(await save({selected,digest:await studentWeekDigest([booking])}),{saved:true});
    if (selected.length) assert.deepEqual(writes,[]);
    else assert.equal(writes[0][2].bookedCount,3);
  }
  const {save,values,writes} = fixture();
  delete values.get('sessions/one').bookedCount;
  assert.deepEqual(await save(),{saved:true});
  assert.equal(writes.length,1);
  assert.equal(writes[0][2].status,'PENDING');
});

test('a stale device cannot clear a newer unavailability decision and a refreshed device can rebook',async()=>{
  const {save,values,interleave,writes} = fixture();
  const reply = 'week_responses/'+weekKey+'_a';
  interleave(()=>values.set(reply,{weekKey,clientId,userId:studioId,status:'UNAVAILABLE'}));
  assert.deepEqual(await save(),{saved:false});
  assert.deepEqual(await save({selected:[]}),{saved:false});
  assert.deepEqual(writes,[]);
  assert.deepEqual(await save({digest:await studentWeekDigest([],true)}),{saved:true});
  assert.deepEqual(writes[0],['delete',reply]);
  assert.equal(writes[1][2].status,'PENDING');
});

// Exercise the real service with two public slots. The expected decision only
// depends on the displayed answer and whether a NEW request would enter a full
// session. Check the final documents independently of the planning code.
test('weekly decisions preserve availability, identities and occupancy across 10,830 combinations',async()=>{
  const ids = ['one','two'];
  const reply = 'week_responses/'+weekKey+'_a';
  const options = [];
  for (const status of [null,'PENDING','CONFIRMED','ALTERED','CANCELLED']) {
    for (const count of [undefined,0,3,4]) {
      if (status!=='CONFIRMED' || count!==0) options.push({status,count});
    }
  }
  const totals = {saved:0,refused:0,unchanged:0};
  for (const left of options) for (const right of options) {
    const pair = [left,right];
    const rows = pair.map(({status},i)=>({...booking,id:'prior'+i,sessionId:ids[i],status}))
      .filter(b=>b.status);
    const live = rows.filter(b=>b.status!=='CANCELLED');
    const digests = await Promise.all([false,true].map(seen=>studentWeekDigest(live,seen)));
    const enteringFull = id=>pair[ids.indexOf(id)].count===4 && !live.some(b=>b.sessionId===id);
    for (const selected of [null,[],['one'],['two'],ids]) {
      const unavailable = selected===null;
      for (const status of [null,'REMINDED','UNAVAILABLE']) for (const seen of [false,true]) {
        const {values,save,reads,writes,counts} = fixture();
        if (status) values.set(reply,{userId:studioId,clientId,weekKey,status});
        for (const row of rows) values.set('bookings/'+row.id,{...row});
        pair.forEach(({count},i)=>{
          const session = values.get('sessions/'+ids[i]);
          if (count===undefined) delete session.bookedCount;
          else session.bookedCount=count;
        });
        const digest = digests[!unavailable && seen ? 1 : 0];
        const {saved} = await save({selected:selected ?? [],unavailable,digest});
        const stale = !unavailable && seen!==(status==='UNAVAILABLE');
        assert.equal(saved,!stale && !selected?.some(enteringFull));
        assert.deepEqual(counts,{queries:1,documents:rows.length});
        assert.equal(new Set(reads).size,reads.length);
        assert.equal(new Set(writes.map(r=>r[1])).size,writes.length);
        if (!saved) {
          totals.refused++;
          assert.equal(writes.length,0);
          continue;
        }
        totals.saved++;
        if (!writes.length) totals.unchanged++;
        for (const [operation,path,data] of writes) {
          if (operation==='delete') assert.ok(values.delete(path));
          else if (operation==='update') Object.assign(values.get(path),data);
          else {
            assert.ok(!values.has(path));
            values.set(path,data);
          }
        }
        assert.equal(values.get(reply)?.status,unavailable?'UNAVAILABLE':undefined);
        const remaining = [...values].filter(([path,row])=>
          path.startsWith('bookings/') && row.status!=='CANCELLED').map(([,row])=>row);
        assert.deepEqual(remaining.map(r=>r.sessionId).sort(),selected ?? []);
        const changed = live.some(b=>['CONFIRMED','ALTERED'].includes(b.status));
        for (const row of remaining) {
          const existing = live.find(b=>b.sessionId===row.sessionId);
          assert.equal(row.status,existing?.status ?? (changed?'ALTERED':'PENDING'));
          if (existing) assert.equal(row.id,existing.id);
        }
        pair.forEach(({status,count},i)=>{
          const freed = status==='CONFIRMED' && !selected?.includes(ids[i]);
          assert.equal(values.get('sessions/'+ids[i]).bookedCount,freed && count!==undefined?count-1:count);
        });
      }
    }
  }
  assert.deepEqual(totals,{saved:6054,refused:4776,unchanged:489});
});
