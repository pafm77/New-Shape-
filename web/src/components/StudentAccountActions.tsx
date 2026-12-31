/** Trainer actions on one student record: activation invite and access removal. */
import React, { useState } from 'react';
import { KeyRound, MessageCircle } from 'lucide-react';
import { trainerAccounts } from '../services/studentAccountRuntime';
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

  const send = () => {
    // Opened on the click itself: browsers block windows opened after a wait.
    const tab = window.open('', '_blank');
    void run(async () => {
      try {
        const link = await accounts.activationLink(siteUrl, client.id);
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
        <SecondaryButton onClick={revoke} disabled={busy}>
          <KeyRound className="h-4 w-4" />
          Retirar acesso
        </SecondaryButton>
      </div>
    </div>
  );
};
