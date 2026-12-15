import { auth } from '../firebase';
import { requireLocalTestOrigin } from '../localFirebaseConfig';
import { validStudentId } from './studentSession';

export type PortalChallenge = {ticket:string; mode:'pin' | 'code'};
export type PortalRegistration = {ticket:string; mode:'register'};
export type PortalResult = {clientId:string; setup?:boolean} | PortalRegistration | {mode:'invalid'};

export function createPortalAccess(studioId: string, memberUid: string) {
  async function send(data: Record<string,unknown>) {
    requireLocalTestOrigin(window.location.origin);
    const user = auth.currentUser;
    if (!user || user.uid !== memberUid || !validStudentId(studioId)) throw Error('Sessão inválida.');
    const token = await user.getIdToken();
    const response = await fetch('/__ns/student', {
      method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
      body:JSON.stringify({studioId,...data}), signal:AbortSignal.timeout(15000)
    });
    if (!response.ok || auth.currentUser?.uid !== memberUid) throw Error('Volta a iniciar sessão.');
    return response.json();
  }
  return {
    lock: (): Promise<{locked:true}> => send({action:'lock'}),
    begin: (phone: string): Promise<PortalChallenge> => send({action:'begin',phone}),
    hint: (hint: string): Promise<PortalChallenge | {mode:'phone'}> => send({action:'begin',hint}),
    verify: (ticket:string, value:string): Promise<PortalResult> => send({action:'verify',ticket,value}),
    register: (ticket:string,name:string,phone:string,consent:boolean,hash?:string): Promise<{clientId:string}> =>
      send({action:'register',ticket,name,phone,consent,hash}),
  };
}

export type PortalAccess = ReturnType<typeof createPortalAccess>;
