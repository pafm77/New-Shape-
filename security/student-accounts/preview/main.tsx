import React from 'react';
import { createRoot } from 'react-dom/client';
import './preview.css';
import { PortalLinksCard } from '../src/components/PtHomeSection';
import { StudentAccountLinks } from '../src/components/StudentAccountLinks';

// Fictional data only.
const settings = { siteBaseUrl: 'https://exemplo.invalid', studentPortalCode: 'codigoficticio123' } as never;
const noop = () => {};

createRoot(document.getElementById('root')!).render(
  <div className="mx-auto max-w-2xl p-4">
    <PortalLinksCard
      uid="pt_ficticio"
      settings={settings}
      showRegenerate
      onOpenWhatsApp={noop}
      onBanner={noop}
      accountLinks={
        <StudentAccountLinks
          accessLink="https://exemplo.invalid/aluno/entrar?pt=pt_ficticio"
          onCreateInvite={async () => 'https://exemplo.invalid/aluno/convite?pt=pt_ficticio#c=convite-ficticio'}
          onOpenWhatsApp={noop}
          onBanner={noop}
        />
      }
    />
  </div>
);
