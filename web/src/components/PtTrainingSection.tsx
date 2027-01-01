import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { scrollPageToTop } from './ScrollToTopButton';
import { Calendar, ChevronDown, ChevronUp, Clock, Copy, Dumbbell, ExternalLink, Eye, FileText, Link2, Maximize2, MessageCircle, Minimize2, Play, Plus, Search, Trash2, Unlink, Users, X, Zap } from 'lucide-react';
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  BookingRecord,
  ClientRecord,
  ExerciseRecord,
  findRelatedWorkoutPlans,
  formatBlockItemLabel,
  groupWorkoutPlanItems,
  isWorkoutPlanExpired,
  isWorkoutPlanScheduledForFuture,
  MessageTemplateRecord,
  StudioSettingsRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
  WorkoutFeedbackRecord,
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
  normalizeTrainingType,
  trainingTypeShortLabel,
} from '../types/studio';
import * as repo from '../services/firestoreRepository';
import {
  buildDuplicatePlanTitle,
  formatWorkoutPlanWhatsAppText,
  openWorkoutPlanPdfReport,
} from '../services/workoutPlanShare';
import { DEFAULT_MUSCLE_GROUPS } from '../data/seedCatalog';
import {
  BrandCard,
  EmptyState,
  FieldLabel,
  GoldButton,
  Input,
  Modal,
  SecondaryButton,
  StatusPill,
  Textarea,
} from './UiPrimitives';
import { ExerciseLastLoadBadge } from './ExerciseLastLoadBadge';
import { PtTrainingAgendaView } from './PtTrainingAgendaView';
import { PtTrainingMarcacoesView } from './PtTrainingMarcacoesView';
import { PtRecentFeedbackCard } from './StudentEngagementWidgets';
import { AssignExistingPlansModal } from './ClientWorkoutPlansCard';

const ExerciseProgressModal = lazy(() =>
  import('./ExerciseProgressModal').then((m) => ({ default: m.ExerciseProgressModal }))
);
const PtLiveCoachingView = lazy(() =>
  import('./PtLiveCoachingView').then((m) => ({ default: m.PtLiveCoachingView }))
);

interface PtTrainingSectionProps {
  uid: string;
  clients: ClientRecord[];
  weeks: TrainingWeekRecord[];
  activeWeek: TrainingWeekRecord | null;
  sessions: TrainingSessionRecord[];
  bookings: BookingRecord[];
  exercises: ExerciseRecord[];
  workoutPlans: WorkoutPlanRecord[];
  workoutPlanItems: WorkoutPlanItemRecord[];
  workoutLoadLogs: WorkoutLoadLogRecord[];
  workoutFeedback?: WorkoutFeedbackRecord[];
  templates: MessageTemplateRecord[];
  settings: StudioSettingsRecord;
  initialClientId?: string;
  onShiftWeek: (delta: number) => void;
  onOpenWhatsApp: (phone: string | null, msg: string) => void;
  onBanner: (msg: string) => void;
}

