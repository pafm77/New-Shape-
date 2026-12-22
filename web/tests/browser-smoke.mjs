import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { assertFixtureDeviceLocked, setFixtureStudentActive, seedPtBrowserFixtures, approvedEmail, pendingEmail, rejectedEmail, password, clientName, planTitle, otherApprovedEmail, otherClientName, otherPlanTitle, clientPhone, otherClientPhone } from './pt-browser-fixtures.mjs';
const tools = process.env.NS_TOOLS;
if (!tools) throw Error('NS_TOOLS missing');
const require = createRequire(join(tools, 'package.json'));
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:5173';
const allowed = new Set([origin, 'http://127.0.0.1:9099', 'http://127.0.0.1:8085']);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: 'web', stdio: 'inherit' });
let browser;
let stage = 'initial checks';
async function openDevice(browser, studio) {
  const device = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await device.route('**/*', route => allowed.has(new URL(route.request().url()).origin)
    ? route.continue() : route.abort());
  const tab = await device.newPage();
  await tab.goto(origin + '/aluno?pt=' + encodeURIComponent(studio) + '&code=synthetic-local-only');
  return {device,tab};
}
async function enterPhone(tab,phone) {
  await tab.getByPlaceholder('912 345 678').fill(phone);
  await tab.getByRole('button',{name:'Continuar',exact:true}).click();
}
async function deniedProfile(tab, studio, clientId) {
  const code = await tab.evaluate(async ({studio,clientId}) => {
    const {tryReadProfile} = await import('/tests/portal-probes.mjs');
    return tryReadProfile(studio,clientId);
  },{studio,clientId});
  assert.equal(code,'permission-denied');
}
async function verificationCode(phone) {
  const response = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-new-shape/verificationCodes',
    {redirect:'error',signal:AbortSignal.timeout(8000)});
  assert.equal(response.status,200);
  const codes = (await response.json()).verificationCodes;
  const entry = codes.findLast(item => item.phoneNumber === '+351'+phone);
  if (!entry || !/^\d{6}$/.test(entry.code)) throw Error('Missing local verification');
  return entry.code;
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error('Vite exited');
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, 'Local server not ready');
  browser = await chromium.launch({ args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'] });
  const blocked = [];
  const observed = new Set();
  async function desktopContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (!allowed.has(url.origin)) { blocked.push(url.origin); await route.abort(); return; }
      observed.add(url.origin);
      await route.continue();
    });
    return context;
  }
  const context = await desktopContext();
  const page = await context.newPage();
  await page.goto(origin + '/tests/sdk-smoke.html');
  await page.waitForFunction(() => document.getElementById('result')?.textContent !== 'Pendente', undefined, { timeout: 60000 });
  assert.equal(await page.locator('#result').textContent(), 'PASS');
  assert.ok(observed.has('http://127.0.0.1:9099'), 'Auth emulator traffic missing');
  assert.ok(observed.has('http://127.0.0.1:8085'), 'Firestore emulator traffic missing');
  await page.goto(origin + '/painel');
  await page.getByRole('heading', { name: 'Entrar no Painel PT' }).waitFor({ timeout: 30000 });
  await page.evaluate(async () => {
    const {checkMedalThresholds} = await import('/tests/medal-thresholds.mjs');
    checkMedalThresholds();
  });
  console.log('PASS: medal thresholds, progression and alternatives for the eighth medal');
  const studio = await seedPtBrowserFixtures(tools);
  async function signIn(email) {
    await page.getByPlaceholder('pt@newshape.pt').fill(email);
    await page.getByPlaceholder('Mínimo 6 caracteres').fill(password);
    await page.getByRole('button', {name:'Entrar com E-mail e Palavra-passe',exact:true}).click();
  }
  async function signOut() {
    await page.getByRole('button', {name:'Terminar sessão',exact:true}).filter({visible:true}).click();
    await page.getByRole('heading', {name:'Entrar no Painel PT'}).waitFor({timeout:30000});
  }
  await signIn(pendingEmail);
  await page.getByRole('heading',{name:'Registo PT enviado para confirmação'}).waitFor({timeout:30000});
  assert.equal(await page.getByRole('button',{name:'Alunos',exact:true}).filter({visible:true}).count(),0);
  await signOut();
  await signIn(approvedEmail);
  await page.locator('aside').getByRole('button',{name:'Alunos',exact:true}).click({timeout:30000});
  await page.getByRole('heading',{name:clientName,exact:true}).click({timeout:30000});
  await page.getByRole('heading',{name:clientName,exact:true}).waitFor({timeout:30000});
  await page.getByText(planTitle,{exact:true}).waitFor({timeout:30000});
  const report = page.getByRole('button',{name:'Relatório PDF',exact:true});
  await report.waitFor({timeout:30000});
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.trim()==='Relatório PDF'&&!b.disabled),undefined,{timeout:30000});
  await page.getByRole('button',{name:'Treino',exact:true}).filter({visible:true}).last().click();
  await page.getByText(planTitle,{exact:true}).first().waitFor({timeout:30000});
  await signOut();
  await signIn(pendingEmail);
  await page.getByRole('heading',{name:'Registo PT enviado para confirmação'}).waitFor({timeout:30000});
  assert.equal(await page.getByText(clientName,{exact:true}).count(),0);
  assert.equal(await page.getByText(planTitle,{exact:true}).count(),0);
  console.log('PASS: pending and approved PT login, profile and plan navigation, report readiness, sign-out and pending account separation');
  await signOut();
  async function checkTrainer(email, ownClient, ownPlan, foreignClient, foreignPlan) {
    await signIn(email);
    await page.locator('aside').getByRole('button',{name:'Alunos',exact:true}).click({timeout:30000});
    await page.getByRole('heading',{name:ownClient,exact:true}).waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignClient,{exact:true}).count(),0);
    await page.getByRole('heading',{name:ownClient,exact:true}).click({timeout:30000});
    await page.getByText(ownPlan,{exact:true}).waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignClient,{exact:true}).count(),0);
    assert.equal(await page.getByText(foreignPlan,{exact:true}).count(),0);
    // Inspect the actual report in each synthetic trainer session.
    const reportButton = page.getByRole('button',{name:'Relatório PDF',exact:true});
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.trim()==='Relatório PDF'&&!b.disabled),undefined,{timeout:30000});
    const [reportPage] = await Promise.all([
      page.waitForEvent('popup',{timeout:30000}),
      reportButton.click()
    ]);
    try {
      await reportPage.locator('.client-name').waitFor({timeout:30000});
      assert.equal(await reportPage.locator('.client-name').textContent(),ownClient);
      assert.ok((await reportPage.title()).includes(ownClient));
      assert.equal(await reportPage.getByText(foreignClient,{exact:true}).count(),0);
      assert.equal(await reportPage.getByText(foreignPlan,{exact:true}).count(),0);
      assert.equal(await reportPage.locator('.section h2').count(),3);
      await reportPage.getByText('Ainda não existem avaliações físicas registadas para este aluno.',{exact:true}).waitFor();
      const pdf = await reportPage.pdf({format:'A4',printBackground:true});
      assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
      assert.ok(pdf.length>1000,'Generated PDF unexpectedly small');
    } finally { await reportPage.close(); }
    await page.getByRole('button',{name:'Treino',exact:true}).filter({visible:true}).last().click();
    await page.getByText(ownPlan,{exact:true}).first().waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignPlan,{exact:true}).count(),0);
    await signOut();
  }
  await checkTrainer(otherApprovedEmail,otherClientName,otherPlanTitle,clientName,planTitle);
  await checkTrainer(approvedEmail,clientName,planTitle,otherClientName,otherPlanTitle);
  console.log('PASS: two approved synthetic trainers, same document IDs in separate namespaces, profile and training isolation after account switching');
  await signIn(rejectedEmail);
  await page.getByRole('heading',{name:'Registo não autorizado'}).waitFor({timeout:30000});
  assert.equal(await page.getByRole('button',{name:'Alunos',exact:true}).filter({visible:true}).count(),0);
  for (const name of [clientName,planTitle,otherClientName,otherPlanTitle]) {
    assert.equal(await page.getByText(name,{exact:true}).count(),0);
  }
  await signOut();
  console.log('PASS: rejected synthetic PT cannot enter panel after approved sessions');
  // Exercise the real student portal through the existing trainer's student view.
  // Synthetic accounts and records only; the local-only route guard remains active.
  async function dismissChristmasPopupIfVisible(tab) {
    const closeBtn = tab.getByTestId('christmas_popup_close_btn');
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
      await closeBtn.waitFor({ state: 'hidden', timeout: 10000 });
    }
  }
  async function checkAchievements(email, ownClient, phone) {
    stage = 'achievements: sign in';
    await signIn(email);
    stage = 'achievements: open clients';
    await page.locator('aside').getByRole('button',{name:'Alunos',exact:true}).click({timeout:30000});
    stage = 'achievements: client heading';
    await page.getByRole('heading',{name:ownClient,exact:true}).waitFor({timeout:30000});
    stage = 'achievements: student preview';
    await page.locator('aside').getByRole('button',{name:'Vista Aluno',exact:true}).click();
    await page.getByRole('button',{name:'Área do Aluno',exact:true}).click();
    await page.getByPlaceholder('912 345 678').fill(phone);
    await page.getByRole('button',{name:'Continuar',exact:true}).click();
    stage = 'achievements: skip PIN';
    await page.getByRole('button',{name:'Agora não · Entrar sem PIN',exact:true}).click({timeout:30000});
    const toggle=page.getByTestId('student_home_achievements');
    const details=page.locator('#student-home-achievements');
    stage = 'achievements: wait toggle attached';
    await toggle.waitFor({state:'attached',timeout:30000});
    stage = 'achievements: dismiss seasonal popup';
    await dismissChristmasPopupIfVisible(page);
    stage = 'achievements: student greeting';
    await page.getByRole('heading',{name:'Olá, '+ownClient.split(' ')[0]+'!',exact:true}).waitFor({timeout:30000});
    await toggle.waitFor({timeout:30000});
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await details.isVisible(),false);
    stage = 'achievements: expand';
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    stage = 'achievements: medal heading';
    await details.getByRole('heading',{name:'Conquistas & Medalhas',exact:true}).waitFor({timeout:30000});
    await details.getByText('Medalhas calculadas com o histórico disponível. Os resultados podem estar incompletos quando faltam dados.',{exact:true}).waitFor();
    for (const medal of ['Primeiro Passo','Em Ritmo','Dedicação Total','Lenda New Shape','Ritmo Certo','Mês Perfeito','Quebra-Recordes','Foco & Evolução']) {
      await details.getByText(medal,{exact:true}).waitFor();
    }
    stage = 'achievements: zero count';
    await details.getByText('0/8',{exact:true}).waitFor();
    const load=details.getByRole('button',{name:'Carregar dados de treino e avaliação',exact:true});
    if (await load.isVisible()) {
      stage = 'achievements: load more';
      await load.click();
      await load.waitFor({state:'hidden',timeout:30000});
      await details.getByText('0/8',{exact:true}).waitFor();
    }
    stage = 'achievements: collapse and reopen';
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await details.isVisible(),false);
    await toggle.click();
    await details.getByText('0/8',{exact:true}).waitFor();
    // Leave expanded before sign-out; the next synthetic account must start closed.
    stage = 'achievements: sign out';
    await signOut();
  }
  await checkAchievements(approvedEmail,clientName,clientPhone);
  await checkAchievements(otherApprovedEmail,otherClientName,otherClientPhone);
  console.log('PASS: student home achievements open/close/reopen, eight medals, empty history, optional data load, reset after account switch');
  stage = 'fresh student device';
  // External student path, separate from the trainer's student preview.
  await page.goto(origin + '/aluno?pt=' + encodeURIComponent(studio) + '&code=synthetic-local-only&cid=pin-client');
  const pin = page.getByPlaceholder('••••', {exact:true});
  const submitPin = page.getByRole('button',{name:'Entrar com PIN',exact:true});
  const home = page.getByTestId('student_home_achievements');
  await enterPhone(page,'900000003');
  stage = 'initial challenge';
  await pin.waitFor();
  stage = 'pre-confirmation isolation';
  await deniedProfile(page,studio,'pin-client');
  stage = 'incorrect PIN';
  await pin.fill('1234');
  await submitPin.click();
  await page.getByText(/PIN incorreto/).waitFor();
  assert.equal(await home.count(),0);
  const linkTime = () => page.evaluate(async studioId=>{
    const {confirmedLinkTime} = await import('/tests/portal-probes.mjs');
    return confirmedLinkTime(studioId,'pin-client');
  },studio);
  stage = 'correct PIN';
  await pin.fill('0123');
  const verified = page.waitForResponse(res=>res.url()===origin+'/__ns/student' &&
    res.request().postDataJSON().action==='verify');
  await submitPin.click();
  const response = await verified;
  stage = 'verification service response';
  assert.ok(response.ok());
  stage = 'verification result';
  assert.equal((await response.json()).clientId,'pin-client');
  stage = 'profile permission after verification';
  const allowedProfile = await page.evaluate(async uid=>{
    const {tryReadProfile} = await import('/tests/portal-probes.mjs');
    return tryReadProfile(uid,'pin-client');
  },studio);
  assert.equal(allowedProfile,'read');
  stage = 'first device binding';
  const originalTime = await linkTime();
  assert.ok(Number.isFinite(originalTime));
  stage = 'first home after verification';
  await home.waitFor({state:'attached',timeout:30000});
  await dismissChristmasPopupIfVisible(page);
  await home.click();
  stage = 'authorized agenda filter';
  const filtered = await page.evaluate(async studioId=>{
    const {auth} = await import('/src/firebase.ts');
    const {createPortalAccess} = await import('/src/services/portalAccess.ts');
    const access = createPortalAccess(studioId,auth.currentUser.uid);
    return new Promise(resolve=>{
      const finish = result => { clearTimeout(timer); stop(); resolve(result); };
      const timer = setTimeout(()=>finish(false),12000);
      const stop = access.subscribeAgenda(
        rows=>finish(rows.map(row=>row.id).sort().join(',')==='bookable,ui-past'),
        ()=>finish(false)
      );
    });
  },studio);
  assert.equal(filtered,true);
  stage = 'medal request';
  await page.locator('#student-home-achievements').getByText('1/8',{exact:true}).waitFor();
  const medals = page.locator('#student-home-achievements');
  const more = medals.getByRole('button',{name:'Carregar dados de treino e avaliação',exact:true});
  await more.click();
  await more.waitFor({state:'hidden'});
  await medals.getByText('3/8',{exact:true}).waitFor();
  await home.click();
  await home.click();
  assert.equal(await more.count(),0);
  await medals.getByText('3/8',{exact:true}).waitFor();

  // Replay the old and selective reads against the same disposable records.
  // Count returned documents, not billed operations or network requests.
  const comparison = await page.evaluate(async uid => {
    const repo = await import('/src/services/firestoreRepository.ts');
    const { trainingReads } = await import('/src/services/secondaryBundleDemand.ts');
    const clientId = 'pin-client';
    const queries = {
      training: async () => {
        const result = await repo.fetchTrainingBundle(uid, {scopedClientId:clientId});
        return [...result.workoutPlans, ...result.workoutPlanItems];
      },
      workoutLogs: () => repo.fetchWorkoutLogs(uid,clientId),
      feedback: () => repo.fetchWorkoutFeedback(uid,clientId),
      assessments: () => repo.fetchAssessmentsBundle(uid,clientId),
    };
    async function read(keys) {
      return Object.fromEntries(await Promise.all(keys.map(async key => [key,await queries[key]()])));
    }
    const before = await read(['training','workoutLogs','feedback','assessments']);
    const after = await read(trainingReads('achievements'));
    const count = data => Object.values(data).reduce((n,list)=>n+list.length,0);
    return {
      before:count(before), after:count(after),
      equal:['feedback','workoutLogs','assessments'].every(key =>
        JSON.stringify(before[key]) === JSON.stringify(after[key])),
    };
  }, studio);
  assert.deepEqual(comparison,{before:30,after:9,equal:true});
  console.log('PASS: synthetic medal inputs identical, 30 vs 9 documents returned');
  assert.equal(await page.evaluate(() => localStorage.getItem('newshape_pin_ok_pin-client')),null);
  stage = 'returning device';
  await page.reload();
  await submitPin.waitFor();
  assert.equal(await home.count(),0);
  await deniedProfile(page,studio,'pin-client');
  console.log('PASS: external synthetic portal, PIN confirmation, earned medal and fresh challenge after reload');
  await pin.fill('0123');
  await submitPin.click();
  await home.waitFor();
  stage = 'link unchanged after second confirmation';
  assert.equal(await linkTime(),originalTime);
  stage = 'new mobile device';
  const mobile = await openDevice(browser,studio);
  await enterPhone(mobile.tab,'+351 900 000 003');
  stage = 'mobile PIN challenge';
  await mobile.tab.getByPlaceholder('••••',{exact:true}).fill('0123');
  await mobile.tab.getByRole('button',{name:'Entrar com PIN',exact:true}).click();
  stage = 'mobile home';
  await mobile.tab.getByTestId('student_home_achievements').waitFor();
  await deniedProfile(mobile.tab,studio,'ui-client');
  const weekAction = (tab,action)=>tab.evaluate(async args=>{
    const {testBooking} = await import('/tests/portal-probes.mjs');
    return testBooking(args.studio,args.action);
  },{studio,action});
  stage = 'concurrent booking requests from two devices';
  const results = await Promise.all([weekAction(page,'request'),weekAction(mobile.tab,'request')]);
  assert.deepEqual(results.sort(),['conflict','saved']);
  stage = 'one pending booking across both devices';
  assert.deepEqual(await weekAction(page,'read'),{statuses:['PENDING'],unavailable:false});
  stage = 'weekly unavailability from a second device';
  assert.deepEqual(await weekAction(mobile.tab,'unavailable'),{statuses:[],unavailable:true});
  assert.deepEqual(await weekAction(page,'unavailable'),{statuses:[],unavailable:true});
  stage = 'stale selection cannot clear unavailability';
  assert.equal(await weekAction(page,'request'),'conflict');
  assert.deepEqual(await weekAction(page,'read'),{statuses:[],unavailable:true});
  stage = 'new booking clears observed unavailability';
  assert.equal(await weekAction(page,'rebook'),'saved');
  assert.deepEqual(await weekAction(mobile.tab,'read'),{statuses:['PENDING'],unavailable:false});
  stage = 'student cancels the pending booking';
  assert.deepEqual(await weekAction(mobile.tab,'cancel'),{statuses:[],unavailable:false});
  stage = 'separate trainer session for concurrent decisions';
  // Separate storage, cookies and browser session from both student devices.
  async function openTrainer(context) {
    const tab = await context.newPage();
    await tab.goto(origin+'/painel');
    await tab.getByPlaceholder('pt@newshape.pt').fill(approvedEmail);
    await tab.getByPlaceholder('Mínimo 6 caracteres').fill(password);
    await tab.getByRole('button',{name:'Entrar com E-mail e Palavra-passe',exact:true}).click();
    await tab.locator('aside').getByRole('button',{name:'Alunos',exact:true}).waitFor();
    return tab;
  }
  const trainerContext = await desktopContext();
  const trainer = await openTrainer(trainerContext);
  stage = 'manual booking across independent trainer sessions';
  assert.equal(await weekAction(mobile.tab,'manual'),'auth-changed');
  const secondContext = await desktopContext();
  const secondTrainer = await openTrainer(secondContext);
  const competing = await Promise.all([weekAction(trainer,'manual'),weekAction(secondTrainer,'manual')]);
  assert.deepEqual(competing.sort(),['conflict','saved']);
  assert.deepEqual(await weekAction(page,'read'),{statuses:['CONFIRMED'],unavailable:false});
  assert.equal(await weekAction(secondTrainer,'count'),1);
  await weekAction(trainer,'removeManual');
  assert.equal(await weekAction(secondTrainer,'count'),0);
  await secondContext.close();
  console.log('PASS: independent trainer sessions confirm only once and a student cannot submit as trainer');
  stage = 'student submits after trainer sign-in';
  assert.equal(await weekAction(mobile.tab,'request'),'saved');
  stage = 'trainer sees pending request';
  assert.deepEqual(await weekAction(trainer,'remember'),['PENDING']);
  stage = 'student sees pending request';
  assert.deepEqual(await weekAction(mobile.tab,'remember'),['PENDING']);
  stage = 'trainer confirmation races student withdrawal';
  const [accepted,withdrawn] = await Promise.all([
    weekAction(trainer,'confirm'),weekAction(mobile.tab,'cancelPrior')
  ]);
  const kinds = ['saved','conflict','permission-denied','aborted','failed-precondition','not-found',
    'unavailable','service-denied','auth-changed','busy','timeout','unexpected'];
  const category = value => kinds.includes(value) ? value : 'unknown';
  stage = 'concurrent decisions PT '+category(accepted)+' student '+category(withdrawn);
  assert.deepEqual([accepted,withdrawn].sort(),['conflict','saved']);
  if (withdrawn==='saved') {
    stage = 'rebooking after concurrent withdrawal';
    assert.deepEqual(await weekAction(page,'read'),{statuses:[],unavailable:false});
    assert.equal(await weekAction(trainer,'count'),0);
    assert.equal(await weekAction(mobile.tab,'request'),'saved');
    for (const tab of [trainer,mobile.tab]) assert.deepEqual(await weekAction(tab,'remember'),['PENDING']);
    stage = 'confirmation after concurrent withdrawal';
    assert.equal(await weekAction(trainer,'confirm'),'saved');
  }
  stage = 'stale student withdrawal cannot remove confirmation';
  assert.equal(await weekAction(mobile.tab,'cancelPrior'),'conflict');
  assert.deepEqual(await weekAction(page,'read'),{statuses:['CONFIRMED'],unavailable:false});
  assert.equal(await weekAction(trainer,'count'),1);
  stage = 'fresh student cancellation reconciles occupancy';
  assert.deepEqual(await weekAction(mobile.tab,'cancel'),{statuses:['CANCELLED'],unavailable:false});
  assert.equal(await weekAction(trainer,'count'),0);
  stage = 'publish synthetic notice inside emulator';
  const notice = (tab,action,id)=>tab.evaluate(async args=>{
    const {testNotice} = await import('/tests/portal-probes.mjs');
    return testNotice(args.studio,args.id,args.action);
  },{studio,id,action});
  stage = 'student cannot create a trainer notice';
  assert.deepEqual(await notice(mobile.tab,'wrong-author'),{error:'author'});
  stage = 'trainer creates a synthetic notice';
  const created = await notice(trainer,'create');
  if (!created.id) {
    const code = ['permission-denied','unauthenticated','unavailable','invalid-argument',
      'failed-precondition','aborted','internal','identity','author'].includes(created.error)
      ? created.error : 'other';
    stage = 'synthetic notice creation failed - '+code;
    assert.fail();
  }
  const noticeId = created.id;
  stage = 'trainer confirms active notice on server';
  assert.equal(await notice(trainer,'active',noticeId),true);
  stage = 'two student devices acknowledge one synthetic notice';
  await Promise.all([notice(page,'mark',noticeId),notice(mobile.tab,'mark',noticeId)]);
  const receipts = await notice(trainer,'read',noticeId);
  assert.equal(receipts.length,1);
  stage = 'receipt timestamp unchanged on retry';
  await notice(page,'mark',noticeId);
  assert.deepEqual(await notice(mobile.tab,'read',noticeId),receipts);
  await notice(trainer,'close',noticeId);
  stage = 'trainer confirms closed notice on server';
  assert.equal(await notice(trainer,'active',noticeId),false);
  await trainerContext.close();
  stage = 'switch student on shared mobile device';
  const currentDevice = tab => tab.evaluate(async ()=>(await import('/src/firebase.ts')).auth.currentUser.uid);
  const oldDevice = await currentDevice(mobile.tab);
  await dismissChristmasPopupIfVisible(mobile.tab);
  await mobile.tab.getByRole('button',{name:'Teste',exact:true}).filter({visible:true}).click();
  await mobile.tab.getByPlaceholder('912 345 678').waitFor();
  await assertFixtureDeviceLocked(tools,studio,oldDevice);
  await deniedProfile(mobile.tab,studio,'pin-client');
  stage = 'profile deactivation';
  await setFixtureStudentActive(tools, studio, false);
  await home.waitFor({state:'detached'});
  await setFixtureStudentActive(tools, studio, true);
  await submitPin.waitFor();
  assert.equal(await home.count(),0);
  await deniedProfile(page,studio,'pin-client');
  console.log('PASS: deactivation closes the portal and reactivation needs a fresh PIN');
  stage = 'legacy phone ownership';
  const legacy = mobile;
  await enterPhone(legacy.tab,clientPhone);
  const otp = legacy.tab.getByPlaceholder('••••••',{exact:true});
  await otp.waitFor();
  stage = 'verification code';
  const code = await verificationCode(clientPhone);
  await otp.fill(code);
  await legacy.tab.getByRole('button',{name:'Confirmar código',exact:true}).click();
  stage = 'optional PIN after verified phone';
  await legacy.tab.getByRole('button',{name:'Agora não · Entrar sem PIN',exact:true}).click();
  await legacy.tab.getByTestId('student_home_achievements').waitFor({state:'attached'});
  await deniedProfile(legacy.tab,studio,'pin-client');
  stage = 'access service outage during logout';
  const fallbackDevice = await currentDevice(legacy.tab);
  async function interruptLock(tab) {
    let interrupted = false;
    await tab.route('**/__ns/student',route=>{
      if (!interrupted && route.request().postDataJSON().action === 'lock') {
        interrupted = true;
        return route.abort('failed');
      }
      return route.fallback();
    });
    return ()=>assert.ok(interrupted);
  }
  const firstFailure = await interruptLock(legacy.tab);
  await dismissChristmasPopupIfVisible(legacy.tab);
  await legacy.tab.getByRole('button',{name:'Sair',exact:true}).filter({visible:true}).click();
  await legacy.tab.getByPlaceholder('912 345 678').waitFor();
  firstFailure();
  await assertFixtureDeviceLocked(tools,studio,fallbackDevice);
  await deniedProfile(legacy.tab,studio,'ui-client');
  stage = 'complete outage during logout';
  await enterPhone(legacy.tab,'900000003');
  await legacy.tab.getByPlaceholder('••••',{exact:true}).fill('0123');
  await legacy.tab.getByRole('button',{name:'Entrar com PIN',exact:true}).click();
  await legacy.tab.getByTestId('student_home_achievements').waitFor({state:'attached'});
  await legacy.tab.evaluate(async()=>{
    const {pauseFixtureFirestore} = await import('/tests/portal-probes.mjs');
    await pauseFixtureFirestore();
  });
  const secondFailure = await interruptLock(legacy.tab);
  await dismissChristmasPopupIfVisible(legacy.tab);
  await legacy.tab.getByRole('button',{name:'Sair',exact:true}).filter({visible:true}).click();
  await legacy.tab.getByTestId('student_home_achievements').waitFor({state:'detached',timeout:3000});
  await legacy.tab.getByText('Não foi possível confirmar o fecho da sessão. Verifica a ligação.').waitFor();
  secondFailure();
  assert.ok(await legacy.tab.evaluate(async ()=>{
    const {auth} = await import('/src/firebase.ts');
    return !auth.currentUser && !localStorage.getItem('newshape_student_id') &&
      !localStorage.getItem('newshape_portal_cred') && !new URL(location.href).searchParams.has('cid');
  }));
  stage = 'reconnecting after logout';
  await legacy.tab.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await legacy.tab.getByPlaceholder('912 345 678').waitFor();
  await deniedProfile(legacy.tab,studio,'pin-client');
  await legacy.device.close();
  console.log('PASS: new device and verified legacy phone access without trainer action');
  stage = 'new student registration';
  const fresh = await openDevice(browser,studio);
  await enterPhone(fresh.tab,'900000004');
  const registrationCode = fresh.tab.getByPlaceholder('••••••',{exact:true});
  await registrationCode.waitFor();
  await registrationCode.fill(await verificationCode('900000004'));
  await fresh.tab.getByRole('button',{name:'Confirmar código',exact:true}).click();
  stage = 'registration form';
  await fresh.tab.getByPlaceholder('Ex: Ana').fill('Conta');
  await fresh.tab.getByPlaceholder('Ex: Ribeiro').fill('Sintética');
  const optionalPin = fresh.tab.getByPlaceholder('••••',{exact:true});
  await optionalPin.first().fill('0042');
  await optionalPin.last().fill('0042');
  const submitRegistration = fresh.tab.getByRole('button',{name:'Registar e Entrar',exact:true});
  await submitRegistration.click();
  await fresh.tab.getByText(/Tens de aceitar o consentimento/).waitFor();
  await fresh.tab.getByRole('checkbox').check();
  await submitRegistration.click();
  stage = 'registered profile';
  await fresh.tab.getByTestId('student_home_achievements').waitFor({state:'attached'});
  await deniedProfile(fresh.tab,studio,'ui-client');
  await fresh.tab.reload();
  await fresh.tab.getByPlaceholder('••••',{exact:true}).fill('0042');
  await fresh.tab.getByRole('button',{name:'Entrar com PIN',exact:true}).click();
  await fresh.tab.getByTestId('student_home_achievements').waitFor({state:'attached'});
  await fresh.device.close();
  console.log('PASS: verified self-registration with consent, optional PIN and returning login');
  assert.deepEqual(blocked, [], 'External HTTP requests blocked');
  console.log('PASS: local Auth, Firestore, synthetic student/PIN, login screen; no nonlocal routed HTTP requests');
} catch {
  // Report only a fixed test stage. Never log inputs, credentials, DOM or tokens.
  console.error('::error::Synthetic browser test failed at ' + stage);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
