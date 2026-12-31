import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  CopyPlus,
  Dumbbell,
  ExternalLink,
  Search,
  Trash2,
} from 'lucide-react';
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  ClientRecord,
  findRelatedWorkoutPlans,
  isWorkoutPlanExpired,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
} from '../types/studio';
import * as repo from '../services/firestoreRepository';
import {
  BrandCard,
  FieldLabel,
  GoldButton,
  Input,
  Modal,
  SecondaryButton,
  StatusPill,
} from './UiPrimitives';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoPt(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

interface ClientWorkoutPlansCardProps {
  uid: string;
  client: ClientRecord;
  allClients: ClientRecord[];
  workoutPlans: WorkoutPlanRecord[];
  workoutPlanItems: WorkoutPlanItemRecord[];
  onJumpToWorkout: () => void;
  onBanner: (msg: string) => void;
}

export const ClientWorkoutPlansCard: React.FC<ClientWorkoutPlansCardProps> = ({
  uid,
  client,
  allClients,
  workoutPlans,
  workoutPlanItems,
  onJumpToWorkout,
  onBanner,
}) => {
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editDurationPlan, setEditDurationPlan] = useState<WorkoutPlanRecord | null>(null);
  const [deleteTargetPlan, setDeleteTargetPlan] = useState<WorkoutPlanRecord | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);

  const itemCountByPlanId = useMemo(() => {
    const map = new Map<string, number>();
    workoutPlanItems.forEach((item) => {
      map.set(item.planId, (map.get(item.planId) || 0) + 1);
    });
    return map;
  }, [workoutPlanItems]);

  const clientPlans = useMemo(
    () =>
      workoutPlans
        .filter((p) => p.clientId === client.id)
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis),
    [workoutPlans, client.id]
  );

  const assignablePlans = useMemo(
    () => workoutPlans.filter((p) => p.clientId !== client.id),
    [workoutPlans, client.id]
  );

  return (
    <>
      <BrandCard highlight={clientPlans.length > 0}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[#EAB308]" />
            <h3 className="text-base font-bold text-[#F4F4F5]">Planos de Treino</h3>
          </div>
          <StatusPill tone={clientPlans.length > 0 ? 'gold' : 'neutral'}>
            {clientPlans.length > 0
              ? `${clientPlans.length} plano${clientPlans.length > 1 ? 's' : ''}`
              : 'Sem planos'}
          </StatusPill>
        </div>

        {clientPlans.length === 0 ? (
          <p className="mt-2 text-xs text-[#A1A1AA]">
            Este aluno ainda não tem planos atribuídos. Podes escolher 1 ou mais planos já criados
            ou criar um novo na aba Treino.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {clientPlans.map((plan) => {
              const exCount = itemCountByPlanId.get(plan.id) || 0;
              const scheduledDate = (plan.availableFromDate || '').trim();
              const activeUntil = (plan.activeUntilDate || '').trim();
              const isFutureScheduled = Boolean(scheduledDate && scheduledDate > todayIso);
              const isExpired = isWorkoutPlanExpired(plan, todayIso);
              const hasEndDate = /^\d{4}-\d{2}-\d{2}$/.test(activeUntil);
              return (
                <div
                  key={plan.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-[#F4F4F5]">{plan.title}</p>
                      {plan.splitLabel && (
                        <StatusPill tone="neutral">{plan.splitLabel}</StatusPill>
                      )}
                      {isExpired ? (
                        <StatusPill tone="red">
                          Expirado · {formatIsoPt(activeUntil)}
                        </StatusPill>
                      ) : isFutureScheduled ? (
                        <StatusPill tone="blue">
                          <Calendar className="h-3 w-3" />
                          {formatIsoPt(scheduledDate)}
                        </StatusPill>
                      ) : hasEndDate ? (
                        <StatusPill tone="green">
                          <Clock className="h-3 w-3" />
                          Até {formatIsoPt(activeUntil)}
                        </StatusPill>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      {exCount} exercício{exCount === 1 ? '' : 's'}
                      {!isExpired && isFutureScheduled && hasEndDate
                        ? ` · ativo até ${formatIsoPt(activeUntil)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Definir tempo ativo de ${plan.title}`}
                      title="Definir tempo ativo"
                      onClick={() => setEditDurationPlan(plan)}
                      className="rounded-lg p-2 text-[#FACC15] transition hover:bg-[#3D3314]"
                    >
                      <Clock className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingPlanId === plan.id}
                      aria-label={`Remover plano ${plan.title}`}
                      onClick={() => setDeleteTargetPlan(plan)}
                      className="rounded-lg p-2 text-[#A1A1AA] transition hover:bg-[#3B1518] hover:text-[#EF4444] disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <GoldButton
            type="button"
            disabled={assignablePlans.length === 0}
            onClick={() => setShowAssignModal(true)}
            data-testid="profile_assign_existing_plans_btn"
          >
            <CopyPlus className="h-4 w-4" />
            Atribuir Planos Existentes
          </GoldButton>
          <SecondaryButton type="button" onClick={onJumpToWorkout}>
            <ExternalLink className="h-4 w-4" />
            Abrir / Editar em Treino
          </SecondaryButton>
        </div>
        {assignablePlans.length === 0 && (
          <p className="mt-2 text-[11px] text-[#A1A1AA]">
            Cria primeiro pelo menos um plano (modelo ou de outro aluno) na aba Treino para poder
            atribuir aqui.
          </p>
        )}
      </BrandCard>

      {showAssignModal && (
        <AssignExistingPlansModal
          client={client}
          allClients={allClients}
          clientPlans={clientPlans}
          assignablePlans={assignablePlans}
          itemCountByPlanId={itemCountByPlanId}
          onClose={() => setShowAssignModal(false)}
          onConfirm={async (selectedPlans, availableFromDate, activeUntilDate) => {
            const count = await repo.assignWorkoutPlansToClient(
              uid,
              selectedPlans,
              workoutPlanItems,
              client.id,
              availableFromDate,
              activeUntilDate
            );
            setShowAssignModal(false);
            const parts: string[] = [];
            if (availableFromDate && availableFromDate > todayIso) {
              parts.push(`acesso em ${formatIsoPt(availableFromDate)}`);
            }
            if (activeUntilDate) {
              parts.push(`ativo até ${formatIsoPt(activeUntilDate)}`);
            }
            const schedSuffix = parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
            onBanner(
              count === 1
                ? `1 plano atribuído a ${client.name}${schedSuffix} ✓`
                : `${count} planos atribuídos a ${client.name}${schedSuffix} ✓`
            );
          }}
        />
      )}

      {editDurationPlan && (
        <EditPlanDurationModal
          plan={editDurationPlan}
          todayIso={todayIso}
          onClose={() => setEditDurationPlan(null)}
          onSave={async (availableFromDate, activeUntilDate) => {
            await repo.updateWorkoutPlanSchedule(
              uid,
              editDurationPlan.id,
              availableFromDate,
              activeUntilDate
            );
            setEditDurationPlan(null);
            onBanner(
              activeUntilDate
                ? `Plano "${editDurationPlan.title}" ativo até ${formatIsoPt(activeUntilDate)}.`
                : `Plano "${editDurationPlan.title}" atualizado (sem limite de tempo).`
            );
          }}
        />
      )}

      {deleteTargetPlan && (() => {
        const relatedPlans = findRelatedWorkoutPlans(deleteTargetPlan, workoutPlans);
        const affectedClientCount = new Set(
          relatedPlans.map((p) => (p.clientId || '').trim()).filter(Boolean)
        ).size;
        const hasOtherCopies = relatedPlans.length > 1;
        return (
          <Modal
            open
            title="Remover plano de treino?"
            subtitle={deleteTargetPlan.title}
            onClose={() => {
              if (!deletingPlanId) setDeleteTargetPlan(null);
            }}
          >
            <div className="space-y-3">
              <p className="text-xs text-[#A1A1AA]">
                {hasOtherCopies
                  ? `Este plano também existe noutros alunos (${affectedClientCount} no total). Podes remover apenas de ${client.name} ou apagar da plataforma para desaparecer de todos os alunos.`
                  : `O plano "${deleteTargetPlan.title}" será removido de ${client.name}.`}
              </p>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <SecondaryButton
                  type="button"
                  disabled={Boolean(deletingPlanId)}
                  onClick={() => setDeleteTargetPlan(null)}
                >
                  Cancelar
                </SecondaryButton>
                {hasOtherCopies && (
                  <SecondaryButton
                    type="button"
                    disabled={Boolean(deletingPlanId)}
                    onClick={async () => {
                      setDeletingPlanId(deleteTargetPlan.id);
                      try {
                        await repo.deleteWorkoutPlan(uid, deleteTargetPlan.id, workoutPlanItems);
                        setDeleteTargetPlan(null);
                        onBanner(`Plano "${deleteTargetPlan.title}" removido de ${client.name}.`);
                      } catch (err) {
                        onBanner(err instanceof Error ? err.message : 'Erro ao remover plano.');
                      } finally {
                        setDeletingPlanId(null);
                      }
                    }}
                  >
                    Só de {client.name.split(' ')[0]}
                  </SecondaryButton>
                )}
                <button
                  type="button"
                  disabled={Boolean(deletingPlanId)}
                  onClick={async () => {
                    setDeletingPlanId(deleteTargetPlan.id);
                    try {
                      // No copy was shown, so remove only this plan: a copy created
                      // meanwhile on another device must survive.
                      if (!hasOtherCopies) {
                        await repo.deleteWorkoutPlan(uid, deleteTargetPlan.id, workoutPlanItems);
                        setDeleteTargetPlan(null);
                        onBanner(`Plano "${deleteTargetPlan.title}" removido.`);
                        return;
                      }
                      const res = await repo.deleteWorkoutPlanFromPlatform(
                        uid,
                        deleteTargetPlan,
                        workoutPlans,
                        workoutPlanItems
                      );
                      setDeleteTargetPlan(null);
                      onBanner(
                        res.affectedClientCount > 1
                          ? `Plano "${deleteTargetPlan.title}" apagado da plataforma (${res.affectedClientCount} alunos).`
                          : `Plano "${deleteTargetPlan.title}" removido.`
                      );
                    } catch (err) {
                      onBanner(err instanceof Error ? err.message : 'Erro ao apagar plano.');
                    } finally {
                      setDeletingPlanId(null);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#EF4444] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#DC2626] disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {hasOtherCopies ? `Apagar de todos (${affectedClientCount})` : 'Remover plano'}
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </>
  );
};

const EditPlanDurationModal: React.FC<{
  plan: WorkoutPlanRecord;
  todayIso: string;
  onClose: () => void;
  onSave: (availableFromDate: string, activeUntilDate: string) => Promise<void>;
}> = ({ plan, todayIso, onClose, onSave }) => {
  const [availableFromDate, setAvailableFromDate] = useState((plan.availableFromDate || '').trim());
  const [activeUntilDate, setActiveUntilDate] = useState((plan.activeUntilDate || '').trim());
  const [saving, setSaving] = useState(false);

  const baseStart = availableFromDate && availableFromDate > todayIso ? availableFromDate : todayIso;
  const presets = [
    { label: 'Sem limite', value: '' },
    { label: '2 sem', value: addDaysToIsoDate(baseStart, 14) },
    { label: '4 sem', value: addDaysToIsoDate(baseStart, 28) },
    { label: '6 sem', value: addDaysToIsoDate(baseStart, 42) },
    { label: '8 sem', value: addDaysToIsoDate(baseStart, 56) },
    { label: '1 mês', value: addMonthsToIsoDate(baseStart, 1) },
    { label: '3 meses', value: addMonthsToIsoDate(baseStart, 3) },
  ];

  return (
    <Modal open title="Tempo Ativo do Plano" subtitle={plan.title} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <FieldLabel>Disponível a partir de (opcional)</FieldLabel>
          <Input
            type="date"
            value={availableFromDate}
            onChange={(e) => setAvailableFromDate(e.target.value)}
          />
          <p className="mt-1 text-[11px] text-[#A1A1AA]">Deixa vazio para acesso imediato.</p>
        </div>

        <div className="space-y-2">
          <FieldLabel>Ativo para o aluno até</FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setActiveUntilDate(p.value)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  activeUntilDate === p.value
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <Input
            type="date"
            min={baseStart}
            value={activeUntilDate}
            onChange={(e) => setActiveUntilDate(e.target.value)}
          />
          <p className="text-[11px] text-[#A1A1AA]">
            {activeUntilDate
              ? `Visível até ${formatIsoPt(activeUntilDate)}; depois desaparece automaticamente para o aluno.`
              : 'Sem limite de tempo (fica visível até o PT remover).'}
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <SecondaryButton type="button" disabled={saving} onClick={onClose}>
            Cancelar
          </SecondaryButton>
          <GoldButton
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(availableFromDate, activeUntilDate);
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'A guardar...' : 'Guardar prazo'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

export const AssignExistingPlansModal: React.FC<{
  client: ClientRecord;
  allClients: ClientRecord[];
  clientPlans: WorkoutPlanRecord[];
  assignablePlans: WorkoutPlanRecord[];
  itemCountByPlanId: Map<string, number>;
  onClose: () => void;
  onConfirm: (
    selectedPlans: WorkoutPlanRecord[],
    availableFromDate: string,
    activeUntilDate: string
  ) => Promise<void>;
}> = ({
  client,
  allClients,
  clientPlans,
  assignablePlans,
  itemCountByPlanId,
  onClose,
  onConfirm,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'TEMPLATES' | 'CLIENTS'>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [availableFromDate, setAvailableFromDate] = useState('');
  const [activeUntilDate, setActiveUntilDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientNameMap = useMemo(
    () => new Map(allClients.map((c) => [c.id, c.name])),
    [allClients]
  );

  const existingClientTitles = useMemo(
    () => new Set(clientPlans.map((p) => p.title.trim().toLowerCase())),
    [clientPlans]
  );

  const templateCount = useMemo(
    () => assignablePlans.filter((p) => !p.clientId || !p.clientId.trim()).length,
    [assignablePlans]
  );
  const otherClientCount = assignablePlans.length - templateCount;

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignablePlans
      .filter((plan) => {
        const isTemplate = !plan.clientId || !plan.clientId.trim();
        if (sourceFilter === 'TEMPLATES' && !isTemplate) return false;
        if (sourceFilter === 'CLIENTS' && isTemplate) return false;
        if (!q) return true;
        const ownerName = isTemplate ? 'modelo sem aluno' : clientNameMap.get(plan.clientId) || '';
        return (
          plan.title.toLowerCase().includes(q) ||
          (plan.splitLabel || '').toLowerCase().includes(q) ||
          ownerName.toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const aIsTemplate = !a.clientId || !a.clientId.trim() ? 0 : 1;
        const bIsTemplate = !b.clientId || !b.clientId.trim() ? 0 : 1;
        if (aIsTemplate !== bIsTemplate) return aIsTemplate - bIsTemplate;
        return a.title.localeCompare(b.title, 'pt');
      });
  }, [assignablePlans, sourceFilter, search, clientNameMap]);

  const togglePlan = (planId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  };

  const selectedPlans = useMemo(
    () => assignablePlans.filter((p) => selectedIds.has(p.id)),
    [assignablePlans, selectedIds]
  );

  return (
    <Modal
      open
      title="Atribuir Planos de Treino"
      subtitle={`Seleciona 1 ou mais planos já criados para atribuir a ${client.name}`}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="space-y-3" data-testid="assign_existing_plans_modal">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Procurar plano, grupo ou aluno de origem..."
            className="pl-9"
            data-testid="assign_plans_search_input"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL' as const, label: `Todos (${assignablePlans.length})` },
                { id: 'TEMPLATES' as const, label: `Modelos (${templateCount})` },
                { id: 'CLIENTS' as const, label: `De outros alunos (${otherClientCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                  sourceFilter === opt.id
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs font-semibold text-[#FACC15] hover:underline"
            >
              Limpar ({selectedIds.size})
            </button>
          )}
        </div>

        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {filteredPlans.length === 0 ? (
            <p className="rounded-xl border border-[#323238] bg-[#161619] p-4 text-center text-xs text-[#A1A1AA]">
              Nenhum plano encontrado com este filtro.
            </p>
          ) : (
            filteredPlans.map((plan) => {
              const checked = selectedIds.has(plan.id);
              const isTemplate = !plan.clientId || !plan.clientId.trim();
              const ownerName = isTemplate
                ? null
                : clientNameMap.get(plan.clientId) || 'Outro aluno';
              const exCount = itemCountByPlanId.get(plan.id) || 0;
              const hasSameTitle = existingClientTitles.has(plan.title.trim().toLowerCase());

              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => togglePlan(plan.id)}
                  data-testid={`assign_plan_option_${plan.id}`}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                    checked
                      ? 'border-[#EAB308] bg-[#3D3314]/55'
                      : 'border-[#323238] bg-[#242429] hover:border-[#52525B]'
                  }`}
                >
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      checked
                        ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                        : 'border-[#52525B] bg-[#161619]'
                    }`}
                  >
                    {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[#F4F4F5]">
                        {plan.title}
                      </span>
                      {isTemplate ? (
                        <StatusPill tone="gold">Modelo</StatusPill>
                      ) : (
                        <StatusPill tone="neutral">De: {ownerName}</StatusPill>
                      )}
                      {hasSameTitle && <StatusPill tone="amber">Já tem igual</StatusPill>}
                    </div>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      {exCount} exercício{exCount === 1 ? '' : 's'}
                      {plan.splitLabel ? ` · ${plan.splitLabel}` : ''}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="rounded-xl border border-[#323238] bg-[#161619] p-3 space-y-3">
          <div>
            <FieldLabel>Disponível para o aluno a partir de (opcional)</FieldLabel>
            <Input
              type="date"
              value={availableFromDate}
              onChange={(e) => setAvailableFromDate(e.target.value)}
              aria-label="Disponível a partir de"
            />
            <p className="mt-1 text-[11px] text-[#A1A1AA]">
              Deixa vazio para ficar disponível imediatamente.
            </p>
          </div>
          <div className="border-t border-[#323238] pt-2.5 space-y-1.5">
            <FieldLabel>Tempo ativo para o aluno (opcional)</FieldLabel>
            <div className="flex flex-wrap gap-1.5">
              {(() => {
                const baseIso = availableFromDate || getTodayIso();
                return [
                  { label: 'Sem limite', value: '' },
                  { label: '2 sem', value: addDaysToIsoDate(baseIso, 14) },
                  { label: '4 sem', value: addDaysToIsoDate(baseIso, 28) },
                  { label: '6 sem', value: addDaysToIsoDate(baseIso, 42) },
                  { label: '8 sem', value: addDaysToIsoDate(baseIso, 56) },
                  { label: '1 mês', value: addMonthsToIsoDate(baseIso, 1) },
                  { label: '3 meses', value: addMonthsToIsoDate(baseIso, 3) },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setActiveUntilDate(opt.value)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                      activeUntilDate === opt.value
                        ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                        : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ));
              })()}
            </div>
            <Input
              type="date"
              min={availableFromDate || getTodayIso()}
              value={activeUntilDate}
              onChange={(e) => setActiveUntilDate(e.target.value)}
              aria-label="Ativo até"
            />
            <p className="text-[11px] text-[#A1A1AA]">
              {activeUntilDate
                ? `Fica ativo até ${formatIsoPt(activeUntilDate)}; depois desaparece para o aluno.`
                : 'Deixa vazio para ficar ativo sem limite de tempo.'}
            </p>
          </div>
        </div>

        {error && <p className="text-xs font-semibold text-[#EF4444]">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <SecondaryButton type="button" disabled={saving} onClick={onClose}>
            Cancelar
          </SecondaryButton>
          <GoldButton
            type="button"
            disabled={saving || selectedPlans.length === 0}
            data-testid="confirm_assign_plans_btn"
            onClick={async () => {
              setSaving(true);
              setError(null);
              try {
                await onConfirm(selectedPlans, availableFromDate, activeUntilDate);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'Não foi possível atribuir os planos selecionados.'
                );
                setSaving(false);
              }
            }}
          >
            <CopyPlus className="h-4 w-4" />
            {saving
              ? 'A atribuir...'
              : selectedPlans.length === 0
              ? 'Seleciona 1 ou mais planos'
              : `Atribuir ${selectedPlans.length} plano${selectedPlans.length > 1 ? 's' : ''}`}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};
