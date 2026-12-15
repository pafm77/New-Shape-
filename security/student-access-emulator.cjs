'use strict';
// Trusted side of the disposable web sandbox. Never expose this adapter to
// production. Emulator ID tokens and simulated phone proofs are not real IDs.
const {randomBytes} = require('node:crypto');
const {requireSyntheticTestTarget} = require('../scripts/firestore-test-target.cjs');
const {establishStudentBinding,versionOf} = require('./student-binding-prototype.cjs');

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const validPhone = value => typeof value === 'string' && /^[92][0-9]{8}$/.test(value);
const lifetime = 5 * 60 * 1000;
const unavailable = () => { throw Error('Access unavailable'); };

async function authRequest(method, body) {
  const res = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:' +
    method + '?key=demo-new-shape-fake-api-key', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  if (!res.ok) { await res.body?.cancel(); return null; }
  return res.json();
}

async function memberFor(token) {
  if (!token || token.length > 8192) return unavailable();
  const result = await authRequest('lookup', {idToken:token});
  const account = result?.users?.[0];
  if (!validId(account?.localId) || account.disabled ||
      !account.email?.endsWith('@portal.newshape.local')) return unavailable();
  return account.localId;
}

async function studioContext(db, studioId, uid, tx = null) {
  if (!validId(studioId) || !validId(uid) || uid === studioId) return unavailable();
  const studio = db.doc('users/' + studioId);
  const read = ref => tx ? tx.get(ref) : ref.get({source:'server'});
  const memberRef = studio.collection('portal_members').doc(uid);
  const [member, settings, pt] = await Promise.all([
    read(memberRef), read(studio.collection('settings').doc('studio')),
    read(db.doc('pt_accounts/' + studioId))
  ]);
  const code = settings.data()?.studentPortalCode;
  if (typeof code !== 'string' || code.length < 8 || member.data()?.memberUid !== uid ||
      member.data()?.userId !== studioId || member.data()?.inviteCode !== code ||
      pt.data()?.uid !== studioId || pt.data()?.status !== 'APPROVED') return unavailable();
  return {studio,memberRef,linkedId:member.data().clientId};
}

async function resolvePhone(studio, phone) {
  if (!validPhone(phone)) return unavailable();
  // Query common legacy spellings in one bounded request. Never rewrite a
  // stored number or select an arbitrary record when multiple variants exist.
  const groups = phone.match(/.{3}/g);
  const variants = ['', '+351', '351', '00351', '+351 ', '351 ', '00351 ']
    .flatMap(prefix => [phone,groups.join(' '),groups.join('-')].map(number=>prefix+number));
  const results = await studio.collection('clients').where('phone','in',variants)
    .limit(2).get({source:'server'});
  if (results.size > 1) return unavailable();
  const profile = results.docs[0];
  if (profile && (profile.data().active !== true || !validId(profile.id))) return unavailable();
  return profile;
}

