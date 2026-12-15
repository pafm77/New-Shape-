import { doc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { requireLocalTestOrigin } from '../localFirebaseConfig';
import { validStudentId } from './studentSession';

export type PortalChallenge = {ticket:string; mode:'pin' | 'code'};
export type PortalRegistration = {ticket:string; mode:'register'};
export type PortalResult = {clientId:string; setup?:boolean} | PortalRegistration | {mode:'invalid'};

export function createPortalAccess(studioId: string, memberUid: string) {
  async function request(data: Record<string,unknown>, signal: AbortSignal) {
    requireLocalTestOrigin(window.location.origin);
    const user = auth.currentUser;
    if (!user || user.uid !== memberUid || !validStudentId(studioId)) throw Error('Sessão inválida.');
    const token = await user.getIdToken();
    const response = await fetch('/__ns/student', {
      method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
      body:JSON.stringify({studioId,...data}), signal
    });
    if (!response.ok || auth.currentUser?.uid !== memberUid) throw Error('Volta a iniciar sessão.');
    return response;
  }
  async function send(data: Record<string,unknown>) {
    return (await request(data,AbortSignal.timeout(15000))).json();
  }

  async function closeSession() {
    try {
      await request({action:'lock'},AbortSignal.timeout(5000));
    } catch {
      requireLocalTestOrigin(window.location.origin);
      if (!validStudentId(studioId) || !memberUid || auth.currentUser?.uid !== memberUid)
        throw Error('Sessão inválida.');
      // Only a server acknowledgement counts. A pending offline write cannot
      // prove that other tabs or devices are already locked.
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          updateDoc(doc(db,'users',studioId,'student_access',memberUid),{locked:true}),
          new Promise<never>((_,reject)=>{
            timer = setTimeout(()=>reject(Error('Fecho por confirmar.')),4000);
          })
        ]);
      } finally { clearTimeout(timer); }
    }
  }

  function subscribeAgenda(
    update: (rows: Array<Record<string,unknown> & {id:string}>) => void,
    onError: (error: Error) => void
  ) {
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && auth.currentUser?.uid === memberUid;
    let retry: ReturnType<typeof setTimeout>;
    let delay = 1000;
    async function listen() {
      if (!active()) return;
      try {
        const response = await request({action:'agenda'},controller.signal);
        if (!response.body) throw Error('Agenda indisponível.');
        const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (active()) {
          const {value,done} = await stream.read();
          if (!active()) return;
          if (done) break;
          const lines = (buffer+value).split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            update(JSON.parse(line));
            delay = 1000;
          }
        }
      } catch {
        if (active()) {
          update([]);
          onError(Error('Não foi possível atualizar a agenda.'));
        }
      }
      if (active()) {
        retry = setTimeout(listen,delay);
        delay = Math.min(delay*2,30000);
      }
    }
    void listen();
    return () => { controller.abort(); clearTimeout(retry); };
  }
  return {
    subscribeAgenda,
    closeSession,
    saveWeek: (clientId:string, weekKey:string, selected:string[], unavailable:boolean, digest:string):
      Promise<{saved:boolean}> => send({action:'week',clientId,weekKey,selected,unavailable,digest}),
    lock: (): Promise<{locked:true}> => send({action:'lock'}),
    begin: (phone: string): Promise<PortalChallenge> => send({action:'begin',phone}),
    hint: (hint: string): Promise<PortalChallenge | {mode:'phone'}> => send({action:'begin',hint}),
    verify: (ticket:string, value:string): Promise<PortalResult> => send({action:'verify',ticket,value}),
    register: (ticket:string,name:string,phone:string,consent:boolean,hash?:string): Promise<{clientId:string}> =>
      send({action:'register',ticket,name,phone,consent,hash}),
  };
}

export type PortalAccess = ReturnType<typeof createPortalAccess>;
