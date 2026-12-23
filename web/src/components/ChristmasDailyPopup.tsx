import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Gift, Snowflake, Sparkles, Target, X } from 'lucide-react';
import { ClientRecord } from '../types/studio';
import { GoldButton, StatusPill } from './UiPrimitives';

interface DailyFestiveEntry {
  title: string;
  message: string;
  challenge: string;
  ctaLabel?: string;
}

const DECEMBER_DAILY_MESSAGES: Record<number, DailyFestiveEntry> = {
  1: {
    title: 'Bem-vindo a Dezembro',
    message:
      'Começou o mês mais mágico do ano! Mantém o foco nos teus treinos para fechares o ano na tua melhor forma.',
    challenge: 'Planeia já os dias em que vais treinar esta semana.',
  },
  2: {
    title: 'Consistência de Ouro',
    message:
      'No New Shape o melhor presente de Natal é cuidar da tua saúde todos os dias. Vamos a mais um passo!',
    challenge: 'Bebe pelo menos 2 litros de água ao longo do dia de hoje.',
  },
  3: {
    title: 'Energia de Inverno',
    message:
      'O frio lá fora não abranda quem tem objetivos claros cá dentro. Cada treino conta a dobrar em dezembro!',
    challenge: 'Faz 10 minutos de alongamentos ou mobilidade hoje.',
  },
  4: {
    title: 'Ritmo Certo',
    message:
      'Pequenas vitórias diárias criam grandes resultados. Continua firme na tua rotina de treinos!',
    challenge: 'Inclui uma boa fonte de proteína em todas as refeições principais.',
  },
  5: {
    title: 'Força e Equilíbrio',
    message:
      'Treinar bem esta semana é o segredo para aproveitar os jantares de Natal com leveza e sem culpas.',
    challenge: 'Dorme pelo menos 7 a 8 horas esta noite para recuperar em pleno.',
  },
  6: {
    title: 'Fim de Semana Ativo',
    message:
      'Mesmo nos dias mais calmos, o teu corpo agradece movimento. Mantém a chama acesa!',
    challenge: 'Faz uma caminhada de 20 a 30 minutos ao ar livre.',
  },
  7: {
    title: 'Prepara a Nova Semana',
    message:
      'Domingo é dia de recarregar energias e garantir os teus horários no New Shape para a semana que vem.',
    challenge: 'Confirma ou marca já os teus treinos da próxima semana.',
  },
  8: {
    title: 'Feriado com Foco',
    message:
      'Aproveita o dia para descansar a mente e cuidar de ti. A constância vence sempre a perfeição!',
    challenge: 'Evita o telemóvel nos 30 minutos antes de dormir.',
  },
  9: {
    title: 'Mais Forte a Cada Dia',
    message:
      'Cada repetição que fazes agora é um investimento direto na tua energia para as festas.',
    challenge: 'No teu próximo treino, regista as cargas na app para acompanhar a evolução.',
  },
  10: {
    title: 'Espírito New Shape',
    message:
      'Faltam 15 dias para o Natal! Mantém o compromisso contigo mesmo — já percorreste um ótimo caminho.',
    challenge: 'Faz 15 agachamentos lentos e controlados ou 1 minuto de prancha hoje.',
  },
  11: {
    title: 'Aquece o Motor',
    message:
      'Nos dias frios o mais difícil é começar — depois dos primeiros 5 minutos a motivação aparece!',
    challenge: 'Dedica 5 minutos extra ao aquecimento e mobilidade dos ombros e ancas.',
  },
  12: {
    title: 'Sem Desculpas',
    message:
      'Dezembro não é mês de parar, é mês de provar que o teu hábito já faz parte de quem és.',
    challenge: 'Troca um snack processado por fruta ou frutos secos naturais hoje.',
  },
  13: {
    title: 'Balanço Positivo',
    message:
      'Olha para trás e valoriza todos os treinos que já concluíste este ano. Orgulho no processo!',
    challenge: 'Atinge pelo menos 8.000 passos ao longo do dia.',
  },
  14: {
    title: 'Semana de Natal à Vista',
    message:
      'Organiza já os teus horários desta semana para não deixares escapar nenhum treino antes das festas.',
    challenge: 'Verifica a tua agenda na app e garante os teus treinos marcados.',
  },
  15: {
    title: 'Contagem Decrescente',
    message:
      'Faltam 10 dias para o Natal! Cada sessão esta semana vai deixar-te com ainda mais disposição.',
    challenge: 'Bebe um copo grande de água logo ao acordar e antes de cada refeição.',
  },
  16: {
    title: 'Foco Total',
    message:
      'A magia do Natal combina na perfeição com um treino bem feito. Dá o teu melhor hoje!',
    challenge: 'Concentra-te na técnica e na respiração em cada série do teu treino.',
  },
  17: {
    title: 'O Teu Melhor Presente',
    message:
      'Entre compras e preparativos, reserva uma hora só para ti. O teu corpo e a tua mente agradecem!',
    challenge: 'Faz 10 minutos de mobilidade da coluna e alongamentos ao fim do dia.',
  },
  18: {
    title: 'Rabanadas sem Culpa',
    message:
      'As rabanadas podem esperar — o teu treino de hoje é o melhor presente que podes dar a ti mesmo!',
    challenge: 'Bebe 2 litros de água hoje e evita bebidas açucaradas.',
  },
  19: {
    title: 'Brilho de Consistência',
    message:
      'Faltam apenas 6 dias para o Natal! Mantém o ritmo esta semana e aproveita a consoada com energia.',
    challenge: 'Dá o teu melhor no treino de hoje e traz boa disposição ao estúdio.',
  },
  20: {
    title: 'Espírito de Equipa',
    message:
      'No New Shape o verdadeiro espírito de Natal é a consistência e a boa energia. Vamos a mais um treino?',
    challenge: 'Faz uma caminhada de 25 minutos ou 15 minutos de alongamentos.',
  },
  21: {
    title: 'Frio lá Fora, Foco cá Dentro',
    message:
      'Chegou o inverno! A melhor forma de aquecer é mexer o corpo e manter os treinos em dia.',
    challenge: 'Marca já os teus treinos da semana natalícia na app.',
  },
  22: {
    title: 'Últimos Treinos Antes do Natal',
    message:
      'Faltam apenas 3 dias! Um treino forte hoje garante sensação de dever cumprido para toda a semana.',
    challenge: 'Adiciona 1 porção extra de legumes ao almoço e ao jantar.',
  },
  23: {
    title: 'Quase na Consoada',
    message:
      'Amanhã é noite de família e celebração! Aproveita hoje para libertar o stress com um ótimo treino.',
    challenge: 'Desacelera durante 10 minutos hoje: respira fundo e alonga o corpo todo.',
  },
  24: {
    title: 'Véspera de Natal ✨',
    message:
      'Obrigado por fazeres parte da família New Shape ao longo deste ano. Desejamos-te uma Consoada cheia de luz, saúde e alegria!',
    challenge: 'Aproveita cada momento com quem mais gostas — sem culpas e com um grande sorriso!',
    ctaLabel: 'Obrigado, Boas Festas! 🎄',
  },
  25: {
    title: 'Feliz Natal! 🎄',
    message:
      'Que este Natal traga saúde, paz, energia e momentos inesquecíveis junto dos teus. Em breve voltamos aos treinos mais fortes do que nunca!',
    challenge: 'Dá um passeio digestivo em família e desfruta em pleno do dia de Natal.',
    ctaLabel: 'Obrigado, Feliz Natal! ✨',
  },
  26: {
    title: 'Voltar ao Movimento',
    message:
      'Depois da consoada, um pouco de movimento sabe sempre bem! Não precisas de compensar nada — só retomar o ritmo.',
    challenge: 'Bebe bastante água hoje e faz uma caminhada leve de 20 minutos.',
  },
  27: {
    title: 'Reta Final do Ano',
    message:
      'Faltam poucos dias para fechar o ano. Mantém-te ativo para entrares no novo ano já em velocidade cruzeiro!',
    challenge: 'Faz 10 minutos de mobilidade ou marca o teu próximo treino no New Shape.',
  },
  28: {
    title: 'Prepara a Última Semana',
    message:
      'Último domingo do ano! Aproveita para organizar os teus horários e fechar dezembro com chave de ouro.',
    challenge: 'Define já os teus treinos da próxima semana na aba Agenda.',
  },
  29: {
    title: 'Energia Renovada',
    message:
      'Não esperes por janeiro para começar! Cada treino feito agora já é o primeiro passo das metas do próximo ano.',
    challenge: 'Inclui água, proteína e legumes nas refeições de hoje.',
  },
  30: {
    title: 'Penúltimo Dia do Ano',
    message:
      'Orgulha-te de cada gota de suor e de cada dia em que apareceste mesmo sem vontade. Que ano incrível!',
    challenge: 'Escreve 1 objetivo de treino claro que queres conquistar no novo ano.',
  },
  31: {
    title: 'Bom Ano Novo! 🥂',
    message:
      'Último dia do ano! Obrigado pela confiança e dedicação no New Shape. Que o novo ano traga ainda mais saúde, força e conquistas!',
    challenge: 'Celebra as tuas vitórias deste ano e entra no novo ano cheio de energia!',
    ctaLabel: 'Bom Ano Novo! ✨',
  },
};

