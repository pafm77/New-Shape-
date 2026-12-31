import React, { useState } from 'react';
import { Copy, Share2, UserPlus } from 'lucide-react';
import { GoldButton, SecondaryButton } from './UiPrimitives';

/**
 * Prototype (NS-AUTH-003): links for individual student accounts, shown below the
 * existing access links. Nothing in the app renders it until the new sign-in is
 * approved; see security/student-accounts/README.md.
 */
export const StudentAccountLinks: React.FC<{
  accessLink: string;
  onCreateInvite: () => Promise<string>;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}> = ({ accessLink, onCreateInvite, onOpenWhatsApp, onBanner }) => {
  const [inviteLink, setInviteLink] = useState('');
  const [creating, setCreating] = useState(false);

  const copy = async (link: string, done: string) => {
    await navigator.clipboard.writeText(link);
    onBanner(done);
  };

  const createInvite = async () => {
    setCreating(true);
    try {
      setInviteLink(await onCreateInvite());
    } catch {
      onBanner('Não foi possível criar o convite. Tenta novamente.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <div className="rounded-xl border border-[#323238] bg-[#242429]/70 p-3">
        <p className="text-xs font-bold text-[#F4F4F5]">Entrada na app (alunos já registados)</p>
        <p className="mt-0.5 break-all text-[11px] font-mono text-[#A1A1AA]">{accessLink}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <SecondaryButton onClick={() => copy(accessLink, 'Link de entrada copiado!')}>
            <Copy className="h-3.5 w-3.5" />
            Copiar Link
          </SecondaryButton>
          <GoldButton onClick={() => onOpenWhatsApp(null, `Entra na New Shape: ${accessLink}`)}>
            <Share2 className="h-3.5 w-3.5" />
            Enviar no WhatsApp
          </GoldButton>
        </div>
      </div>

      <div className="rounded-xl border border-[#EAB308]/40 bg-[#242429]/80 p-3">
        <p className="text-xs font-bold text-[#FACC15]">Convite para novo aluno</p>
        <p className="mt-0.5 break-all text-[11px] font-mono text-[#F4F4F5]">
          {inviteLink || 'Cada convite serve uma única pessoa e é válido durante 7 dias.'}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {inviteLink && (
            <>
              <SecondaryButton onClick={() => copy(inviteLink, 'Convite copiado!')}>
                <Copy className="h-3.5 w-3.5" />
                Copiar Convite
              </SecondaryButton>
              <GoldButton
                onClick={() => onOpenWhatsApp(null, `Cria a tua conta New Shape: ${inviteLink}`)}
              >
                <Share2 className="h-3.5 w-3.5" />
                Enviar no WhatsApp
              </GoldButton>
            </>
          )}
          <SecondaryButton disabled={creating} onClick={createInvite}>
            <UserPlus className="h-3.5 w-3.5" />
            {creating ? 'A criar...' : inviteLink ? 'Novo convite' : 'Criar convite'}
          </SecondaryButton>
        </div>
      </div>
    </>
  );
};
