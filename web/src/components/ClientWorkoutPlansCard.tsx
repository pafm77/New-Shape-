import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CopyPlus,
  Dumbbell,
  ExternalLink,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ClientRecord,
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
              const isFutureScheduled = Boolean(scheduledDate && scheduledDate > todayIso);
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
                      {isFutureScheduled && (
                        <StatusPill tone="blue">
                          <Calendar className="h-3 w-3" />
                          {formatIsoPt(scheduledDate)}
                        </StatusPill>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      {exCount} exercício{exCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingPlanId === plan.id}
                    aria-label={`Remover plano ${plan.title}`}
                    onClick={async () => {
                      if (
                        !window.confirm(
                          `Remover o plano "${plan.title}" de ${client.name}?`
                        )
                      ) {
                        return;
                      }
                      setDeletingPlanId(plan.id);
                      try {
                        await repo.deleteWorkoutPlan(uid, plan.id, workoutPlanItems);
                        onBanner(`Plano "${plan.title}" removido.`);
                      } catch (err) {
                        onBanner(
                          err instanceof Error ? err.message : 'Erro ao remover plano.'
                        );
                      } finally {
                        setDeletingPlanId(null);
                      }
                    }}
                    className="rounded-lg p-2 text-[#A1A1AA] transition hover:bg-[#3B1518] hover:text-[#EF4444] disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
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
          onConfirm={async (selectedPlans, availableFromDate) => {
            const count = await repo.assignWorkoutPlansToClient(
              uid,
              selectedPlans,
              workoutPlanItems,
              client.id,
              availableFromDate
            );
            setShowAssignModal(false);
            const schedSuffix =
              availableFromDate && availableFromDate > todayIso
                ? ` · acesso em ${formatIsoPt(availableFromDate)}`
                : '';
            onBanner(
              count === 1
                ? `1 plano atribuído a ${client.name}${schedSuffix} ✓`
                : `${count} planos atribuídos a ${client.name}${schedSuffix} ✓`
            );
          }}
        />
      )}
    </>
  );
};

const AssignExistingPlansModal: React.FC<{
  client: ClientRecord;
  allClients: ClientRecord[];
  clientPlans: WorkoutPlanRecord[];
  assignablePlans: WorkoutPlanRecord[];
  itemCountByPlanId: Map<string, number>;
  onClose: () => void;
  onConfirm: (selectedPlans: WorkoutPlanRecord[], availableFromDate: string) => Promise<void>;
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

        <div className="rounded-xl border border-[#323238] bg-[#161619] p-3">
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
                await onConfirm(selectedPlans, availableFromDate);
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
