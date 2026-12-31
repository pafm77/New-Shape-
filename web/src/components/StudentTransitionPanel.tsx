/** Move from the shared student link to individual accounts, and close the old one. */
import React, { useState } from 'react';
import { Lock, RefreshCw } from 'lucide-react';
import type { TransitionStatus } from '../services/studentAccounts';
import { SecondaryButton } from './UiPrimitives';

const WORD = 'FECHAR';

export const StudentTransitionPanel: React.FC<{
  loadStatus: () => Promise<TransitionStatus>;
  closeSharedAccess: () => Promise<void>;
  onBanner: (msg: string) => void;
}> = ({ loadStatus, closeSharedAccess, onBanner }) => {
  // Read on request only: it lists every student record.
  const [status, setStatus] = useState<TransitionStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      onBanner('Não foi possível concluir. Verifica a internet e tenta outra vez.');
    } finally {
      setBusy(false);
    }
  };
  const refresh = () => run(async () => setStatus(await loadStatus()));
  const close = () => run(async () => {
    const missing = status?.pending.length ?? 0;
    const typed = window.prompt(
      `Depois de fechar, o link antigo deixa de dar acesso e a app não permite voltar a abri-lo. ${
        missing ? `Há ${missing} aluno(s) ativo(s) sem conta, que ficam sem entrar até ativarem o convite. ` : ''
      }Escreve ${WORD} para confirmar.`,
    );
    if (typed?.trim() !== WORD) return;
    await closeSharedAccess();
    setStatus(await loadStatus());
    onBanner('Link antigo fechado.');
  });

  return (
    <div className="rounded-xl border border-[#323238] bg-[#242429]/70 p-3">
      <p className="text-xs font-bold text-[#F4F4F5]">Passagem para contas individuais</p>
      {status && (
        <div className="mt-1 space-y-0.5 text-[11px] text-[#A1A1AA]" role="status">
          <p>{status.activated} de {status.active} alunos ativos já têm conta</p>
          {status.pending.length > 0 && <p>Ainda sem conta: {status.pending.join(', ')}</p>}
          <p>{status.sharedAccessOpen ? 'Link antigo: aberto' : 'Link antigo: fechado'}</p>
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <SecondaryButton onClick={refresh} disabled={busy}>
          <RefreshCw className="h-3.5 w-3.5" />
          {status ? 'Atualizar' : 'Ver estado'}
        </SecondaryButton>
        {status?.sharedAccessOpen && (
          <SecondaryButton onClick={close} disabled={busy}>
            <Lock className="h-3.5 w-3.5" />
            Fechar o link antigo
          </SecondaryButton>
        )}
      </div>
    </div>
  );
};