const PtPlanExerciseLogInputs: React.FC<{
  uid: string;
  clientId: string;
  planId: string;
  item: WorkoutPlanItemRecord;
  onBanner: (msg: string) => void;
}> = ({ uid, clientId, planId, item, onBanner }) => {
  const [open, setOpen] = useState(false);
  const [loadDraft, setLoadDraft] = useState(item.loadKg || '');
  const [repsDraft, setRepsDraft] = useState(item.lastRepsDone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoadDraft(item.loadKg || '');
  }, [item.loadKg]);

  useEffect(() => {
    setRepsDraft(item.lastRepsDone || '');
  }, [item.lastRepsDone]);

  const formatLoadInput = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^\d+([.,]\d+)?$/.test(trimmed)) {
      return `${trimmed.replace(',', '.')} kg`;
    }
    return trimmed;
  };

  const formattedLoad = formatLoadInput(loadDraft).slice(0, 40);
  const cleanReps = repsDraft.trim().slice(0, 40);
  const savedLoad = (item.loadKg || '').trim();
  const savedReps = (item.lastRepsDone || '').trim();
  const hasChanged = formattedLoad !== savedLoad || cleanReps !== savedReps;
  const hasAnyValue = formattedLoad.length > 0 || cleanReps.length > 0;

  const handleSave = async () => {
    if (saving || !hasChanged || !hasAnyValue) return;
    setSaving(true);
    try {
      const prevForStorage = (formattedLoad !== savedLoad ? savedLoad : item.lastLoadKg || formattedLoad).trim();
      await repo.updateWorkoutPlanItemLoad(
        uid,
        item.id,
        formattedLoad,
        prevForStorage,
        {
          clientId,
          planId,
          exerciseId: item.exerciseId,
          exerciseName: item.exerciseName,
        },
        cleanReps
      );
      const parts = [formattedLoad, cleanReps ? `${cleanReps} reps` : ''].filter(Boolean);
      onBanner(
        parts.length > 0
          ? `Registo de "${item.exerciseName}" guardado (${parts.join(' · ')})!`
          : `Registo de "${item.exerciseName}" atualizado!`
      );
      setOpen(false);
    } catch {
      onBanner('Não foi possível guardar o peso e as repetições.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1 text-[11px] font-semibold text-[#FACC15] transition hover:border-[#EAB308]"
        >
          <Dumbbell className="h-3 w-3" />
          Peso / Reps
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-[#EAB308]/35 bg-[#161619] p-2.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1">
          <label className="block text-[10px] font-bold uppercase tracking-wide text-[#A1A1AA]">
            Peso (kg)
          </label>
          <input
            type="text"
            value={loadDraft}
            onChange={(e) => setLoadDraft(e.target.value.slice(0, 40))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
            placeholder="Ex.: 40 kg"
            aria-label={`Peso (kg) para ${item.exerciseName}`}
            className="min-h-[36px] w-full rounded-lg border border-[#323238] bg-[#242429] px-2.5 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-[10px] font-bold uppercase tracking-wide text-[#A1A1AA]">
            Repetições
          </label>
          <input
            type="text"
            value={repsDraft}
            onChange={(e) => setRepsDraft(e.target.value.slice(0, 40))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
            placeholder={item.reps ? `Ex.: ${item.reps}` : 'Ex.: 12, 11, 10'}
            aria-label={`Repetições para ${item.exerciseName}`}
            className="min-h-[36px] w-full rounded-lg border border-[#323238] bg-[#242429] px-2.5 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving || !hasChanged || !hasAnyValue}
            onClick={() => void handleSave()}
            className={`inline-flex min-h-[36px] flex-1 items-center justify-center rounded-lg px-3 text-xs font-bold transition sm:flex-none ${
              hasChanged && hasAnyValue
                ? 'bg-[#EAB308] text-[#121214] hover:bg-[#FACC15]'
                : 'border border-[#323238] bg-[#1B1B1E] text-[#71717A] cursor-not-allowed'
            }`}
          >
            {saving ? 'A guardar...' : 'Guardar'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLoadDraft(item.loadKg || '');
              setRepsDraft(item.lastRepsDone || '');
              setOpen(false);
            }}
            className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#323238] bg-[#242429] px-2.5 text-xs font-semibold text-[#A1A1AA] hover:text-white"
            aria-label="Fechar"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

export const PtTrainingSection: React.FC<PtTrainingSectionProps> = ({
  uid,
  clients,
  weeks,
  activeWeek,
  sessions,
  bookings,
  exercises,
  workoutPlans,
  workoutPlanItems,
  workoutLoadLogs,
  workoutFeedback = [],
  templates,
  settings,
  initialClientId,
  onShiftWeek,
  onOpenWhatsApp,
  onBanner,
}) => {
  const [subTab, setSubTab] = useState<'plans' | 'marcacoes' | 'agenda' | 'library'>('plans');
  const activeClients = useMemo(() => clients.filter((c) => c.active), [clients]);
  const [selectedClientId, setSelectedClientId] = useState(
    initialClientId || activeClients[0]?.id || ''
  );

  const effectiveClient =
    activeClients.find((c) => c.id === selectedClientId) || activeClients[0] || null;

  const [plansViewMode, setPlansViewMode] = useState<'client' | 'drafts'>('client');
  const [clientSearch, setClientSearch] = useState('');
  const [liveCoachingPlanId, setLiveCoachingPlanId] = useState<string | null>(null);
  useEffect(() => {
    scrollPageToTop(false);
  }, [subTab, plansViewMode, liveCoachingPlanId]);
  const [showNewPlan, setShowNewPlan] = useState(false);
  const [showAssignExistingForClient, setShowAssignExistingForClient] = useState(false);
  const [showBulkAssignModels, setShowBulkAssignModels] = useState(false);
  const [targetPlan, setTargetPlan] = useState<WorkoutPlanRecord | null>(null);
  const [assignPlan, setAssignPlan] = useState<WorkoutPlanRecord | null>(null);
  const [duplicatePlan, setDuplicatePlan] = useState<WorkoutPlanRecord | null>(null);
  const [schedulePlan, setSchedulePlan] = useState<WorkoutPlanRecord | null>(null);
  const [deleteConfirmPlan, setDeleteConfirmPlan] = useState<WorkoutPlanRecord | null>(null);
  const [deletingPlatformPlan, setDeletingPlatformPlan] = useState(false);
  const [historyItem, setHistoryItem] = useState<{
    item: WorkoutPlanItemRecord;
    clientId: string;
  } | null>(null);
  const [collapsedPlanIds, setCollapsedPlanIds] = useState<Set<string>>(() => new Set());

  const togglePlanCollapsed = (planId: string) => {
    setCollapsedPlanIds((prev) => {
      const next = new Set(prev);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  };

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const planCountByClientId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of workoutPlans) {
      const cid = (p.clientId || '').trim();
      if (!cid) continue;
      map.set(cid, (map.get(cid) ?? 0) + 1);
    }
    return map;
  }, [workoutPlans]);

  const filteredActiveClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return activeClients;
    return activeClients.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)
    );
  }, [activeClients, clientSearch]);

  const unassignedPlans = useMemo(
    () => workoutPlans.filter((p) => !p.clientId || !p.clientId.trim()),
    [workoutPlans]
  );

  const clientPlans = useMemo(
    () =>
      effectiveClient
        ? workoutPlans.filter((p) => p.clientId === effectiveClient.id)
        : [],
    [workoutPlans, effectiveClient]
  );

  const itemCountByPlanId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of workoutPlanItems) {
      map.set(item.planId, (map.get(item.planId) ?? 0) + 1);
    }
    return map;
  }, [workoutPlanItems]);

  const assignablePlansForClient = useMemo(
    () =>
      effectiveClient
        ? workoutPlans.filter((p) => p.clientId !== effectiveClient.id)
        : [],
    [workoutPlans, effectiveClient]
  );

  const displayedPlans = plansViewMode === 'drafts' ? unassignedPlans : clientPlans;

  const clientFeedback = useMemo(
    () =>
      effectiveClient
        ? workoutFeedback.filter((f) => f.clientId === effectiveClient.id)
        : [],
    [workoutFeedback, effectiveClient]
  );

  const liveCoachingPlan = liveCoachingPlanId
    ? workoutPlans.find((p) => p.id === liveCoachingPlanId) || null
    : null;
  const liveCoachingClient = liveCoachingPlan
    ? clients.find((c) => c.id === liveCoachingPlan.clientId) || null
    : null;

  if (liveCoachingPlan && liveCoachingClient) {
    const liveItems = workoutPlanItems.filter((i) => i.planId === liveCoachingPlan.id);
    return (
      <Suspense
        fallback={
          <div className="flex items-center justify-center rounded-2xl border border-[#323238] bg-[#1B1B1E] p-8 text-xs text-[#A1A1AA]">
            A iniciar acompanhamento presencial…
          </div>
        }
      >
        <PtLiveCoachingView
          uid={uid}
          client={liveCoachingClient}
          plan={liveCoachingPlan}
          planItems={liveItems}
          workoutPlans={workoutPlans}
          allWorkoutPlanItems={workoutPlanItems}
          workoutLoadLogs={workoutLoadLogs}
          onClose={() => setLiveCoachingPlanId(null)}
          onBanner={onBanner}
        />
      </Suspense>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-1.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setSubTab('plans')}
          className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition ${
            subTab === 'plans'
              ? 'bg-[#EAB308] text-[#121214]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Planos
        </button>
        <button
          type="button"
          onClick={() => setSubTab('marcacoes')}
          className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition ${
            subTab === 'marcacoes'
              ? 'bg-[#EAB308] text-[#121214]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Marcações
        </button>
        <button
          type="button"
          onClick={() => setSubTab('agenda')}
          className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition ${
            subTab === 'agenda'
              ? 'bg-[#EAB308] text-[#121214]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Agenda
        </button>
        <button
          type="button"
          onClick={() => setSubTab('library')}
          className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition ${
            subTab === 'library'
              ? 'bg-[#EAB308] text-[#121214]'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          Exercícios ({exercises.length})
        </button>
      </div>

      {subTab === 'plans' ? (
        <div className="space-y-4 lg:flex lg:items-start lg:gap-5 lg:space-y-0">
          {/* Tablet/Desktop sticky left panel */}
          <div
            role="region"
            aria-label="Seletor de alunos e modelos"
            className="hidden lg:sticky lg:top-[78px] lg:flex lg:max-h-[calc(100vh-100px)] lg:w-72 xl:w-80 lg:shrink-0 lg:flex-col gap-3 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-3.5"
          >
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#323238] bg-[#121214] p-1">
              <button
                type="button"
                onClick={() => setPlansViewMode('client')}
                className={`min-h-[34px] rounded-lg text-[11px] font-bold transition ${
                  plansViewMode === 'client'
                    ? 'bg-[#EAB308] text-[#121214]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Por Aluno
              </button>
              <button
                type="button"
                onClick={() => setPlansViewMode('drafts')}
                className={`min-h-[34px] rounded-lg text-[11px] font-bold transition ${
                  plansViewMode === 'drafts'
                    ? 'bg-[#EAB308] text-[#121214]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Modelos ({unassignedPlans.length})
              </button>
            </div>

            <GoldButton fullWidth onClick={() => setShowNewPlan(true)}>
              <Plus className="h-4 w-4" />
              Novo Plano de Treino
            </GoldButton>

            {plansViewMode === 'client' && effectiveClient && assignablePlansForClient.length > 0 && (
              <SecondaryButton fullWidth onClick={() => setShowAssignExistingForClient(true)}>
                <Copy className="h-4 w-4" />
                Adicionar Planos ao Aluno
              </SecondaryButton>
            )}

            {plansViewMode === 'drafts' && unassignedPlans.length > 0 && activeClients.length > 0 && (
              <SecondaryButton fullWidth onClick={() => setShowBulkAssignModels(true)}>
                <Users className="h-4 w-4" />
                Atribuir / Agendar Vários
              </SecondaryButton>
            )}

            {plansViewMode === 'client' ? (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                  <input
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Filtrar aluno..."
                    aria-label="Filtrar alunos no editor de planos"
                    className="w-full rounded-xl border border-[#323238] bg-[#242429] py-2 pl-8 pr-2.5 text-xs text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
                  />
                </div>
                <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
                  {filteredActiveClients.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-[#71717A]">
                      Sem alunos correspondentes.
                    </p>
                  ) : (
                    filteredActiveClients.map((c) => {
                      const isSelected = c.id === effectiveClient?.id;
                      const count = planCountByClientId.get(c.id) ?? 0;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedClientId(c.id)}
                          aria-current={isSelected ? 'true' : undefined}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                            isSelected
                              ? 'border-[#EAB308]/70 bg-[#3D3314]/55 text-[#F4F4F5]'
                              : 'border-transparent text-[#D4D4D8] hover:border-[#323238] hover:bg-[#242429]'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold">{c.name}</span>
                            <span className="block truncate text-[10px] text-[#A1A1AA]">
                              {trainingTypeShortLabel(normalizeTrainingType(c.trainingType))}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                              count > 0
                                ? 'bg-[#EAB308]/15 text-[#FACC15]'
                                : 'bg-[#242429] text-[#71717A]'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <p className="rounded-xl border border-[#323238] bg-[#242429] p-3 text-xs leading-relaxed text-[#A1A1AA]">
                Cria modelos reutilizáveis sem aluno associado. Monta os exercícios uma vez e atribui
                a vários alunos quando quiseres, com data agendada se preferires.
              </p>
            )}
          </div>

          {/* Right main plan editor pane (full width on mobile) */}
          <div className="min-w-0 flex-1 space-y-4">
          <div className="lg:hidden">
          <BrandCard>
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-[#323238] bg-[#121214] p-1">
              <button
                type="button"
                onClick={() => setPlansViewMode('client')}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                  plansViewMode === 'client'
                    ? 'bg-[#EAB308] text-[#121214]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Por Aluno
              </button>
              <button
                type="button"
                onClick={() => setPlansViewMode('drafts')}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                  plansViewMode === 'drafts'
                    ? 'bg-[#EAB308] text-[#121214]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Sem Aluno / Modelos ({unassignedPlans.length})
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              {plansViewMode === 'client' ? (
                <div className="flex-1">
                  <FieldLabel>Selecionar Aluno</FieldLabel>
                  <select
                    value={effectiveClient?.id || ''}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="w-full rounded-xl border border-[#323238] bg-[#242429] px-3.5 py-2.5 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
                  >
                    {activeClients.length === 0 ? (
                      <option value="">Sem alunos ativos</option>
                    ) : (
                      activeClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <p className="flex-1 text-xs text-[#A1A1AA]">
                  Cria modelos ou planos de treino sem aluno associado. Monta os exercícios primeiro e
                  atribui-os aos alunos quando quiseres, com data agendada se preferires.
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <GoldButton onClick={() => setShowNewPlan(true)}>
                  <Plus className="h-4 w-4" />
                  Novo Plano de Treino
                </GoldButton>
                {plansViewMode === 'client' && effectiveClient && assignablePlansForClient.length > 0 && (
                  <SecondaryButton onClick={() => setShowAssignExistingForClient(true)}>
                    <Copy className="h-4 w-4" />
                    Adicionar Planos
                  </SecondaryButton>
                )}
                {plansViewMode === 'drafts' && unassignedPlans.length > 0 && activeClients.length > 0 && (
                  <SecondaryButton onClick={() => setShowBulkAssignModels(true)}>
                    <Users className="h-4 w-4" />
                    Atribuir / Agendar Vários
                  </SecondaryButton>
                )}
              </div>
            </div>
          </BrandCard>
          </div>

          <div className="hidden items-center justify-between gap-3 rounded-2xl border border-[#323238] bg-[#1B1B1E] px-4 py-3 lg:flex">
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#F4F4F5]">
                {plansViewMode === 'drafts'
                  ? `Modelos reutilizáveis (${unassignedPlans.length})`
                  : effectiveClient
                  ? `Planos de ${effectiveClient.name}`
                  : 'Sem aluno selecionado'}
              </p>
              <p className="text-xs text-[#A1A1AA]">
                {plansViewMode === 'drafts'
                  ? 'Edita uma vez e atribui a qualquer aluno em segundos.'
                  : `${clientPlans.length} plano(s) · ${clientFeedback.length} feedback(s) recentes`}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[#323238] bg-[#242429] px-3 py-1 text-[11px] font-bold text-[#FACC15]">
              {exercises.length} exercícios na biblioteca
            </span>
          </div>

          {displayedPlans.length === 0 ? (
            <EmptyState
              icon={<Dumbbell className="h-6 w-6" />}
              title={
                plansViewMode === 'drafts' ? 'Sem planos por atribuir' : 'Sem planos atribuídos'
              }
              subtitle={
                plansViewMode === 'drafts'
                  ? 'Cria um plano sem aluno para montar os exercícios primeiro e atribuí-lo mais tarde.'
                  : `Cria um plano para ${effectiveClient?.name || 'este aluno'} e escolhe exercícios da biblioteca.`
              }
            />
          ) : (
            <div className="space-y-4">
              {displayedPlans.length > 1 && (() => {
                const allCollapsed = displayedPlans.every((p) => collapsedPlanIds.has(p.id));
                return (
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs font-semibold text-[#A1A1AA]">
                      {displayedPlans.length} planos de treino
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCollapsedPlanIds((prev) => {
                          const next = new Set(prev);
                          if (allCollapsed) {
                            displayedPlans.forEach((p) => next.delete(p.id));
                          } else {
                            displayedPlans.forEach((p) => next.add(p.id));
                          }
                          return next;
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#323238] bg-[#242429] px-3 py-1.5 text-xs font-bold text-[#FACC15] transition hover:border-[#EAB308]"
                    >
                      {allCollapsed ? (
                        <>
                          <Maximize2 className="h-3.5 w-3.5" />
                          Maximizar todos
                        </>
                      ) : (
                        <>
                          <Minimize2 className="h-3.5 w-3.5" />
                          Minimizar todos
                        </>
                      )}
                    </button>
                  </div>
                );
              })()}

              {displayedPlans.map((plan) => {
                const items = workoutPlanItems
                  .filter((i) => i.planId === plan.id)
                  .sort((a, b) => a.orderIndex - b.orderIndex);
                const isDraft = !plan.clientId || !plan.clientId.trim();
                const scheduledDate = (plan.availableFromDate || '').trim();
                const activeUntil = (plan.activeUntilDate || '').trim();
                const isScheduledFuture = !isDraft && isWorkoutPlanScheduledForFuture(plan, todayIso);
                const isExpired = !isDraft && isWorkoutPlanExpired(plan, todayIso);
                const hasEndDate = /^\d{4}-\d{2}-\d{2}$/.test(activeUntil);
                const isExpanded = !collapsedPlanIds.has(plan.id);
                const assignedStudentsCount = isDraft
                  ? new Set(
                      findRelatedWorkoutPlans(plan, workoutPlans)
                        .map((p) => (p.clientId || '').trim())
                        .filter(Boolean)
                    ).size
                  : 0;

                return (
                  <BrandCard key={plan.id} highlight>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => togglePlanCollapsed(plan.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <h3 className="text-lg font-bold text-[#F4F4F5]">{plan.title}</h3>
                        {(plan.splitLabel || !isExpanded) && (
                          <p className="text-xs font-semibold text-[#FACC15]">
                            {[plan.splitLabel, !isExpanded ? `${items.length} exercício(s)` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => togglePlanCollapsed(plan.id)}
                          aria-label={isExpanded ? 'Minimizar plano' : 'Maximizar plano'}
                          title={isExpanded ? 'Minimizar plano' : 'Maximizar plano'}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#242429] px-2 py-1.5 text-[11px] font-bold text-[#FACC15] transition hover:border-[#EAB308]"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Minimizar</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Maximizar</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmPlan(plan)}
                          aria-label="Apagar plano da plataforma"
                          title="Apagar plano da plataforma (desaparece para todos os alunos)"
                          className="rounded-lg p-1.5 text-[#EF4444] hover:bg-[#3B1518]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      {isDraft ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone="gold">Sem aluno · Modelo</StatusPill>
                          <span className="text-xs text-[#A1A1AA]">
                            {items.length} exercício(s)
                            {assignedStudentsCount > 0
                              ? ` · ativo em ${assignedStudentsCount} aluno${assignedStudentsCount > 1 ? 's' : ''}`
                              : ''}
                          </span>
                        </div>
                      ) : isExpired ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone="red">
                            Expirado · {formatIsoPt(activeUntil)}
                          </StatusPill>
                          <span className="text-xs text-[#A1A1AA]">
                            Oculto para o aluno (tempo ativo terminou)
                          </span>
                        </div>
                      ) : isScheduledFuture ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone="amber">
                            Agendado · {formatIsoPt(scheduledDate)}
                            {hasEndDate ? ` até ${formatIsoPt(activeUntil)}` : ''}
                          </StatusPill>
                          <span className="text-xs text-[#A1A1AA]">
                            Oculto para o aluno até {formatIsoPt(scheduledDate)}
                          </span>
                        </div>
                      ) : hasEndDate ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone="green">
                            <Clock className="h-3 w-3" />
                            Ativo até {formatIsoPt(activeUntil)}
                          </StatusPill>
                        </div>
                      ) : (
                        <StatusPill tone="green">Visível para o aluno · Sem limite</StatusPill>
                      )}

                      {!isDraft && (
                        <div className="flex flex-wrap items-center gap-2">
                          {items.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setLiveCoachingPlanId(plan.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#EAB308]/50 bg-[#3D3314]/60 px-2.5 py-1 text-xs font-semibold text-[#FACC15] transition hover:bg-[#3D3314]"
                              title="Acompanhar Treino (Presencial)"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              <span className="sm:hidden">Presencial</span>
                              <span className="hidden sm:inline">Acompanhar (Presencial)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSchedulePlan(plan)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1 text-xs font-semibold text-[#FACC15] hover:border-[#EAB308]"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            {isExpired
                              ? 'Reativar / Prazo'
                              : isScheduledFuture || hasEndDate
                              ? 'Alterar prazo'
                              : 'Definir prazo'}
                          </button>
                          {isScheduledFuture && (
                            <button
                              type="button"
                              onClick={async () => {
                                await repo.updateWorkoutPlanSchedule(
                                  uid,
                                  plan.id,
                                  '',
                                  activeUntil
                                );
                                onBanner('Plano disponibilizado imediatamente ao aluno!');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#22C55E]/40 bg-[#143521] px-2.5 py-1 text-xs font-semibold text-[#22C55E] hover:bg-[#19452A]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Libertar agora
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDuplicatePlan(plan)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1 text-xs font-semibold text-[#F4F4F5] transition hover:border-[#EAB308] hover:text-[#FACC15]"
                        title="Duplicar plano como cópia independente"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const planClient = isDraft
                            ? null
                            : clients.find((c) => c.id === plan.clientId) || effectiveClient;
                          const ok = openWorkoutPlanPdfReport({
                            plan,
                            items,
                            client: planClient,
                          });
                          if (!ok) {
                            onBanner('Permite pop-ups no browser para gerar a ficha PDF do plano.');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#242429] px-2.5 py-1 text-xs font-semibold text-[#F4F4F5] transition hover:border-[#EAB308] hover:text-[#FACC15]"
                        title="Gerar ficha em PDF / imprimir"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const planClient = isDraft
                            ? null
                            : clients.find((c) => c.id === plan.clientId) || effectiveClient;
                          const text = formatWorkoutPlanWhatsAppText(
                            plan,
                            items,
                            planClient?.name
                          );
                          onOpenWhatsApp(planClient?.phone || null, text);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#22C55E]/40 bg-[#143521]/80 px-2.5 py-1 text-xs font-semibold text-[#4ADE80] transition hover:border-[#22C55E] hover:bg-[#19452A]"
                        title="Enviar plano de treino por WhatsApp"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </button>
                    </div>

                    {isExpanded && (
                      <>
                    <div className="my-3 border-t border-[#323238]" />

                    {items.length === 0 ? (
                      <p className="text-xs text-[#A1A1AA]">Ainda sem exercícios neste plano.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {(() => {
                          const blocks = groupWorkoutPlanItems(items);
                          let flatIdx = 0;
                          return blocks.map((block, blockIdx) => {
                            if (block.isGrouped) {
                              const startIdx = flatIdx;
                              flatIdx += block.items.length;
                              return (
                                <div
                                  key={`group_${block.supersetGroup}_${startIdx}`}
                                  className="rounded-xl border border-[#EAB308]/55 border-l-4 border-l-[#EAB308] bg-[#242429]/75 p-3 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <StatusPill tone="gold">{block.groupLabel}</StatusPill>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await repo.ungroupSupersetBlock(uid, block.items);
                                        onBanner('Grupo de exercícios separado.');
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1 text-[11px] font-semibold text-[#A1A1AA] hover:border-[#EAB308] hover:text-[#F4F4F5]"
                                    >
                                      <Unlink className="h-3.5 w-3.5" />
                                      Desagrupar
                                    </button>
                                  </div>
                                  {block.items.map((item, inIdx) => {
                                    const isNonLast = inIdx < block.items.length - 1;
                                    const isLast = inIdx === block.items.length - 1;
                                    return (
                                      <div key={item.id} className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-3 py-1">
                                          <div className="min-w-0 flex-1 space-y-1.5">
                                            <p className="text-sm font-bold text-[#F4F4F5]">
                                              {formatBlockItemLabel(block, inIdx)}. {item.exerciseName}
                                            </p>
                                            <p className="text-xs font-medium text-[#EAB308]">
                                              {item.sets} séries × {item.reps}
                                              {item.loadKg ? ` · ${item.loadKg}` : ''}
                                              {item.lastRepsDone ? ` · Feitas: ${item.lastRepsDone} reps` : ''} ·{' '}
                                              {isNonLast
                                                ? 'Sem descanso → passa ao seguinte'
                                                : isLast
                                                ? `Descanso após bloco: ${item.restSeconds}s`
                                                : `Descanso ${item.restSeconds}s`}
                                            </p>
                                            {!isDraft && (
                                              <ExerciseLastLoadBadge
                                                item={item}
                                                clientId={plan.clientId}
                                                workoutPlans={workoutPlans}
                                                workoutPlanItems={workoutPlanItems}
                                                workoutLoadLogs={workoutLoadLogs}
                                                onOpenHistory={() =>
                                                  setHistoryItem({ item, clientId: plan.clientId })
                                                }
                                              />
                                            )}
                                            {item.notes && (
                                              <p className="text-xs text-[#A1A1AA]">{item.notes}</p>
                                            )}
                                            {!isDraft && (
                                              <PtPlanExerciseLogInputs
                                                uid={uid}
                                                clientId={plan.clientId}
                                                planId={plan.id}
                                                item={item}
                                                onBanner={onBanner}
                                              />
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              repo.removeExerciseFromPlan(
                                                uid,
                                                item.id,
                                                workoutPlanItems
                                              )
                                            }
                                            className="rounded-lg p-1.5 text-[#EF4444] hover:bg-[#3B1518]"
                                          >
                                            <X className="h-4 w-4" />
                                          </button>
                                        </div>
                                        {isNonLast && (
                                          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#EAB308]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FACC15]">
                                            <Zap className="h-3 w-3" />
                                            Sem descanso · passa logo ao seguinte
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }

                            const item = block.items[0];
                            const prevItem = flatIdx > 0 ? items[flatIdx - 1] : null;
                            flatIdx += 1;
                            return (
                              <div
                                key={item.id}
                                className={
                                  blockIdx > 0 ? 'border-t border-[#323238]/60 pt-2' : ''
                                }
                              >
                                {prevItem && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await repo.linkExerciseWithPrevious(uid, prevItem, item);
                                      onBanner('Exercícios agrupados sem descanso entre eles!');
                                    }}
                                    className="mb-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#FACC15] hover:bg-[#EAB308]/15"
                                  >
                                    <Link2 className="h-3.5 w-3.5" />
                                    Agrupar com anterior (sem descanso)
                                  </button>
                                )}
                                <div className="flex items-center justify-between gap-3 py-1">
                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    <p className="text-sm font-bold text-[#F4F4F5]">
                                      {formatBlockItemLabel(block, 0)}. {item.exerciseName}
                                    </p>
                                    <p className="text-xs font-medium text-[#EAB308]">
                                      {item.sets} séries × {item.reps}
                                      {item.loadKg ? ` · ${item.loadKg}` : ''}
                                      {item.lastRepsDone ? ` · Feitas: ${item.lastRepsDone} reps` : ''} · Descanso{' '}
                                      {item.restSeconds}s
                                    </p>
                                    {!isDraft && (
                                      <ExerciseLastLoadBadge
                                        item={item}
                                        clientId={plan.clientId}
                                        workoutPlans={workoutPlans}
                                        workoutPlanItems={workoutPlanItems}
                                        workoutLoadLogs={workoutLoadLogs}
                                        onOpenHistory={() =>
                                          setHistoryItem({ item, clientId: plan.clientId })
                                        }
                                      />
                                    )}
                                    {item.notes && (
                                      <p className="text-xs text-[#A1A1AA]">{item.notes}</p>
                                    )}
                                    {!isDraft && (
                                      <PtPlanExerciseLogInputs
                                        uid={uid}
                                        clientId={plan.clientId}
                                        planId={plan.id}
                                        item={item}
                                        onBanner={onBanner}
                                      />
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      repo.removeExerciseFromPlan(uid, item.id, workoutPlanItems)
                                    }
                                    className="rounded-lg p-1.5 text-[#EF4444] hover:bg-[#3B1518]"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <SecondaryButton fullWidth onClick={() => setTargetPlan(plan)}>
                        <Plus className="h-4 w-4" />
                        Adicionar Exercício
                      </SecondaryButton>
                      {isDraft ? (
                        <GoldButton
                          fullWidth
                          disabled={activeClients.length === 0}
                          onClick={() => setAssignPlan(plan)}
                        >
                          <Users className="h-4 w-4" />
                          Atribuir a alunos...
                        </GoldButton>
                      ) : (
                        <SecondaryButton
                          fullWidth
                          disabled={activeClients.length <= 1}
                          onClick={() => setAssignPlan(plan)}
                        >
                          <Users className="h-4 w-4" />
                          Adicionar a mais alunos
                        </SecondaryButton>
                      )}
                    </div>
                      </>
                    )}
                  </BrandCard>
                );
              })}
            </div>
          )}

          {plansViewMode === 'client' && effectiveClient && clientFeedback.length > 0 && (
            <PtRecentFeedbackCard
              clientName={effectiveClient.name}
              feedbackItems={clientFeedback}
              onDelete={async (id) => {
                await repo.deleteWorkoutFeedback(uid, id);
                onBanner('Feedback removido.');
              }}
            />
          )}
          </div>

          {showNewPlan && (
            <NewPlanModal
              clients={activeClients}
              initialClientId={plansViewMode === 'client' ? effectiveClient?.id || '' : ''}
              defaultUnassigned={plansViewMode === 'drafts' || activeClients.length === 0}
              onClose={() => setShowNewPlan(false)}
              onCreate={async (selectedIds, title, split, availableFromDate, activeUntilDate) => {
                const count = await repo.createWorkoutPlansForClients(
                  uid,
                  selectedIds,
                  title,
                  split,
                  availableFromDate,
                  activeUntilDate
                );
                setShowNewPlan(false);
                if (selectedIds.length === 0) {
                  setPlansViewMode('drafts');
                  onBanner('Plano guardado em "Sem Aluno / Modelos"!');
                } else {
                  setPlansViewMode('client');
                  if (!effectiveClient || !selectedIds.includes(effectiveClient.id)) {
                    setSelectedClientId(selectedIds[0]);
                  }
                  const parts: string[] = [];
                  if (availableFromDate) parts.push(`início ${formatIsoPt(availableFromDate)}`);
                  if (activeUntilDate) parts.push(`ativo até ${formatIsoPt(activeUntilDate)}`);
                  const schedSuffix = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
                  onBanner(
                    count > 1
                      ? `Plano de treino criado para ${count} alunos${schedSuffix}!`
                      : `Plano de treino criado${schedSuffix}!`
                  );
                }
              }}
            />
          )}

          {assignPlan && (
            <AssignPlanToClientsModal
              plan={assignPlan}
              clients={
                !assignPlan.clientId || !assignPlan.clientId.trim()
                  ? activeClients
                  : activeClients.filter((c) => c.id !== assignPlan.clientId)
              }
              itemCount={workoutPlanItems.filter((i) => i.planId === assignPlan.id).length}
              onClose={() => setAssignPlan(null)}
              onAssign={async (targetIds, availableFromDate, activeUntilDate) => {
                try {
                  const count = await repo.assignWorkoutPlanToClients(
                    uid,
                    assignPlan,
                    targetIds,
                    availableFromDate,
                    activeUntilDate
                  );
                  setAssignPlan(null);
                  const parts: string[] = [];
                  if (availableFromDate) parts.push(`início ${formatIsoPt(availableFromDate)}`);
                  if (activeUntilDate) parts.push(`ativo até ${formatIsoPt(activeUntilDate)}`);
                  const schedSuffix = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
                  onBanner(
                    count === 1
                      ? `Plano atribuído a 1 aluno${schedSuffix}!`
                      : `Plano atribuído a ${count} alunos${schedSuffix}!`
                  );
                } catch (err) {
                  onBanner(err instanceof Error ? err.message : 'Erro ao atribuir o plano.');
                }
              }}
            />
          )}

          {showAssignExistingForClient && effectiveClient && (
            <AssignExistingPlansModal
              client={effectiveClient}
              allClients={clients}
              clientPlans={clientPlans}
              assignablePlans={assignablePlansForClient}
              itemCountByPlanId={itemCountByPlanId}
              onClose={() => setShowAssignExistingForClient(false)}
              onConfirm={async (selectedPlans, availableFromDate, activeUntilDate) => {
                try {
                  const count = await repo.assignWorkoutPlansToClient(
                    uid,
                    selectedPlans,
                    effectiveClient.id,
                    availableFromDate,
                    activeUntilDate
                  );
                  setShowAssignExistingForClient(false);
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
                      ? `1 plano adicionado a ${effectiveClient.name}${schedSuffix} ✓`
                      : `${count} planos adicionados a ${effectiveClient.name}${schedSuffix} ✓`
                  );
                } catch (err) {
                  onBanner(err instanceof Error ? err.message : 'Erro ao atribuir o plano.');
                }
              }}
            />
          )}

          {showBulkAssignModels && (
            <AssignMultiplePlansToClientsModal
              plans={unassignedPlans}
              clients={activeClients}
              allPlans={workoutPlans}
              itemCountByPlanId={itemCountByPlanId}
              onClose={() => setShowBulkAssignModels(false)}
              onAssign={async (selectedPlans, targetIds, availableFromDate, activeUntilDate) => {
                try {
                  const { planCopies, clientCount } = await repo.assignWorkoutPlansToClients(
                    uid,
                    selectedPlans,
                    targetIds,
                    availableFromDate,
                    activeUntilDate
                  );
                  setShowBulkAssignModels(false);
                  const parts: string[] = [];
                  if (availableFromDate && availableFromDate > todayIso) {
                    parts.push(`início ${formatIsoPt(availableFromDate)}`);
                  }
                  if (activeUntilDate) {
                    parts.push(`ativo até ${formatIsoPt(activeUntilDate)}`);
                  }
                  const schedSuffix = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
                  onBanner(
                    `${planCopies} plano(s) atribuído(s) a ${clientCount} aluno(s)${schedSuffix} ✓`
                  );
                } catch (err) {
                  onBanner(err instanceof Error ? err.message : 'Erro ao atribuir o plano.');
                }
              }}
            />
          )}

          {duplicatePlan && (
            <DuplicatePlanModal
              plan={duplicatePlan}
              clients={activeClients}
              itemCount={workoutPlanItems.filter((i) => i.planId === duplicatePlan.id).length}
              onClose={() => setDuplicatePlan(null)}
              onDuplicate={async ({
                targetClientId,
                title,
                splitLabel,
                availableFromDate,
                activeUntilDate,
                includeLoads,
              }) => {
                await repo.duplicateWorkoutPlan(
                  uid,
                  duplicatePlan,
                  targetClientId,
                  title,
                  splitLabel,
                  availableFromDate,
                  activeUntilDate,
                  includeLoads
                );
                setDuplicatePlan(null);
                if (!targetClientId) {
                  setPlansViewMode('drafts');
                  onBanner(`Cópia "${title}" guardada em "Sem Aluno / Modelos"!`);
                } else {
                  setPlansViewMode('client');
                  setSelectedClientId(targetClientId);
                  const destName = activeClients.find((c) => c.id === targetClientId)?.name || 'aluno';
                  onBanner(`Plano duplicado para ${destName}: "${title}"!`);
                }
              }}
            />
          )}

          {schedulePlan && (
            <SchedulePlanModal
              plan={schedulePlan}
              todayIso={todayIso}
              onClose={() => setSchedulePlan(null)}
              onSave={async (availableFromDate, activeUntilDate) => {
                await repo.updateWorkoutPlanSchedule(
                  uid,
                  schedulePlan.id,
                  availableFromDate,
                  activeUntilDate
                );
                setSchedulePlan(null);
                const parts: string[] = [];
                if (availableFromDate && availableFromDate > todayIso) {
                  parts.push(`início em ${formatIsoPt(availableFromDate)}`);
                }
                if (activeUntilDate) {
                  parts.push(`ativo até ${formatIsoPt(activeUntilDate)}`);
                }
                onBanner(
                  parts.length > 0
                    ? `Prazo atualizado: ${parts.join(' · ')}.`
                    : 'Plano visível imediatamente e sem limite de tempo!'
                );
              }}
            />
          )}

          {deleteConfirmPlan && (() => {
            const relatedPlans = findRelatedWorkoutPlans(deleteConfirmPlan, workoutPlans);
            const affectedStudentIds = new Set(
              relatedPlans.map((p) => (p.clientId || '').trim()).filter(Boolean)
            );
            const affectedCount = affectedStudentIds.size;
            return (
              <Modal
                open
                title="Apagar plano da plataforma?"
                subtitle={deleteConfirmPlan.title}
                onClose={() => {
                  if (!deletingPlatformPlan) setDeleteConfirmPlan(null);
                }}
              >
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#EF4444]/40 bg-[#3B1518]/60 p-3 text-xs text-[#FCA5A5]">
                    {affectedCount > 0 ? (
                      <p>
                        Ao apagar este plano da plataforma, ele{' '}
                        <strong className="text-white">
                          desaparecerá automaticamente para todos os {affectedCount} aluno
                          {affectedCount > 1 ? 's' : ''}
                        </strong>{' '}
                        que o têm atribuído (incluindo os modelos associados).
                      </p>
                    ) : (
                      <p>
                        O plano <strong className="text-white">"{deleteConfirmPlan.title}"</strong>{' '}
                        será apagado permanentemente da plataforma e deixará de estar disponível
                        para qualquer aluno.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <SecondaryButton
                      type="button"
                      disabled={deletingPlatformPlan}
                      onClick={() => setDeleteConfirmPlan(null)}
                    >
                      Cancelar
                    </SecondaryButton>
                    <button
                      type="button"
                      disabled={deletingPlatformPlan}
                      data-testid="confirm_delete_plan_platform_btn"
                      onClick={async () => {
                        setDeletingPlatformPlan(true);
                        try {
                          const res = await repo.deleteWorkoutPlanFromPlatform(
                            uid,
                            deleteConfirmPlan,
                            workoutPlans,
                            workoutPlanItems
                          );
                          setDeleteConfirmPlan(null);
                          onBanner(
                            res.affectedClientCount > 0
                              ? `Plano "${deleteConfirmPlan.title}" apagado da plataforma e removido de ${res.affectedClientCount} aluno${res.affectedClientCount > 1 ? 's' : ''}.`
                              : `Plano "${deleteConfirmPlan.title}" apagado da plataforma.`
                          );
                        } catch (err) {
                          onBanner(
                            err instanceof Error ? err.message : 'Erro ao apagar plano.'
                          );
                        } finally {
                          setDeletingPlatformPlan(false);
                        }
                      }}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#EF4444] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#DC2626] disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      {deletingPlatformPlan
                        ? 'A apagar...'
                        : affectedCount > 0
                        ? `Apagar para todos (${affectedCount})`
                        : 'Apagar da plataforma'}
                    </button>
                  </div>
                </div>
              </Modal>
            );
          })()}

          {targetPlan && (() => {
            const sortedPlanItems = workoutPlanItems
              .filter((i) => i.planId === targetPlan.id)
              .sort((a, b) => a.orderIndex - b.orderIndex);
            const previousExercise = sortedPlanItems[sortedPlanItems.length - 1] || null;
            return (
              <AddExerciseToPlanModal
                planTitle={targetPlan.title}
                exercises={exercises}
                previousExercise={previousExercise}
                onClose={() => setTargetPlan(null)}
                onAdd={async (exercise, sets, reps, load, rest, notes, groupWithPrevious) => {
                  const nextOrder =
                    sortedPlanItems.reduce((m, i) => Math.max(m, i.orderIndex), -1) + 1;
                  await repo.addExerciseToPlan(
                    uid,
                    targetPlan.id,
                    exercise,
                    sets,
                    reps,
                    load,
                    rest,
                    notes,
                    nextOrder,
                    groupWithPrevious ? previousExercise : null
                  );
                  setTargetPlan(null);
                  onBanner(
                    groupWithPrevious && previousExercise
                      ? `Exercício agrupado sem descanso com "${previousExercise.exerciseName}"!`
                      : 'Exercício adicionado ao plano.'
                  );
                }}
              />
            );
          })()}

          {historyItem && (
            <Suspense fallback={null}>
              <ExerciseProgressModal
                open
                clientId={historyItem.clientId}
                clientName={effectiveClient?.name}
                exerciseId={historyItem.item.exerciseId}
                exerciseName={historyItem.item.exerciseName}
                currentLoadKg={historyItem.item.loadKg}
                lastLoadKg={historyItem.item.lastLoadKg}
                lastLoggedAtMillis={historyItem.item.lastLoggedAtMillis}
                workoutLoadLogs={workoutLoadLogs}
                onClose={() => setHistoryItem(null)}
              />
            </Suspense>
          )}
        </div>
      ) : subTab === 'marcacoes' ? (
        <PtTrainingMarcacoesView
          uid={uid}
          clients={clients}
          weeks={weeks}
          activeWeek={activeWeek}
          sessions={sessions}
          bookings={bookings}
          templates={templates}
          settings={settings}
          selectedClientId={effectiveClient?.id || ''}
          onSelectClient={(cid) => setSelectedClientId(cid)}
          onShiftWeek={onShiftWeek}
          onOpenWhatsApp={onOpenWhatsApp}
          onBanner={onBanner}
        />
      ) : subTab === 'agenda' ? (
        <PtTrainingAgendaView
          uid={uid}
          clients={clients}
          weeks={weeks}
          sessions={sessions}
          bookings={bookings}
          onOpenClientPlan={(cid) => {
            setSelectedClientId(cid);
            setSubTab('plans');
          }}
          onBanner={onBanner}
        />
      ) : (
        <ExerciseLibraryView uid={uid} exercises={exercises} onBanner={onBanner} />
      )}
    </div>
  );
};

const ExerciseLibraryView: React.FC<{
  uid: string;
  exercises: ExerciseRecord[];
  onBanner: (msg: string) => void;
}> = ({ uid, exercises, onBanner }) => {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('Todos');
  const [showAdd, setShowAdd] = useState(false);

  const groups = useMemo(
    () => ['Todos', ...Array.from(new Set(exercises.map((e) => e.muscleGroup))).sort()],
    [exercises]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises.filter(
      (e) =>
        (group === 'Todos' || e.muscleGroup === group) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.equipment.toLowerCase().includes(q) ||
          e.muscleGroup.toLowerCase().includes(q) ||
          e.instructions.toLowerCase().includes(q))
    );
  }, [exercises, group, search]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#F4F4F5]">Biblioteca de Exercícios</h2>
          <p className="text-xs text-[#A1A1AA]">
            {filtered.length} de {exercises.length} exercício(s)
          </p>
        </div>
        <GoldButton onClick={() => setShowAdd(true)}>
          <Plus className="h-4 w-4" />
          Acrescentar
        </GoldButton>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Procurar exercício, nome EN, músculo ou equipamento..."
          className="pl-9"
        />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              group === g
                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA]'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {filtered.map((ex) => {
          const videoMatch = ex.instructions.match(/https:\/\/\S+/);
          const videoUrl = videoMatch ? videoMatch[0] : '';
          const cleanInstr = ex.instructions
            .replace(/\s*·?\s*Vídeo:\s*https:\/\/\S+/i, '')
            .replace(/https:\/\/\S+/g, '')
            .trim();
          return (
            <div
              key={ex.id}
              className="flex items-start justify-between gap-2 rounded-2xl border border-[#323238] bg-[#1B1B1E] p-4"
            >
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-[#F4F4F5]">{ex.name}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StatusPill tone="gold">{ex.muscleGroup}</StatusPill>
                  {ex.equipment && <StatusPill>{ex.equipment}</StatusPill>}
                  {ex.custom && <StatusPill tone="blue">Personalizado</StatusPill>}
                  {videoUrl && (
                    <a
                      href={videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-[#EAB308]/40 bg-[#3D3314]/60 px-2 py-0.5 text-[11px] font-bold text-[#FACC15] hover:bg-[#52441A]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Vídeo
                    </a>
                  )}
                </div>
                {cleanInstr && (
                  <p className="mt-2 text-xs text-[#A1A1AA]">{cleanInstr}</p>
                )}
              </div>
              {ex.custom && (
                <button
                  type="button"
                  onClick={async () => {
                    await repo.deleteExercise(uid, ex.id);
                    onBanner('Exercício apagado.');
                  }}
                  className="rounded-lg p-1.5 text-[#EF4444] hover:bg-[#3B1518]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {showAdd && (
        <AddCustomExerciseModal
          onClose={() => setShowAdd(false)}
          onSave={async (name, grp, equip, instr) => {
            await repo.addCustomExercise(uid, name, grp, equip, instr);
            setShowAdd(false);
            onBanner('Exercício acrescentado!');
          }}
        />
      )}
    </div>
  );
};

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIsoDate(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nextMondayIsoDate(): string {
  const dt = new Date();
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const daysUntilMonday = dow === 1 ? 7 : dow === 0 ? 1 : 8 - dow;
  dt.setDate(dt.getDate() + daysUntilMonday);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoPt(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const AccessSchedulePicker: React.FC<{
  isScheduled: boolean;
  onIsScheduledChange: (val: boolean) => void;
  selectedDate: string;
  onSelectedDateChange: (val: string) => void;
  hasActiveLimit: boolean;
  onHasActiveLimitChange: (val: boolean) => void;
  activeUntilDate: string;
  onActiveUntilDateChange: (val: string) => void;
}> = ({
  isScheduled,
  onIsScheduledChange,
  selectedDate,
  onSelectedDateChange,
  hasActiveLimit,
  onHasActiveLimitChange,
  activeUntilDate,
  onActiveUntilDateChange,
}) => {
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const tomorrowIso = useMemo(() => addDaysIsoDate(1), []);
  const nextMonIso = useMemo(() => nextMondayIsoDate(), []);
  const plus7Iso = useMemo(() => addDaysIsoDate(7), []);

  const baseStartIso = isScheduled && selectedDate ? selectedDate : todayIso;
  const durationPresets = useMemo(
    () => [
      { label: '2 semanas', value: addDaysToIsoDate(baseStartIso, 14) },
      { label: '4 semanas', value: addDaysToIsoDate(baseStartIso, 28) },
      { label: '6 semanas', value: addDaysToIsoDate(baseStartIso, 42) },
      { label: '8 semanas', value: addDaysToIsoDate(baseStartIso, 56) },
      { label: '1 mês', value: addMonthsToIsoDate(baseStartIso, 1) },
      { label: '3 meses', value: addMonthsToIsoDate(baseStartIso, 3) },
    ],
    [baseStartIso]
  );

  return (
    <div className="space-y-3 rounded-xl border border-[#323238] bg-[#1B1B1E] p-3">
      <div className="space-y-2">
        <FieldLabel>Início do acesso do aluno</FieldLabel>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onIsScheduledChange(false)}
            className={`min-h-[36px] rounded-xl border text-xs font-bold transition ${
              !isScheduled
                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
            }`}
          >
            Imediato
          </button>
          <button
            type="button"
            onClick={() => {
              if (!selectedDate) onSelectedDateChange(tomorrowIso);
              onIsScheduledChange(true);
            }}
            className={`min-h-[36px] rounded-xl border text-xs font-bold transition ${
              isScheduled
                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
            }`}
          >
            Agendar dia
          </button>
        </div>
        {isScheduled && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Amanhã', value: tomorrowIso },
                { label: 'Próx. Segunda', value: nextMonIso },
                { label: '+7 dias', value: plus7Iso },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onSelectedDateChange(preset.value)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    selectedDate === preset.value
                      ? 'border-[#F59E0B] bg-[#F59E0B] text-[#121214]'
                      : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="date"
              min={todayIso}
              value={selectedDate || tomorrowIso}
              onChange={(e) => onSelectedDateChange(e.target.value)}
              className="w-full rounded-xl border border-[#F59E0B]/50 bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
            />
            <p className="text-[11px] text-[#A1A1AA]">
              O aluno só verá este plano a partir do dia{' '}
              <span className="font-semibold text-[#FACC15]">
                {formatIsoPt(selectedDate || tomorrowIso)}
              </span>
              .
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-[#323238] pt-3 space-y-2">
        <FieldLabel>Tempo ativo para o aluno</FieldLabel>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onHasActiveLimitChange(false)}
            className={`min-h-[36px] rounded-xl border text-xs font-bold transition ${
              !hasActiveLimit
                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
            }`}
          >
            Sem limite
          </button>
          <button
            type="button"
            onClick={() => {
              if (!activeUntilDate) {
                onActiveUntilDateChange(addDaysToIsoDate(baseStartIso, 28));
              }
              onHasActiveLimitChange(true);
            }}
            className={`min-h-[36px] rounded-xl border text-xs font-bold transition ${
              hasActiveLimit
                ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
            }`}
          >
            Definir duração
          </button>
        </div>
        {hasActiveLimit && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {durationPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onActiveUntilDateChange(preset.value)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    activeUntilDate === preset.value
                      ? 'border-[#22C55E] bg-[#22C55E] text-[#121214]'
                      : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="date"
              min={baseStartIso}
              value={activeUntilDate || addDaysToIsoDate(baseStartIso, 28)}
              onChange={(e) => onActiveUntilDateChange(e.target.value)}
              className="w-full rounded-xl border border-[#22C55E]/50 bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#EAB308]"
            />
            <p className="text-[11px] text-[#A1A1AA]">
              O plano fica ativo para o aluno até{' '}
              <span className="font-semibold text-[#22C55E]">
                {formatIsoPt(activeUntilDate || addDaysToIsoDate(baseStartIso, 28))}
              </span>{' '}
              (depois desaparece automaticamente do portal do aluno).
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

const NewPlanModal: React.FC<{
  clients: ClientRecord[];
  initialClientId: string;
  defaultUnassigned?: boolean;
  onClose: () => void;
  onCreate: (
    clientIds: string[],
    title: string,
    split: string,
    availableFromDate: string,
    activeUntilDate: string
  ) => Promise<void>;
}> = ({ clients, initialClientId, defaultUnassigned = false, onClose, onCreate }) => {
  const [title, setTitle] = useState('');
  const [split, setSplit] = useState('Treino A · Corpo Inteiro');
  const [assignNow, setAssignNow] = useState(!defaultUnassigned && clients.length > 0);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialClientId ? [initialClientId] : clients[0] ? [clients[0].id] : []
  );
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(() => addDaysIsoDate(1));
  const [hasActiveLimit, setHasActiveLimit] = useState(false);
  const [activeUntilDate, setActiveUntilDate] = useState(() => addDaysIsoDate(28));

  const toggleClient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allSelected = clients.length > 0 && selectedIds.length === clients.length;
  const canSubmit = Boolean(title.trim()) && (!assignNow || selectedIds.length > 0);

  return (
    <Modal open title="Novo Plano de Treino" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <FieldLabel>Nome do Plano</FieldLabel>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Hipertrofia 3x"
          />
        </div>
        <div>
          <FieldLabel>Divisão / Dia</FieldLabel>
          <Input value={split} onChange={(e) => setSplit(e.target.value)} />
        </div>

        <div>
          <FieldLabel>Destino do plano</FieldLabel>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setAssignNow(false)}
              className={`min-h-[38px] rounded-xl border text-xs font-bold transition ${
                !assignNow
                  ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                  : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
              }`}
            >
              Guardar sem aluno
            </button>
            <button
              type="button"
              disabled={clients.length === 0}
              onClick={() => setAssignNow(true)}
              className={`min-h-[38px] rounded-xl border text-xs font-bold transition disabled:opacity-40 ${
                assignNow
                  ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                  : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
              }`}
            >
              Atribuir já a alunos
            </button>
          </div>
        </div>

        {!assignNow ? (
          <div className="rounded-xl border border-[#323238] bg-[#242429] p-3 text-xs text-[#A1A1AA]">
            O plano fica guardado em <strong className="text-[#F4F4F5]">Sem Aluno / Modelos</strong>{' '}
            para adicionares exercícios primeiro e atribuíres aos alunos mais tarde (com data
            agendada e tempo ativo se quiseres).
          </div>
        ) : (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <FieldLabel>Alunos ({selectedIds.length} selecionado(s))</FieldLabel>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(allSelected ? [] : clients.map((c) => c.id))
                  }
                  className="text-xs font-bold text-[#FACC15] hover:underline"
                >
                  {allSelected ? 'Limpar seleção' : 'Selecionar todos'}
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-[#323238] bg-[#242429] divide-y divide-[#323238]/60">
                {clients.map((c) => {
                  const checked = selectedIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-[#2E2E35]"
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleClient(c.id)}
                          className="h-4 w-4 accent-[#EAB308]"
                        />
                        <span className="font-semibold text-[#F4F4F5]">{c.name}</span>
                      </span>
                      <StatusPill
                        tone={
                          normalizeTrainingType(c.trainingType) === 'PERSONALIZADO'
                            ? 'gold'
                            : normalizeTrainingType(c.trainingType) === 'OUTROS'
                            ? 'neutral'
                            : 'blue'
                        }
                      >
                        {trainingTypeShortLabel(c.trainingType)}
                      </StatusPill>
                    </label>
                  );
                })}
              </div>
            </div>

            <AccessSchedulePicker
              isScheduled={isScheduled}
              onIsScheduledChange={setIsScheduled}
              selectedDate={scheduledDate}
              onSelectedDateChange={setScheduledDate}
              hasActiveLimit={hasActiveLimit}
              onHasActiveLimitChange={setHasActiveLimit}
              activeUntilDate={activeUntilDate}
              onActiveUntilDateChange={setActiveUntilDate}
            />
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            disabled={!canSubmit}
            onClick={() =>
              onCreate(
                assignNow ? selectedIds : [],
                title,
                split,
                assignNow && isScheduled ? scheduledDate : '',
                assignNow && hasActiveLimit ? activeUntilDate : ''
              )
            }
          >
            {!assignNow
              ? 'Guardar sem aluno'
              : selectedIds.length > 1
              ? `Criar para ${selectedIds.length} alunos`
              : 'Criar Plano'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const AssignPlanToClientsModal: React.FC<{
  plan: WorkoutPlanRecord;
  clients: ClientRecord[];
  itemCount: number;
  onClose: () => void;
  onAssign: (
    targetClientIds: string[],
    availableFromDate: string,
    activeUntilDate: string
  ) => Promise<void>;
}> = ({ plan, clients, itemCount, onClose, onAssign }) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(() => addDaysIsoDate(1));
  const [hasActiveLimit, setHasActiveLimit] = useState(false);
  const [activeUntilDate, setActiveUntilDate] = useState(() => addDaysIsoDate(28));
  const [saving, setSaving] = useState(false);

  const toggleClient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allSelected = clients.length > 0 && selectedIds.length === clients.length;
  const isDraft = !plan.clientId || !plan.clientId.trim();

  return (
    <Modal
      open
      title={isDraft ? 'Atribuir Plano a Alunos' : 'Adicionar Plano a Mais Alunos'}
      subtitle={`${plan.title} · ${itemCount} exercício(s) serão copiados`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="text-xs text-[#A1A1AA]">
          Cada aluno selecionado recebe uma cópia independente deste plano (incluindo todos os
          exercícios) para poder registar as suas próprias cargas.
        </p>
        {clients.length === 0 ? (
          <p className="text-xs text-[#A1A1AA]">Não existem alunos ativos disponíveis.</p>
        ) : (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <FieldLabel>Escolher alunos ({selectedIds.length})</FieldLabel>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(allSelected ? [] : clients.map((c) => c.id))
                  }
                  className="text-xs font-bold text-[#FACC15] hover:underline"
                >
                  {allSelected ? 'Limpar seleção' : 'Selecionar todos'}
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto rounded-xl border border-[#323238] bg-[#242429] divide-y divide-[#323238]/60">
                {clients.map((c) => (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-[#2E2E35]"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleClient(c.id)}
                        className="h-4 w-4 accent-[#EAB308]"
                      />
                      <span className="font-semibold text-[#F4F4F5]">{c.name}</span>
                    </span>
                    <StatusPill
                      tone={
                        normalizeTrainingType(c.trainingType) === 'PERSONALIZADO'
                          ? 'gold'
                          : normalizeTrainingType(c.trainingType) === 'OUTROS'
                          ? 'neutral'
                          : 'blue'
                      }
                    >
                      {trainingTypeShortLabel(c.trainingType)}
                    </StatusPill>
                  </label>
                ))}
              </div>
            </div>

            <AccessSchedulePicker
              isScheduled={isScheduled}
              onIsScheduledChange={setIsScheduled}
              selectedDate={scheduledDate}
              onSelectedDateChange={setScheduledDate}
              hasActiveLimit={hasActiveLimit}
              onHasActiveLimitChange={setHasActiveLimit}
              activeUntilDate={activeUntilDate}
              onActiveUntilDateChange={setActiveUntilDate}
            />
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            disabled={selectedIds.length === 0 || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onAssign(
                  selectedIds,
                  isScheduled ? scheduledDate : '',
                  hasActiveLimit ? activeUntilDate : ''
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving
              ? 'A guardar...'
              : `${isDraft ? 'Atribuir' : 'Adicionar'} a ${selectedIds.length || ''} aluno(s)`}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const AssignMultiplePlansToClientsModal: React.FC<{
  plans: WorkoutPlanRecord[];
  clients: ClientRecord[];
  allPlans: WorkoutPlanRecord[];
  itemCountByPlanId: Map<string, number>;
  onClose: () => void;
  onAssign: (
    selectedPlans: WorkoutPlanRecord[],
    targetClientIds: string[],
    availableFromDate: string,
    activeUntilDate: string
  ) => Promise<void>;
}> = ({ plans, clients, allPlans, itemCountByPlanId, onClose, onAssign }) => {
  const [planSearch, setPlanSearch] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([]);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(() => addDaysIsoDate(1));
  const [hasActiveLimit, setHasActiveLimit] = useState(false);
  const [activeUntilDate, setActiveUntilDate] = useState(() => addDaysIsoDate(28));
  const [saving, setSaving] = useState(false);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    const list = q
      ? plans.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.splitLabel || '').toLowerCase().includes(q)
        )
      : plans;
    return list.slice().sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  }, [plans, planSearch]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return q
      ? clients.filter(
          (c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)
        )
      : clients;
  }, [clients, clientSearch]);

  const toggleId = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    id: string
  ) => {
    setter((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedPlans = useMemo(
    () => plans.filter((p) => selectedPlanIds.includes(p.id)),
    [plans, selectedPlanIds]
  );

  const alreadyHasSelectedCount = useMemo(() => {
    if (selectedPlans.length === 0 || selectedClientIds.length === 0) return 0;
    const selectedLineages = new Set(
      selectedPlans.map((p) => (p.sourcePlanId || '').trim() || p.id)
    );
    const affected = new Set<string>();
    for (const p of allPlans) {
      const cid = (p.clientId || '').trim();
      if (!cid || !selectedClientIds.includes(cid)) continue;
      const lineage = (p.sourcePlanId || '').trim() || p.id;
      if (selectedLineages.has(lineage)) affected.add(cid);
    }
    return affected.size;
  }, [allPlans, selectedPlans, selectedClientIds]);

  const allFilteredPlansSelected =
    filteredPlans.length > 0 &&
    filteredPlans.every((p) => selectedPlanIds.includes(p.id));
  const allFilteredClientsSelected =
    filteredClients.length > 0 &&
    filteredClients.every((c) => selectedClientIds.includes(c.id));
  const totalCopies = selectedPlanIds.length * selectedClientIds.length;

  return (
    <Modal
      open
      title="Atribuir / Agendar Modelos"
      subtitle="Seleciona 1 ou mais planos e 1 ou mais alunos"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <FieldLabel>1. Modelos ({selectedPlanIds.length} selecionado(s))</FieldLabel>
            <button
              type="button"
              onClick={() =>
                setSelectedPlanIds((prev) =>
                  allFilteredPlansSelected
                    ? prev.filter((id) => !filteredPlans.some((p) => p.id === id))
                    : Array.from(new Set([...prev, ...filteredPlans.map((p) => p.id)]))
                )
              }
              className="text-xs font-bold text-[#FACC15] hover:underline"
            >
              {allFilteredPlansSelected ? 'Limpar visíveis' : 'Selecionar todos'}
            </button>
          </div>
          {plans.length > 4 && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
              <Input
                value={planSearch}
                onChange={(e) => setPlanSearch(e.target.value)}
                placeholder="Filtrar modelos..."
                className="pl-8 text-xs"
              />
            </div>
          )}
          <div className="max-h-40 overflow-y-auto rounded-xl border border-[#323238] bg-[#242429] divide-y divide-[#323238]/60">
            {filteredPlans.length === 0 ? (
              <p className="px-3 py-3 text-xs text-[#A1A1AA]">Sem modelos correspondentes.</p>
            ) : (
              filteredPlans.map((p) => {
                const checked = selectedPlanIds.includes(p.id);
                const itemCount = itemCountByPlanId.get(p.id) ?? 0;
                return (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-[#2E2E35]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleId(setSelectedPlanIds, p.id)}
                        className="h-4 w-4 shrink-0 accent-[#EAB308]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-[#F4F4F5]">
                          {p.title}
                        </span>
                        {p.splitLabel && (
                          <span className="block truncate text-[10px] text-[#A1A1AA]">
                            {p.splitLabel}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full border border-[#323238] bg-[#1B1B1E] px-2 py-0.5 text-[10px] font-semibold text-[#FACC15]">
                      {itemCount} ex.
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <FieldLabel>2. Alunos ({selectedClientIds.length} selecionado(s))</FieldLabel>
            <button
              type="button"
              onClick={() =>
                setSelectedClientIds((prev) =>
                  allFilteredClientsSelected
                    ? prev.filter((id) => !filteredClients.some((c) => c.id === id))
                    : Array.from(new Set([...prev, ...filteredClients.map((c) => c.id)]))
                )
              }
              className="text-xs font-bold text-[#FACC15] hover:underline"
            >
              {allFilteredClientsSelected ? 'Limpar visíveis' : 'Selecionar todos'}
            </button>
          </div>
          {clients.length > 5 && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
              <Input
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Filtrar aluno..."
                className="pl-8 text-xs"
              />
            </div>
          )}
          <div className="max-h-40 overflow-y-auto rounded-xl border border-[#323238] bg-[#242429] divide-y divide-[#323238]/60">
            {filteredClients.length === 0 ? (
              <p className="px-3 py-3 text-xs text-[#A1A1AA]">Sem alunos correspondentes.</p>
            ) : (
              filteredClients.map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-[#2E2E35]"
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedClientIds.includes(c.id)}
                      onChange={() => toggleId(setSelectedClientIds, c.id)}
                      className="h-4 w-4 accent-[#EAB308]"
                    />
                    <span className="font-semibold text-[#F4F4F5]">{c.name}</span>
                  </span>
                  <StatusPill
                    tone={
                      normalizeTrainingType(c.trainingType) === 'PERSONALIZADO'
                        ? 'gold'
                        : normalizeTrainingType(c.trainingType) === 'OUTROS'
                        ? 'neutral'
                        : 'blue'
                    }
                  >
                    {trainingTypeShortLabel(c.trainingType)}
                  </StatusPill>
                </label>
              ))
            )}
          </div>
          {alreadyHasSelectedCount > 0 && (
            <p className="mt-1.5 text-[11px] text-[#FACC15]">
              Nota: {alreadyHasSelectedCount} aluno(s) selecionado(s) já têm uma cópia de pelo menos
              um destes modelos; será criada uma nova cópia independente.
            </p>
          )}
        </div>

        <AccessSchedulePicker
          isScheduled={isScheduled}
          onIsScheduledChange={setIsScheduled}
          selectedDate={scheduledDate}
          onSelectedDateChange={setScheduledDate}
          hasActiveLimit={hasActiveLimit}
          onHasActiveLimitChange={setHasActiveLimit}
          activeUntilDate={activeUntilDate}
          onActiveUntilDateChange={setActiveUntilDate}
        />

        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton disabled={saving} onClick={onClose}>
            Cancelar
          </SecondaryButton>
          <GoldButton
            disabled={totalCopies === 0 || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onAssign(
                  selectedPlans,
                  selectedClientIds,
                  isScheduled ? scheduledDate : '',
                  hasActiveLimit ? activeUntilDate : ''
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving
              ? 'A guardar...'
              : isScheduled
              ? `Agendar (${totalCopies})`
              : totalCopies > 0
              ? `Atribuir ${selectedPlanIds.length} a ${selectedClientIds.length} aluno(s)`
              : 'Atribuir'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const SchedulePlanModal: React.FC<{
  plan: WorkoutPlanRecord;
  todayIso: string;
  onClose: () => void;
  onSave: (availableFromDate: string, activeUntilDate: string) => Promise<void>;
}> = ({ plan, todayIso, onClose, onSave }) => {
  const existingFrom = (plan.availableFromDate || '').trim();
  const initialScheduled =
    /^\d{4}-\d{2}-\d{2}$/.test(existingFrom) && existingFrom > todayIso;
  const existingUntil = (plan.activeUntilDate || '').trim();
  const initialHasLimit = /^\d{4}-\d{2}-\d{2}$/.test(existingUntil);

  const [isScheduled, setIsScheduled] = useState(initialScheduled);
  const [scheduledDate, setScheduledDate] = useState(
    initialScheduled ? existingFrom : addDaysIsoDate(1)
  );
  const [hasActiveLimit, setHasActiveLimit] = useState(initialHasLimit);
  const [activeUntilDate, setActiveUntilDate] = useState(
    initialHasLimit ? existingUntil : addDaysIsoDate(28)
  );
  const [saving, setSaving] = useState(false);

  return (
    <Modal open title="Prazo e Acesso do Aluno" subtitle={plan.title} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-[#A1A1AA]">
          Define quando este plano fica disponível e durante quanto tempo permanece ativo para o
          aluno.
        </p>
        <AccessSchedulePicker
          isScheduled={isScheduled}
          onIsScheduledChange={setIsScheduled}
          selectedDate={scheduledDate}
          onSelectedDateChange={setScheduledDate}
          hasActiveLimit={hasActiveLimit}
          onHasActiveLimitChange={setHasActiveLimit}
          activeUntilDate={activeUntilDate}
          onActiveUntilDateChange={setActiveUntilDate}
        />
        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(
                  isScheduled ? scheduledDate : '',
                  hasActiveLimit ? activeUntilDate : ''
                );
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

const DuplicatePlanModal: React.FC<{
  plan: WorkoutPlanRecord;
  clients: ClientRecord[];
  itemCount: number;
  onClose: () => void;
  onDuplicate: (input: {
    targetClientId: string;
    title: string;
    splitLabel: string;
    availableFromDate: string;
    activeUntilDate: string;
    includeLoads: boolean;
  }) => Promise<void>;
}> = ({ plan, clients, itemCount, onClose, onDuplicate }) => {
  const initialClientId = (plan.clientId || '').trim();
  const [title, setTitle] = useState(() => buildDuplicatePlanTitle(plan.title));
  const [splitLabel, setSplitLabel] = useState(plan.splitLabel || '');
  const [targetClientId, setTargetClientId] = useState(initialClientId);
  const [includeLoads, setIncludeLoads] = useState(Boolean(initialClientId));
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(() => addDaysIsoDate(1));
  const [hasActiveLimit, setHasActiveLimit] = useState(false);
  const [activeUntilDate, setActiveUntilDate] = useState(() => addDaysIsoDate(28));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleTargetChange = (nextClientId: string) => {
    setTargetClientId(nextClientId);
    setIncludeLoads(Boolean(nextClientId) && nextClientId === initialClientId);
  };

  return (
    <Modal
      open
      title="Duplicar plano de treino"
      subtitle={`Cópia independente · ${itemCount} exercício(s)`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="text-xs text-[#A1A1AA]">
          Cria uma cópia independente deste plano (com os exercícios, séries, repetições, descanso,
          notas e agrupamentos). Apagar ou editar a cópia não afeta o plano original.
        </p>

        <div>
          <FieldLabel>Nome da cópia</FieldLabel>
          <Input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value.slice(0, 120));
              if (error) setError('');
            }}
            placeholder="Ex.: Treino A (Cópia)"
          />
        </div>

        <div>
          <FieldLabel>Etiqueta / divisão (opcional)</FieldLabel>
          <Input
            value={splitLabel}
            onChange={(e) => setSplitLabel(e.target.value.slice(0, 120))}
            placeholder="Ex.: Peito / Tríceps"
          />
        </div>

        <div>
          <FieldLabel>Destino da cópia</FieldLabel>
          <select
            value={targetClientId}
            onChange={(e) => handleTargetChange(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-[#323238] bg-[#242429] px-3 text-sm font-medium text-[#F4F4F5] outline-none focus:border-[#EAB308]"
          >
            <option value="">Guardar como modelo (Sem aluno)</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.id === initialClientId ? `${client.name} (mesmo aluno)` : client.name}
              </option>
            ))}
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#323238] bg-[#242429] px-3 py-2.5 text-xs font-medium text-[#F4F4F5]">
          <input
            type="checkbox"
            checked={includeLoads}
            onChange={(e) => setIncludeLoads(e.target.checked)}
            className="h-4 w-4 rounded border-[#323238] accent-[#EAB308]"
          />
          <span>Manter pesos/cargas atuais nos exercícios</span>
        </label>

        {targetClientId && (
          <AccessSchedulePicker
            isScheduled={isScheduled}
            onIsScheduledChange={setIsScheduled}
            selectedDate={scheduledDate}
            onSelectedDateChange={setScheduledDate}
            hasActiveLimit={hasActiveLimit}
            onHasActiveLimitChange={setHasActiveLimit}
            activeUntilDate={activeUntilDate}
            onActiveUntilDateChange={setActiveUntilDate}
          />
        )}

        {error && <p className="text-xs font-semibold text-[#F87171]">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton type="button" onClick={onClose}>
            Cancelar
          </SecondaryButton>
          <GoldButton
            type="button"
            disabled={saving || !title.trim()}
            onClick={async () => {
              if (!title.trim()) {
                setError('Indica um nome para a cópia.');
                return;
              }
              setSaving(true);
              setError('');
              try {
                await onDuplicate({
                  targetClientId,
                  title: title.trim(),
                  splitLabel: splitLabel.trim(),
                  availableFromDate: targetClientId && isScheduled ? scheduledDate : '',
                  activeUntilDate: targetClientId && hasActiveLimit ? activeUntilDate : '',
                  includeLoads,
                });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Erro ao duplicar plano.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <Copy className="h-4 w-4" />
            {saving ? 'A duplicar...' : 'Criar cópia'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const AddExerciseToPlanModal: React.FC<{
  planTitle: string;
  exercises: ExerciseRecord[];
  previousExercise?: WorkoutPlanItemRecord | null;
  onClose: () => void;
  onAdd: (
    ex: ExerciseRecord,
    sets: number,
    reps: string,
    load: string,
    rest: number,
    notes: string,
    groupWithPrevious: boolean
  ) => Promise<void>;
}> = ({ planTitle, exercises, previousExercise, onClose, onAdd }) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('Todos');
  const groups = useMemo(
    () => ['Todos', ...Array.from(new Set(exercises.map((e) => e.muscleGroup))).sort()],
    [exercises]
  );
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises.filter(
      (e) =>
        (groupFilter === 'Todos' || e.muscleGroup === groupFilter) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.muscleGroup.toLowerCase().includes(q) ||
          e.equipment.toLowerCase().includes(q) ||
          e.instructions.toLowerCase().includes(q))
    );
  }, [exercises, groupFilter, search]);
  const [selectedId, setSelectedId] = useState(exercises[0]?.id || '');
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('10-12');
  const [load, setLoad] = useState('');
  const [rest, setRest] = useState('90');
  const [notes, setNotes] = useState('');
  const [groupWithPrevious, setGroupWithPrevious] = useState(false);

  const selected = filtered.find((e) => e.id === selectedId) || filtered[0] || null;

  return (
    <Modal open title={`Adicionar a ${planTitle}`} onClose={onClose}>
      <div className="space-y-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar exercício, músculo ou equipamento..."
        />
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                groupFilter === g
                  ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                  : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
        <div className="max-h-48 overflow-y-auto rounded-xl border border-[#323238] bg-[#242429] divide-y divide-[#323238]/60">
          {filtered.map((ex) => (
            <label
              key={ex.id}
              className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs hover:bg-[#2E2E35]"
            >
              <input
                type="radio"
                name="ex_pick"
                checked={selected?.id === ex.id}
                onChange={() => setSelectedId(ex.id)}
                className="accent-[#EAB308]"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[#F4F4F5]">{ex.name}</p>
                <p className="text-[11px] text-[#EAB308]">
                  {ex.muscleGroup}
                  {ex.equipment ? ` · ${ex.equipment}` : ''}
                </p>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel>Séries</FieldLabel>
            <Input type="number" value={sets} onChange={(e) => setSets(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Repetições</FieldLabel>
            <Input value={reps} onChange={(e) => setReps(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Carga (ex: 40 kg)</FieldLabel>
            <Input value={load} onChange={(e) => setLoad(e.target.value)} />
          </div>
          <div>
            <FieldLabel>{groupWithPrevious ? 'Descanso após bloco (s)' : 'Descanso (s)'}</FieldLabel>
            <Input type="number" value={rest} onChange={(e) => setRest(e.target.value)} />
          </div>
        </div>
        {previousExercise && (
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
              groupWithPrevious
                ? 'border-[#EAB308] bg-[#EAB308]/10'
                : 'border-[#323238] bg-[#242429] hover:border-[#EAB308]/50'
            }`}
          >
            <input
              type="checkbox"
              checked={groupWithPrevious}
              onChange={(e) => setGroupWithPrevious(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#EAB308]"
            />
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-bold ${
                  groupWithPrevious ? 'text-[#FACC15]' : 'text-[#F4F4F5]'
                }`}
              >
                Agrupar com o anterior ({previousExercise.exerciseName})
              </p>
              <p className="text-[11px] text-[#A1A1AA]">
                Executar os 2 exercícios seguidos sem descanso entre eles.
              </p>
            </div>
          </label>
        )}
        <div>
          <FieldLabel>Observações técnicas</FieldLabel>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton
            disabled={!selected}
            onClick={() =>
              selected &&
              onAdd(
                selected,
                Math.max(1, Number(sets) || 3),
                reps || '10-12',
                load,
                Math.max(0, Number(rest) || 90),
                notes,
                groupWithPrevious
              )
            }
          >
            {groupWithPrevious ? 'Adicionar em Bi-set' : 'Adicionar'}
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};

const AddCustomExerciseModal: React.FC<{
  onClose: () => void;
  onSave: (name: string, group: string, equip: string, instructions: string) => Promise<void>;
}> = ({ onClose, onSave }) => {
  const groups = DEFAULT_MUSCLE_GROUPS;
  const [name, setName] = useState('');
  const [group, setGroup] = useState('Peito');
  const [equip, setEquip] = useState('Halteres');
  const [instr, setInstr] = useState('');

  return (
    <Modal open title="Acrescentar Exercício" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <FieldLabel>Nome do exercício</FieldLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <FieldLabel>Grupo muscular</FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                  group === g
                    ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
        <div>
          <FieldLabel>Equipamento</FieldLabel>
          <Input value={equip} onChange={(e) => setEquip(e.target.value)} />
        </div>
        <div>
          <FieldLabel>Notas / Execução</FieldLabel>
          <Textarea rows={2} value={instr} onChange={(e) => setInstr(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <SecondaryButton onClick={onClose}>Cancelar</SecondaryButton>
          <GoldButton disabled={!name.trim()} onClick={() => onSave(name, group, equip, instr)}>
            Guardar Exercício
          </GoldButton>
        </div>
      </div>
    </Modal>
  );
};
