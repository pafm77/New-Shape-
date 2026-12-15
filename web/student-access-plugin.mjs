// Dev and preview middleware only. Never include the trusted test adapter
// in the browser bundle or expose it on a non-loopback interface.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { savePortalWeek } from './student-week-emulator.mjs';
import { getEffectiveCutoffMinutes } from './src/data/seedCatalog.ts';
import { isPtOnlyPersonalSession } from './src/types/studio.ts';

function agendaRow(doc) {
  const data = doc.data();
  if (typeof data.capacity !== 'number' || !Number.isFinite(data.capacity) ||
      (data.note != null && typeof data.note !== 'string') || isPtOnlyPersonalSession(data)) return null;
  const {weekKey,dayOfWeek,dateLabel,timeLabel,durationMinutes,capacity,note,startMillis,bookedCount} = data;
  return {id:doc.id,weekKey,dayOfWeek,dateLabel,timeLabel,durationMinutes,capacity,note,startMillis,bookedCount};
}

async function streamAgenda(res, studioId, uid, createEnvironment) {
  // The reader has the same Firestore identity and grant checks as the
  // student, plus permission to filter mixed legacy/public schedule data.
  const scope = await createEnvironment();
  if (res.destroyed) return scope.cleanup();
  const db = scope.authenticatedContext(uid,{nsAgendaReader:true}).firestore();
  const midnight = new Date();
  midnight.setUTCHours(0,0,0,0);
  midnight.setUTCDate(midnight.getUTCDate() - (midnight.getUTCDay()+6)%7 - 7);
  res.setHeader('Content-Type','application/x-ndjson');
  const query = db.collection('users/'+studioId+'/sessions').where('startMillis','>=',midnight.getTime());
  const unsubscribe = query.onSnapshot({includeMetadataChanges:true}, snapshot => {
    if (snapshot.metadata.fromCache || res.destroyed) return;
    const rows = snapshot.docs.map(agendaRow).filter(Boolean);
    res.write(JSON.stringify(rows)+'\n');
  }, () => {
    if (!res.headersSent) res.statusCode = 403;
    res.end();
  });
  const timer = setTimeout(()=>res.end(), 50*60*1000);
  res.once('close', () => {
    clearTimeout(timer);
    unsubscribe();
    void scope.cleanup().catch(()=>{});
  });
}

export function studentAccessPlugin() {
  const configure = async server => {
    const load = createRequire(join(process.cwd(),'package.json'));
    const {createAccessService,requireSyntheticTestTarget} = load('../security/student-access-emulator.cjs');
    const {sandboxRules} = load('../security/student-access-sandbox-rules.cjs');
    const {initializeTestEnvironment} = load('@firebase/rules-unit-testing');
    const firebase = load('firebase/compat/app');
    load('firebase/compat/firestore');
    const serverTimestamp = () => firebase.firestore.FieldValue.serverTimestamp();
    // Fail closed before serving the app, including direct Firestore SDK calls.
    const {projectId,host,port} = requireSyntheticTestTarget();
    const rules = sandboxRules(readFileSync(join(process.cwd(),'../firestore.rules'),'utf8'));
    const env = await initializeTestEnvironment({projectId, firestore:{host,port,rules}});
    const access = createAccessService({
      serverTimestamp,
      async saveWeek(uid,body) {
        const scope = await initializeTestEnvironment({projectId, firestore:{host,port}});
        try {
          const db = scope.authenticatedContext(uid,{nsWeekWriter:true}).firestore();
          return await savePortalWeek(db,body,serverTimestamp,getEffectiveCutoffMinutes);
        } catch (error) {
          if (process.env.CI==='true') {
            const code = ['permission-denied','aborted','not-found','failed-precondition','unavailable']
              .includes(error?.code) ? error.code : 'unknown';
            console.error('::error::Synthetic week service '+code);
          }
          throw error;
        } finally { await scope.cleanup(); }
      }
    });
    server.middlewares.use('/__ns/student', async (req,res) => {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json');
      const deny = () => { res.statusCode = 403; res.end('{}'); };
      try {
        if (req.method !== 'POST' || req.url !== '/' || req.socket.remoteAddress !== host ||
            !['127.0.0.1:5173','127.0.0.1:4173'].includes(req.headers.host) ||
            req.headers.origin !== 'http://' + req.headers.host ||
            req.headers['content-type'] !== 'application/json' ||
            !req.headers.authorization?.startsWith('Bearer ')) return deny();
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) return deny();
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        let result;
        await env.withSecurityRulesDisabled(async context => {
          result = await access(context.firestore(), req.headers.authorization.slice(7), body);
        });
        if (body.action === 'agenda') {
          return await streamAgenda(res,body.studioId,result.reader,
            ()=>initializeTestEnvironment({projectId, firestore:{host,port}}));
        }
        res.end(JSON.stringify(result));
      } catch { deny(); }
    });
    server.httpServer?.once('close', () => { void env.cleanup().catch(()=>{}); });
  };
  return {name:'new-shape-student-emulator', configureServer:configure, configurePreviewServer:configure};
}
