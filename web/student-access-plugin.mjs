// Dev and preview middleware only. Never include the trusted test adapter
// in the browser bundle or expose it on a non-loopback interface.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function studentAccessPlugin() {
  const configure = server => {
    const load = createRequire(join(process.cwd(),'package.json'));
    const {createAccessService,requireSyntheticTestTarget} = load('../security/student-access-emulator.cjs');
    const {sandboxRules} = load('../security/student-access-sandbox-rules.cjs');
    const {initializeTestEnvironment} = load('@firebase/rules-unit-testing');
    const firebase = load('firebase/compat/app');
    load('firebase/compat/firestore');
    const access = createAccessService({serverTimestamp:()=>firebase.firestore.FieldValue.serverTimestamp()});
    let environment;
    server.middlewares.use('/__ns/student', async (req,res) => {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json');
      const deny = () => { res.statusCode = 403; res.end('{}'); };
      try {
        const {projectId,host,port} = requireSyntheticTestTarget();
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
        if (!environment) {
          const rules = sandboxRules(readFileSync(join(process.cwd(),'../firestore.rules'),'utf8'));
          environment = initializeTestEnvironment({projectId, firestore:{host,port,rules}})
            .catch(error => { environment = undefined; throw error; });
        }
        const env = await environment;
        let result;
        await env.withSecurityRulesDisabled(async context => {
          result = await access(context.firestore(), req.headers.authorization.slice(7), body);
        });
        res.end(JSON.stringify(result));
      } catch { deny(); }
    });
    server.httpServer?.once('close', () => { void environment?.then(env => env.cleanup()).catch(()=>{}); });
  };
  return {name:'new-shape-student-emulator', configureServer:configure, configurePreviewServer:configure};
}