const STORAGE_KEY_PREFIX = 'newshape_christmas_popup_seen_';

function getTodayParts(): { year: number; month: number; day: number; iso: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, iso };
}

function getCountdownBadge(day: number, year: number): string {
  if (day < 24) {
    const remaining = 25 - day;
    return remaining === 1
      ? 'Especial de Natal · Falta 1 dia'
      : `Especial de Natal · Faltam ${remaining} dias`;
  }
  if (day === 24) return 'Véspera de Natal · New Shape';
  if (day === 25) return 'Feliz Natal · New Shape';
  if (day < 31) return `Reta Final de ${year} · New Shape`;
  return `Adeus ${year} · Olá ${year + 1}`;
}

export const ChristmasDailyPopup: React.FC<{
  client: ClientRecord;
  blocked?: boolean;
}> = ({ client, blocked = false }) => {
  const today = useMemo(() => getTodayParts(), []);
  const isDecember = today.month === 12 && today.day >= 1 && today.day <= 31;
  const storageKey = `${STORAGE_KEY_PREFIX}${client.id}`;

  const [dismissedToday, setDismissedToday] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(storageKey) === today.iso;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setDismissedToday(window.localStorage.getItem(storageKey) === today.iso);
    } catch {
      setDismissedToday(false);
    }
  }, [storageKey, today.iso]);

  const visible = isDecember && !blocked && !dismissedToday;

  useEffect(() => {
    if (!visible || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  const entry = DECEMBER_DAILY_MESSAGES[today.day] || DECEMBER_DAILY_MESSAGES[25];
  const firstName = client.name.trim().split(/\s+/)[0] || client.name;
  const badge = getCountdownBadge(today.day, today.year);

  const handleClose = () => {
    try {
      window.localStorage.setItem(storageKey, today.iso);
    } catch {
      // Ignore storage failures in restricted private mode
    }
    setDismissedToday(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="christmas_daily_popup_title"
      data-testid="christmas_daily_popup"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#EAB308]/60 bg-gradient-to-b from-[#2A2210] via-[#1B1B1E] to-[#121214] p-6 shadow-2xl shadow-black/80"
      >
        {/* Subtle luxury golden festive snowflakes & glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full bg-[#EAB308]/20 blur-3xl"
        />
        <Snowflake
          aria-hidden="true"
          className="pointer-events-none absolute left-5 top-5 h-5 w-5 text-[#FACC15]/25 animate-pulse"
        />
        <Sparkles
          aria-hidden="true"
          className="pointer-events-none absolute right-14 top-7 h-4 w-4 text-[#FACC15]/35 animate-pulse"
        />
        <Snowflake
          aria-hidden="true"
          className="pointer-events-none absolute bottom-16 right-5 h-6 w-6 text-[#EAB308]/15"
        />

        <button
          type="button"
          onClick={handleClose}
          aria-label="Fechar mensagem de Natal"
          data-testid="christmas_popup_close_btn"
          className="absolute right-3.5 top-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#323238] bg-[#242429]/80 text-[#A1A1AA] transition hover:border-[#EAB308]/60 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#EAB308]/60 bg-gradient-to-br from-[#EAB308]/30 to-[#3D3314]/80 text-[#FACC15] shadow-lg shadow-[#EAB308]/15">
            {today.day === 24 || today.day === 25 ? (
              <Gift className="h-8 w-8" />
            ) : today.day === 31 ? (
              <Sparkles className="h-8 w-8" />
            ) : (
              <Snowflake className="h-8 w-8" />
            )}
          </div>

          <StatusPill tone="gold">
            <Sparkles className="h-3 w-3" />
            {badge}
          </StatusPill>

          <p className="mt-3 text-xs font-bold uppercase tracking-widest text-[#EAB308]">
            Olá, {firstName}!
          </p>

          <h2
            id="christmas_daily_popup_title"
            className="mt-1 text-xl font-extrabold tracking-tight text-[#F4F4F5]"
          >
            {entry.title}
          </h2>

          <p className="mt-2.5 text-sm leading-relaxed text-[#E4E4E7]">
            {entry.message}
          </p>
        </div>

        {/* Option 2: Daily Mini-Challenge Card */}
        <div className="relative mt-4 rounded-2xl border border-[#EAB308]/35 bg-[#242429]/85 p-3.5 text-left">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EAB308]/20 text-[#FACC15]">
              {today.day % 2 === 0 ? (
                <Target className="h-3.5 w-3.5" />
              ) : (
                <Flame className="h-3.5 w-3.5" />
              )}
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FACC15]">
              Desafio de Hoje · Dia {today.day}
            </span>
          </div>
          <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#F4F4F5]">
            {entry.challenge}
          </p>
        </div>

        <div className="relative mt-5 space-y-2">
          <GoldButton
            type="button"
            onClick={handleClose}
            className="w-full min-h-[48px] justify-center text-sm"
            data-testid="christmas_popup_cta_btn"
          >
            {entry.ctaLabel || 'Bora treinar! 💪'}
          </GoldButton>
          <p className="text-center text-[11px] text-[#A1A1AA]">
            Nova mensagem e desafio todos os dias até 31 de dezembro ✨
          </p>
        </div>
      </div>
    </div>
  );
};