// Short-lived, one-use capabilities never include the PIN, profile or token
// in the response. A ticket only works in the Auth session which requested it.
function createAccessService({serverTimestamp, now = Date.now, saveWeek}) {
  const tickets = new Map();
  const windows = new Map();
  function limit(key, ceiling) {
    const current = now();
    for (const [k,v] of windows) if (v.until <= current) windows.delete(k);
    if (!windows.has(key)) {
      if (windows.size >= 1000) return unavailable();
      windows.set(key,{count:0,until:current+lifetime});
    }
    if (++windows.get(key).count > ceiling) return unavailable();
  }
  function issue(data) {
    for (const [key,old] of tickets) if (old.until <= now()) tickets.delete(key);
    if (tickets.size >= 500) return unavailable();
    const ticket = randomBytes(32).toString('hex');
    tickets.set(ticket,{...data, until:now()+lifetime, attempts:0});
    return {ticket,mode:data.mode};
  }
  function forgetTickets(studio,uid) {
    for (const [key,info] of tickets) {
      if (info.uid === uid && info.studioId === studio.id) tickets.delete(key);
    }
  }
  async function lock(db,studio,uid) {
    forgetTickets(studio,uid);
    const ref = studio.collection('student_access').doc(uid);
    await db.runTransaction(async tx => {
      const grant = (await tx.get(ref)).data();
      if (grant?.active === true && grant.locked !== true) tx.update(ref,{locked:true});
    });
    return {locked:true};
  }
  async function begin(db,studio, uid, body) {
    let profile;
    const grant = (await studio.collection('student_access').doc(uid).get({source:'server'})).data();
    if (grant && grant.active !== true) return unavailable();
    if (grant && grant.locked !== true) await lock(db,studio,uid);
    if (body.hint) {
      // A shortcut can reopen the PIN prompt only on a previously linked device.
      if (!validId(body.hint) || grant?.clientId !== body.hint) return {mode:'phone'};
      profile = await studio.collection('clients').doc(body.hint).get({source:'server'});
      if (!profile.data()?.loginPinHash) return {mode:'phone'};
    } else {
      profile = await resolvePhone(studio,body.phone);
      if (grant && grant.clientId !== profile?.id) return unavailable();
    }
    const match = profile?.data();
    const version = match ? versionOf(match) : 0;
    if (version === null) return unavailable();
    const data = {uid,studioId:studio.id,clientId:profile?.id,phone:match?.phone ?? body.phone,version};
    if (match?.loginPinHash) return issue({...data,mode:'pin'});
    if (!validPhone(body.phone)) return unavailable();
    // Only the local Auth emulator receives these requests. No SMS provider.
    limit('phone:'+studio.id+':'+body.phone, 3);
    const phoneNumber = '+351' + body.phone;
    const proof = await authRequest('sendVerificationCode',{phoneNumber,recaptchaToken:'emulator-only'});
    if (!proof?.sessionInfo) return unavailable();
    return issue({...data,mode:'code',phoneNumber,sessionInfo:proof.sessionInfo});
  }
  // Confirm the invitation inside the same transaction that issues access.
  // Never rely on the optional member reference as proof of identity.
  async function linkProfile(db,tx,studio,uid,clientId) {
    const {memberRef,linkedId} = await studioContext(db,studio.id,uid,tx);
    if (linkedId !== clientId) tx.update(memberRef,{clientId,updatedAt:serverTimestamp()});
  }
  async function verify(db, studio, info, value) {
    const {uid:memberUid,studioId,clientId,phone,version} = info;
    if (info.mode === 'pin') {
      if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return null;
      const verified = await establishStudentBinding(db,{studioId,clientId,memberUid},value,now,
        {phone,version,confirmedAt:serverTimestamp(),
          link:tx=>linkProfile(db,tx,studio,memberUid,clientId)});
      return verified ? {clientId} : null;
    }
    if (info.mode !== 'code' || typeof value !== 'string' || !/^\d{6}$/.test(value)) return null;
    const result = await authRequest('signInWithPhoneNumber',{sessionInfo:info.sessionInfo,code:value});
    if (result?.phoneNumber !== info.phoneNumber) return null;
    if (!clientId) return issue({studioId,uid:memberUid,phone,mode:'register'});
    const ref = studio.collection('clients').doc(clientId);
    const grant = studio.collection('student_access').doc(memberUid);
    await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      const previous = (await tx.get(grant)).data();
      if (current?.active !== true || current.phone !== phone || current.loginPinHash ||
          versionOf(current) !== version || (previous && (previous.clientId !== clientId ||
          previous.active !== true || versionOf(previous) === null || versionOf(previous) > version)))
        return unavailable();
      await linkProfile(db,tx,studio,memberUid,clientId);
      tx.set(grant,{clientId,active:true,locked:false,accessVersion:version,confirmedAt:serverTimestamp()},{merge:true});
    });
    return {clientId,setup:true};
  }
  async function register(db,studio,info,body) {
    if (info.mode !== 'register' || info.phone !== body.phone ||
        typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100 ||
        body.consent !== true || (body.hash !== undefined &&
          (typeof body.hash !== 'string' || !/^pbkdf2_sha256\$50000\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(body.hash)))) return unavailable();
    if (await resolvePhone(studio,info.phone)) return unavailable();
    const consent = new Intl.DateTimeFormat('pt-PT',{
      timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',hourCycle:'h23'
    }).formatToParts(new Date(now()));
    const part = field => consent.find(item=>item.type===field).value;
    const notes = 'RGPD aceite em ' + [part('day'),part('month'),part('year')].join('/') +
      ' às ' + part('hour') + ':' + part('minute');
    const ref = studio.collection('clients').doc();
    const grant = studio.collection('student_access').doc(info.uid);
    // Make two simultaneous self-registrations for one telephone conflict.
    const {createHash} = require('node:crypto');
    const key = createHash('sha256').update(studio.id+'|'+info.phone).digest('hex');
    const reservation = studio.collection('student_registrations').doc(key);
    await db.runTransaction(async tx => {
      if ((await tx.get(reservation)).exists || (await tx.get(grant)).exists) return unavailable();
      await linkProfile(db,tx,studio,info.uid,ref.id);
      tx.set(reservation,{clientId:ref.id});
      tx.set(ref,{userId:studio.id, phone:info.phone, name:body.name.trim(),
        notes, active:true, newClient:true,
        ...(body.hash ? {loginPinHash:body.hash} : {}),
        createdAt:serverTimestamp(), updatedAt:serverTimestamp()});
      tx.set(grant,{clientId:ref.id,active:true,accessVersion:0,confirmedAt:serverTimestamp()});
    });
    return {clientId:ref.id};
  }
  async function handle(db, uid, body) {
    const {studioId, action, ticket} = body;
    // A verified device may always close its own session, even after an
    // invitation expires. This does not read settings or any student profile.
    if (!validId(studioId) || uid === studioId) return unavailable();
    if (action === 'lock') return lock(db,db.doc('users/'+studioId),uid);
    limit('uid:'+uid,30);
    if (action === 'week') {
      if (typeof saveWeek !== 'function') return unavailable();
      // The callback creates a separate, rule-bound Firestore context. Never
      // forward the administrative test context or a caller-supplied identity.
      return saveWeek(uid,body);
    }
    if (action === 'agenda') {
      // Only for the middleware. The Firestore listener itself runs with
      // member rules and will reject a missing or inactive grant.
      return {reader:uid};
    }
    if (action === 'begin') {
      const {studio} = await studioContext(db,studioId,uid);
      return begin(db,studio,uid,body);
    }
    const info = tickets.get(ticket);
    if (!info || info.until <= now() || info.uid !== uid || info.studioId !== studioId || info.busy)
      return unavailable();
    const studio = db.doc('users/'+studioId);
    info.busy = true;
    try {
      if (action === 'register') {
        tickets.delete(ticket);
        const result = await register(db,studio,info,body);
        forgetTickets(studio,uid);
        return result;
      }
      if (action !== 'verify' || info.mode === 'register') return unavailable();
      const result = await verify(db,studio,info,body.value);
      if (result?.clientId) forgetTickets(studio,uid);
      else if (result || ++info.attempts >= 5) tickets.delete(ticket);
      return result || {mode:'invalid'};
    } finally { info.busy = false; }
  }

  // Order verification and logout for each device in this single-process emulator.
  const pending = new Map();
  return async function access(db, token, body) {
    requireSyntheticTestTarget();
    limit('all',240);
    const uid = await memberFor(token);
    const previous = pending.get(uid) || Promise.resolve();
    const operation = previous.catch(() => {}).then(() => handle(db,uid,body));
    pending.set(uid,operation);
    try { return await operation; }
    finally { if (pending.get(uid) === operation) pending.delete(uid); }
  };
}

module.exports = {createAccessService, requireSyntheticTestTarget};
