import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ClientRecord, FidelizacaoRecord } from '../types/studio';
import {
  PAYMENT_METHODS,
  PaymentMethod,
  buildConsecutiveMonths,
  formatShortDate,
} from '../data/seedCatalog';
import {
  FieldLabel,
  GoldButton,
  Input,
  Modal,
  SecondaryButton,
  Textarea,
} from './UiPrimitives';

function toIsoDateLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function addMonthsToIsoDate(isoDate: string, months: number): string {
  const parsed = isoDate ? new Date(`${isoDate}T09:00:00`) : new Date();
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  base.setMonth(base.getMonth() + months);
  return toIsoDateLocal(base.getTime());
}

export function formatDurationLabelPt(months: number): string {
  return months === 1 ? '1 Mês' : `${months} Meses`;
}

export function formatDurationLowerPt(months: number): string {
  return months === 1 ? '1 mês' : `${months} meses`;
}

export const RenewFidelizacaoModal: React.FC<{
  fidelizacao: FidelizacaoRecord;
  client: ClientRecord | undefined;
  isSuperAdmin?: boolean;
  onClose: () => void;
  onConfirmRenew: (
    duration: 1 | 6 | 12,
    startMillis: number,
    endMillis: number,
    notes: string,
    payment?: { totalAmountEur: number; method: PaymentMethod }
  ) => Promise<void>;
}> = ({ fidelizacao, client, isSuperAdmin = false, onClose, onConfirmRenew }) => {
  const initialDuration: 1 | 6 | 12 =
    fidelizacao.durationMonths === 1
      ? 1
      : fidelizacao.durationMonths === 12
      ? 12
      : 6;

  const [duration, setDuration] = useState<1 | 6 | 12>(initialDuration);
  const initialStartStr = toIsoDateLocal(Date.now());
  const [startDateStr, setStartDateStr] = useState(initialStartStr);
  const [endDateStr, setEndDateStr] = useState(
    addMonthsToIsoDate(initialStartStr, initialDuration)
  );
  const [endDateCustomized, setEndDateCustomized] = useState(false);
  const [notes, setNotes] = useState(`Renovação ${formatDurationLowerPt(initialDuration)}`);
  const [notesTouched, setNotesTouched] = useState(false);
  const [recordPaymentNow, setRecordPaymentNow] = useState(false);
  const baseMonthly = client && client.monthlyFeeEur > 0 ? client.monthlyFeeEur : 100;
  const [totalPaidStr, setTotalPaidStr] = useState(String(baseMonthly * initialDuration));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('MbWay');
  const [saving, setSaving] = useState(false);

  const numericTotalPaid = Math.max(0, Number(totalPaidStr) || 0);
  const previewPerMonth = numericTotalPaid / duration;
  const startMonthKey = startDateStr
    ? startDateStr.slice(0, 7)
    : toIsoDateLocal(Date.now()).slice(0, 7);
  const previewMonths = useMemo(
    () => buildConsecutiveMonths(startMonthKey, duration),
    [startMonthKey, duration]
  );

  const startMillisPreview = startDateStr
    ? new Date(`${startDateStr}T09:00:00`).getTime()
    : Date.now();
  const endMillisPreview = endDateStr
    ? new Date(`${endDateStr}T09:00:00`).getTime()
    : new Date(`${addMonthsToIsoDate(startDateStr, duration)}T09:00:00`).getTime();
  const invalidRange =
    !Number.isNaN(startMillisPreview) &&
    !Number.isNaN(endMillisPreview) &&
    endMillisPreview <= startMillisPreview;

  const handleDurationChange = (nextDuration: 1 | 6 | 12) => {
    const prevAuto = baseMonthly * duration;
    if (Math.abs(numericTotalPaid - prevAuto) < 0.01) {
      setTotalPaidStr(String(baseMonthly * nextDuration));
    }
    setDuration(nextDuration);
    setEndDateStr(addMonthsToIsoDate(startDateStr, nextDuration));
    setEndDateCustomized(false);
    if (!notesTouched) {
      setNotes(`Renovação ${formatDurationLowerPt(nextDuration)}`);
    }
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDateStr(nextStart);
    if (nextStart) {
      setEndDateStr(addMonthsToIsoDate(nextStart, duration));
      setEndDateCustomized(false);
    }
  };

  const handleSubmit = async () => {
    if (invalidRange || saving) return;
    setSaving(true);
    try {
      const safeStart = Number.isNaN(startMillisPreview) ? Date.now() : startMillisPreview;
      const fallbackEnd = new Date(safeStart);
      fallbackEnd.setMonth(fallbackEnd.getMonth() + duration);
      const safeEnd =
        isSuperAdmin && !Number.isNaN(endMillisPreview) && endMillisPreview > safeStart
          ? endMillisPreview
          : fallbackEnd.getTime();
      await onConfirmRenew(
        duration,
        safeStart,
        safeEnd,
        notes,
        isSuperAdmin && recordPaymentNow && numericTotalPaid > 0
          ? { totalAmountEur: numericTotalPaid, method: payMethod }
          : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`Renovar Fidelização · ${client?.name || 'Aluno'}`}
      subtitle={`Anterior: ${formatDurationLabelPt(fidelizacao.durationMonths)} (fim ${formatShortDate(
        fidelizacao.endDateMillis
      )})`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-[#EAB308]/40 bg-[#3D3314]/45 px-3 py-2 text-xs text-[#FACC15]">
          Ao confirmar a renovação, a fidelização anterior é{' '}
          <strong>apagada automaticamente</strong> e substituída pela nova.
        </div>

        <div>
          <FieldLabel>Escolher novo período</FieldLabel>
          <div className="grid grid-cols-3 gap-2">
            {([1, 6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleDurationChange(m)}
                className={`min-h-[42px] rounded-xl border py-2 text-xs font-extrabold transition ${
                  duration === m
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308]/60 hover:text-white'
                }`}
              >
                {formatDurationLabelPt(m)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Data de início</FieldLabel>
            <Input
              type="date"
              value={startDateStr}
              onChange={(e) => handleStartDateChange(e.target.value)}
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-1">
              <FieldLabel>Data de fim</FieldLabel>
              {isSuperAdmin && endDateCustomized && (
                <button
                  type="button"
                  onClick={() => {
                    setEndDateStr(addMonthsToIsoDate(startDateStr, duration));
                    setEndDateCustomized(false);
                  }}
                  className="mb-1 text-[11px] font-bold text-[#FACC15] hover:underline"
                >
                  Auto (+{duration}m)
                </button>
              )}
            </div>
            <Input
              type="date"
              value={endDateStr}
              disabled={!isSuperAdmin}
              onChange={(e) => {
                setEndDateStr(e.target.value);
                setEndDateCustomized(true);
              }}
              className="disabled:opacity-60"
            />
          </div>
        </div>

        {invalidRange && (
          <p className="text-xs font-semibold text-[#EF4444]">
            A data de fim deve ser posterior à data de início.
          </p>
        )}

        <div>
          <FieldLabel>Notas (opcional)</FieldLabel>
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesTouched(true);
            }}
          />
        </div>

        {isSuperAdmin && (
          <div className="space-y-2.5 rounded-xl border border-[#323238] bg-[#242429]/80 p-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={recordPaymentNow}
                onChange={(e) => setRecordPaymentNow(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#EAB308]"
              />
              <span className="text-[#F4F4F5]">
                <strong>Registar pagamento da renovação</strong> ({formatDurationLowerPt(duration)})
              </span>
            </label>

            {recordPaymentNow && (
              <div className="space-y-2.5 pt-1">
                <div>
                  <FieldLabel>
                    Valor total pago por {formatDurationLowerPt(duration)} (€)
                  </FieldLabel>
                  <Input
                    type="number"
                    step="0.01"
                    value={totalPaidStr}
                    onChange={(e) => setTotalPaidStr(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Método de pagamento</FieldLabel>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAYMENT_METHODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMethod(m)}
                        className={`rounded-lg border py-1.5 text-xs font-bold ${
                          payMethod === m
                            ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                            : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-[#EAB308]/40 bg-[#3D3314]/60 p-2 text-xs text-[#FACC15]">
                  {duration > 1 ? (
                    <>
                      <p className="font-bold">
                        €{numericTotalPaid.toFixed(2)} ÷ {duration} meses = €
                        {previewPerMonth.toFixed(2)}/mês
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#F4F4F5]/85">
                        Conta apenas 1 mensalidade/mês ({previewMonths[0]?.monthLabel} →{' '}
                        {previewMonths[previewMonths.length - 1]?.monthLabel}).
                      </p>
                    </>
                  ) : (
                    <p className="font-bold">
                      Mensalidade de {previewMonths[0]?.monthLabel}: €
                      {numericTotalPaid.toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose} disabled={saving}>
            Cancelar
          </SecondaryButton>
          <GoldButton disabled={invalidRange || saving} onClick={handleSubmit}>
            <RefreshCw className="h-4 w-4" />
            {saving ? 'A renovar...' : 'Confirmar Renovação'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};
