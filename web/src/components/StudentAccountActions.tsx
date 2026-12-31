/** Trainer actions on one student record: activation invite and access removal. */
import React, { useState } from 'react';
import { KeyRound, MessageCircle, RotateCcw } from 'lucide-react';
import { trainerAccounts } from '../services/studentAccountRuntime';
import type { Verification } from '../services/studentAccounts';
import type { ClientRecord } from '../types/studio';
import { buildWhatsAppUrl } from '../data/seedCatalog';
import { GoldButton, SecondaryButton } from './UiPrimitives';

export const StudentAccountActions: React.FC<{
  uid: string;
  client: ClientRecord;
  siteUrl: string;
  onBanner: (msg: string) => void;
}> = ({ uid, client, siteUrl, onBanner }) => {
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const accounts = trainerAccounts(uid);
  if (!accounts || !client.active) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onBanner(error instanceof Error && error.message === 'client-phone-invalid'
        ? 'Corrige o telemóvel na ficha antes de enviar o convite.'
        : 'Não foi possível concluir. Verifica a internet e tenta outra vez.');
    } finally {
      setBusy(false);
    }
  };

  const sendInvite = (createLink: () => Promise<string>) => {
    // Opened on the click itself: browsers block windows opened after a wait.
    const tab = window.open('', '_blank');
    void run(async () => {
      try {
        const link = await createLink();
        const url = buildWhatsAppUrl(client.phone, `Olá ${client.name.split(' ')[0]}! Ativa a tua conta New Shape (válido 7 dias): ${link}`, false);
        if (tab) {
          tab.opener = null;
          tab.location.href = url;
        } else {
          window.location.href = url;
        }
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const send = () => sendInvite(() => accounts.activationLink(siteUrl, client.id));
  // For a student with no usable e-mail. No password is ever seen or set here.
  const recover = (verifiedBy: Verification) => {
    setRecovering(false);
    sendInvite(() => accounts.resetLink(siteUrl, client.id, verifiedBy));
  };
  const revoke = () => run(async () => {
    if (!window.confirm(`Retirar o acesso da conta de ${client.name}? A ficha e os dados mantêm-se. Depois podes enviar um novo convite.`)) return;
    await accounts.revoke(client.id);
    onBanner('Acesso da conta retirado.');
  });

  return (
    <div className="space-y-2 rounded-xl border border-[#323238] bg-[#1B1B1E] p-3">
      <p className="text-xs text-[#A1A1AA]">Conta do aluno: o convite liga o telemóvel desta ficha a uma palavra-passe.</p>
      <div className="flex flex-wrap gap-2">
        <GoldButton onClick={send} disabled={busy}>
          <MessageCircle className="h-4 w-4" />
          Enviar convite de ativação
        </GoldButton>
        <SecondaryButton onClick={() => setRecovering(true)} disabled={busy}>
          <RotateCcw className="h-4 w-4" />
          Repor acesso sem e-mail
        </SecondaryButton>
        <SecondaryButton onClick={revoke} disabled={busy}>
          <KeyRound className="h-4 w-4" />
          Retirar acesso
        </SecondaryButton>
      </div>
      {recovering && (
        <div className="space-y-2 border-t border-[#323238] pt-2">
          <p className="text-xs text-[#F4F4F5]">
            Antes de continuar, confirma que é mesmo {client.name.split(' ')[0]}. Um pedido por mensagem não chega.
            A conta antiga perde o acesso e o novo convite segue para {client.phone}.
          </p>
          <div className="flex flex-wrap gap-2">
            <SecondaryButton onClick={() => recover('presencial')}>Confirmei presencialmente</SecondaryButton>
            <SecondaryButton onClick={() => recover('videochamada')}>Confirmei por videochamada</SecondaryButton>
            <SecondaryButton onClick={() => setRecovering(false)}>Cancelar</SecondaryButton>
          </div>
        </div>
      )}
    </div>
  );
};
