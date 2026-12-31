/** Sign-in, activation, registration and recovery for individual student accounts. */
import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { formatRgpdConsentStamp } from '../data/seedCatalog';
import { rememberAccountStudio, type AccountEntry } from '../services/studentAccountMode';
import { studentAuthClient } from '../services/studentAccountRuntime';
import { StudentAuthError, type StudentSession } from '../services/studentAuthClient';
import { NewShapeLogo } from './NewShapeLogo';
import { GoldButton, Input, SecondaryButton } from './UiPrimitives';

const MESSAGES: Record<string, string> = {
  invalid: 'Telemóvel ou palavra-passe incorretos.',
  'too-many': 'Demasiadas tentativas. Espera 15 minutos e tenta outra vez.',
  unavailable: 'Não foi possível ligar ao serviço. Verifica a internet e tenta outra vez.',
  ambiguous: 'Não é possível entrar só com este número. Pede ajuda ao teu Personal Trainer.',
  'no-access': 'O teu acesso não está ativo. Fala com o teu Personal Trainer.',
  invite: 'O convite não é válido: já foi usado, expirou ou o número não é o da tua ficha. Pede um novo ao teu Personal Trainer.',
  'email-in-use': 'Esse e-mail já está associado a outra conta. Usa outro ou deixa o campo vazio.',
  register: 'Não foi possível criar o registo. Confirma os dados ou pede ajuda ao teu Personal Trainer.',
  'weak-password': 'A palavra-passe tem de ter pelo menos 8 caracteres.',
  phone: 'Indica um número de telemóvel válido.',
  email: 'Indica um e-mail válido.',
};
const messageFor = (error: unknown, over: Record<string, string> = {}) => {
  const code = error instanceof StudentAuthError ? error.code : 'unavailable';
  return over[code] ?? MESSAGES[code];
};

const Notice: React.FC<{ error?: string; info?: string }> = ({ error, info }) => (
  <>
    {error && (
      <p role="alert" className="flex items-start gap-2 rounded-xl border border-[#EF4444]/50 bg-[#3B1518] p-3 text-xs text-[#FCA5A5]">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
        {error}
      </p>
    )}
    {info && (
      <p role="status" className="flex items-start gap-2 rounded-xl border border-[#22C55E]/40 bg-[#143521] p-3 text-xs text-[#86EFAC]">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
        {info}
      </p>
    )}
  </>
);

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block text-xs font-semibold text-[#A1A1AA]">
    <span className="mb-1.5 block">{label}</span>
    {children}
    {hint && <span className="mt-1 block font-normal">{hint}</span>}
  </label>
);

// Portugal by default; a number typed with "+" or "00" keeps its own country.
const usePhone = () => {
  const [country, setCountry] = useState('+351');
  const [number, setNumber] = useState('');
  const value = /^\s*(\+|00)/.test(number) ? number : `${country} ${number}`;
  return {
    value: number.trim() ? value : '',
    field: (
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-[#A1A1AA]">Telemóvel</legend>
        <div className="flex gap-2">
          <Input aria-label="Indicativo do país" autoComplete="tel-country-code" inputMode="tel" value={country}
            onChange={(e) => setCountry(e.target.value)} className="!w-20 text-center" />
          <Input aria-label="Número de telemóvel" autoComplete="username tel-national" inputMode="tel" required
            value={number} onChange={(e) => setNumber(e.target.value)} placeholder="912 345 678" />
        </div>
      </fieldset>
    ),
  };
};

const PasswordInput: React.FC<{ value: string; onChange: (v: string) => void; autoComplete: string }> = ({ value, onChange, autoComplete }) => {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative block">
      <Input type={visible ? 'text' : 'password'} required autoComplete={autoComplete} value={value}
        onChange={(e) => onChange(e.target.value)} className="pr-11" />
      <button type="button" onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[#A1A1AA] hover:text-white">
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
};

const linkClass = 'mx-auto block min-h-[44px] text-xs font-semibold text-[#EAB308] underline-offset-4 hover:underline';

const Frame: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <main className="flex min-h-screen items-center justify-center bg-[#121214] px-4 py-8">
    <div className="w-full max-w-sm space-y-5">
      <div className="flex justify-center"><NewShapeLogo /></div>
      <h1 className="text-center text-xl font-bold text-[#F4F4F5]">{title}</h1>
      {children}
    </div>
  </main>
);

export const StudentAccountGate: React.FC<{
  entry: AccountEntry;
  onSession: (session: StudentSession) => void;
}> = ({ entry, onSession }) => {
  const client = studentAuthClient(entry.studio);
  const [view, setView] = useState<'login' | 'activate' | 'register' | 'recover'>(entry.mode);
  const [checking, setChecking] = useState(entry.mode === 'login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const phone = usePhone();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);

  const done = (session: StudentSession) => {
    rememberAccountStudio(entry.studio);
    onSession(session);
  };

  useEffect(() => {
    if (!checking) return;
    client.resume()
      .then((session) => (session ? done(session) : setChecking(false)))
      .catch(() => setChecking(false));
    // Runs once, for the address the app was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (action: () => Promise<void>) => async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfo('');
    const newPassword = view === 'activate' || view === 'register';
    if (newPassword && password !== confirm) return setError('As palavras-passe não coincidem.');
    if (view === 'register' && !consent) return setError('Para criar o registo, confirma o tratamento dos teus dados.');
    setBusy(true);
    try {
      await action();
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setBusy(false);
    }
  };

  const show = (next: 'login' | 'recover') => {
    setView(next);
    setError('');
    setInfo('');
    setPassword('');
  };

  if (checking) {
    return <Frame title="A entrar..."><p role="status" className="text-center text-xs text-[#A1A1AA]">A verificar a tua sessão.</p></Frame>;
  }

  if (view === 'recover') {
    return (
      <Frame title="Recuperar palavra-passe">
        <form className="space-y-4" onSubmit={submit(async () => {
          await client.recover(phone.value);
          setInfo('Se este número tiver um e-mail de recuperação, enviámos as instruções. Vê também o correio não desejado.');
        })}>
          <Notice error={error} info={info} />
          {phone.field}
          <GoldButton type="submit" fullWidth disabled={busy}>{busy ? 'A enviar...' : 'Enviar instruções'}</GoldButton>
        </form>
        <p className="text-center text-xs text-[#A1A1AA]">Sem e-mail de recuperação? Pede um novo convite ao teu Personal Trainer.</p>
        <button type="button" className={linkClass} onClick={() => show('login')}>Voltar à entrada</button>
      </Frame>
    );
  }

  if (view === 'login') {
    return (
      <Frame title="Entrar">
        <form className="space-y-4" onSubmit={submit(async () => done(await client.login(phone.value, password)))}>
          <Notice error={error} info={info} />
          {phone.field}
          <Field label="Palavra-passe">
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
          <GoldButton type="submit" fullWidth disabled={busy}>{busy ? 'A entrar...' : 'Entrar'}</GoldButton>
        </form>
        <button type="button" className={linkClass} onClick={() => show('recover')}>Esqueci-me da palavra-passe</button>
      </Frame>
    );
  }

  const registering = view === 'register';
  return (
    <Frame title={registering ? 'Criar registo' : 'Ativar a tua conta'}>
      <form className="space-y-4" onSubmit={submit(async () => {
        const common = { secret: entry.secret, phone: phone.value, password, email };
        done(await (registering
          ? client.register({ ...common, name, notes: formatRgpdConsentStamp() })
          : client.activate(common)));
      })}>
        <Notice error={error} info={info} />
        {!registering && (
          <p className="text-xs text-[#A1A1AA]">Escreve o número que o teu Personal Trainer tem na tua ficha.</p>
        )}
        {registering && (
          <Field label="Nome completo">
            <Input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        {phone.field}
        <Field label="Palavra-passe" hint="Pelo menos 8 caracteres.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <Field label="Repetir palavra-passe">
          <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
        </Field>
        <Field label="E-mail de recuperação (recomendado)"
          hint="Serve só para recuperar a palavra-passe. Sem ele, terás de pedir ajuda ao teu Personal Trainer.">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {registering && (
          <label className="flex items-start gap-2 text-xs text-[#A1A1AA]">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#EAB308]" />
            Autorizo o tratamento dos meus dados pessoais (nome, telemóvel, marcações,
            treinos e avaliações físicas) pelo estúdio New Shape, nos termos
            do Regulamento Geral sobre a Proteção de Dados (RGPD).
          </label>
        )}
        <GoldButton type="submit" fullWidth disabled={busy}>{busy ? 'A criar...' : registering ? 'Criar registo' : 'Ativar conta'}</GoldButton>
      </form>
      <button type="button" className={linkClass} onClick={() => show('login')}>Já tenho conta</button>
    </Frame>
  );
};

/** Inside the student settings: recovery address and password. */
export const StudentAccountSection: React.FC<{ studio: string }> = ({ studio }) => {
  const client = studentAuthClient(studio);
  const [open, setOpen] = useState<'' | 'email' | 'password'>('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const email = client.recoveryEmail();

  const start = (which: 'email' | 'password') => {
    setOpen(which);
    setCurrent('');
    setNext('');
    setError('');
    setInfo('');
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (open === 'email') {
        await client.changeRecoveryEmail(next, current);
        setInfo('Enviámos um e-mail para confirmar. Depois de abrires a ligação, volta a entrar com o telemóvel.');
      } else {
        await client.changePassword(current, next);
        setInfo('Palavra-passe alterada. Os outros dispositivos vão ter de entrar outra vez.');
      }
      setOpen('');
    } catch (failure) {
      setError(messageFor(failure, { invalid: 'A palavra-passe atual está incorreta.' }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[#323238] bg-[#242429] p-3.5">
      <div>
        <p className="text-sm font-bold text-[#F4F4F5]">A minha conta</p>
        <p className="break-all text-xs text-[#A1A1AA]">
          {email ? `E-mail de recuperação: ${email}` : 'Sem e-mail de recuperação. Associa um para recuperares a palavra-passe sozinho.'}
        </p>
      </div>
      <Notice error={error} info={info} />
      {open ? (
        <form className="space-y-3" onSubmit={save}>
          <Field label="Palavra-passe atual">
            <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
          </Field>
          {open === 'email' ? (
            <Field label="Novo e-mail de recuperação">
              <Input type="email" required autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
          ) : (
            <Field label="Nova palavra-passe" hint="Pelo menos 8 caracteres.">
              <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <GoldButton type="submit" disabled={busy}>{busy ? 'A guardar...' : 'Guardar'}</GoldButton>
            <SecondaryButton type="button" onClick={() => setOpen('')}>Cancelar</SecondaryButton>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <SecondaryButton onClick={() => start('email')}>{email ? 'Alterar e-mail' : 'Associar e-mail'}</SecondaryButton>
          <SecondaryButton onClick={() => start('password')}>Alterar palavra-passe</SecondaryButton>
        </div>
      )}
      <p className="text-[11px] text-[#A1A1AA]">Para mudar o telemóvel de entrada, fala com o teu Personal Trainer.</p>
    </div>
  );
};
