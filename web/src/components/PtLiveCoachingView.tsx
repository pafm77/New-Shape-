import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  History,
  Play,
  Save,
  Square,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import {
  ClientRecord,
  formatBlockItemLabel,
  groupWorkoutPlanItems,
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
} from '../types/studio';
import * as repo from '../services/firestoreRepository';
import {
  computeClientExercisePrs,
  normalizeExerciseKey,
} from '../utils/exercisePrUtils';
import {
  computeLiveCoachingProgress,
  detectNewPersonalRecord,
} from '../services/liveCoachingUtils';
import {
  ActiveWorkoutSummaryData,
  ActiveWorkoutSummaryModal,
  BrokenPrRecord,
  formatWorkoutDuration,
} from './ActiveWorkoutSummaryModal';
import { ExerciseProgressModal } from './ExerciseProgressModal';
import { BrandCard, GoldButton, SecondaryButton, StatusPill } from './UiPrimitives';

interface PtLiveCoachingViewProps {
  uid: string;
  client: ClientRecord;
  plan: WorkoutPlanRecord;
  planItems: WorkoutPlanItemRecord[];
  workoutPlans: WorkoutPlanRecord[];
  allWorkoutPlanItems: WorkoutPlanItemRecord[];
  workoutLoadLogs: WorkoutLoadLogRecord[];
  onClose: () => void;
  onBanner: (msg: string) => void;
}

export const PtLiveCoachingView: React.FC<PtLiveCoachingViewProps> = ({
  uid,
  client,
  plan,
  planItems,
  workoutPlans,
  allWorkoutPlanItems,
  workoutLoadLogs,
  onClose,
  onBanner,
}) => {
  const sortedItems = useMemo(
    () => [...planItems].sort((a, b) => a.orderIndex - b.orderIndex),
    [planItems]
  );
  const blocks = useMemo(() => groupWorkoutPlanItems(sortedItems), [sortedItems]);

  const [startedAt] = useState(() => Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [completedSetsByItemId, setCompletedSetsByItemId] = useState<Record<string, number>>({});
  const [loadInputs, setLoadInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(sortedItems.map((i) => [i.id, i.loadKg || '']))
  );
  const [repsInputs, setRepsInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(sortedItems.map((i) => [i.id, i.lastRepsDone || i.reps || '']))
  );
  const [baselineLoads] = useState<Record<string, string>>(() =>
    Object.fromEntries(sortedItems.map((i) => [i.id, i.loadKg || '']))
  );
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(() => new Set());
  const [brokenPrs, setBrokenPrs] = useState<BrokenPrRecord[]>([]);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [restLabel, setRestLabel] = useState<string>('');
  const [historyItem, setHistoryItem] = useState<WorkoutPlanItemRecord | null>(null);
  const [summaryData, setSummaryData] = useState<ActiveWorkoutSummaryData | null>(null);
  const [savingFeedback, setSavingFeedback] = useState(false);

  // Elapsed session clock (client-side only)
  useEffect(() => {
    if (summaryData) return;
    const id = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [startedAt, summaryData]);

  // Local rest timer (client-side only)
  useEffect(() => {
    if (restRemaining <= 0) return;
    const id = window.setInterval(() => {
      setRestRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemaining]);

  const prsByKey = useMemo(
    () =>
      computeClientExercisePrs({
        clientId: client.id,
        workoutLoadLogs,
        workoutPlans,
        workoutPlanItems: allWorkoutPlanItems,
      }),
    [client.id, workoutLoadLogs, workoutPlans, allWorkoutPlanItems]
  );

  const progress = useMemo(
    () =>
      computeLiveCoachingProgress({
        items: sortedItems,
        completedSetsByItemId,
        loadByItemId: loadInputs,
        repsByItemId: repsInputs,
      }),
    [sortedItems, completedSetsByItemId, loadInputs, repsInputs]
  );

  const toggleSet = (item: WorkoutPlanItemRecord, setNumber: number) => {
    setCompletedSetsByItemId((prev) => {
      const current = prev[item.id] ?? 0;
      const next = current === setNumber ? setNumber - 1 : setNumber;
      return { ...prev, [item.id]: Math.max(0, next) };
    });
  };

  const startRest = (item: WorkoutPlanItemRecord) => {
    const secs = Math.max(15, Math.min(600, Math.round(item.restSeconds || 60)));
    setRestLabel(item.exerciseName);
    setRestRemaining(secs);
  };

  const handleSaveItem = async (item: WorkoutPlanItemRecord) => {
    const newLoad = (loadInputs[item.id] ?? '').trim();
    const newReps = (repsInputs[item.id] ?? '').trim();
    if (!newLoad && !newReps) {
      onBanner('Introduz a carga ou as repetições antes de guardar.');
      return;
    }

    const key = normalizeExerciseKey(item.exerciseId, item.exerciseName);
    const prevPrEntry = prsByKey.get(key);
    const prCheck = detectNewPersonalRecord({
      previousPrKg: prevPrEntry?.prKg ?? 0,
      enteredLoadRaw: newLoad,
    });

    const loadChanged = newLoad !== (item.loadKg || '').trim();
    const prevForStorage = (
      baselineLoads[item.id] ||
      (loadChanged ? item.loadKg : item.lastLoadKg) ||
      item.lastLoadKg ||
      newLoad
    ).trim();

    setSavingItemId(item.id);
    try {
      await repo.updateWorkoutPlanItemLoad(
        uid,
        item.id,
        newLoad,
        prevForStorage,
        {
          clientId: client.id,
          planId: plan.id,
          exerciseId: item.exerciseId,
          exerciseName: item.exerciseName,
        },
        newReps
      );

      setSavedItemIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });

      if (prCheck.isNewPr && prCheck.newKg > 0) {
        setBrokenPrs((prev) => {
          const existing = prev.find(
            (p) => p.exerciseName.toLowerCase() === item.exerciseName.toLowerCase()
          );
          const nextRecord: BrokenPrRecord = {
            exerciseName: item.exerciseName,
            previousKg: existing ? existing.previousKg : prCheck.previousKg,
            newKg: Math.max(existing?.newKg ?? 0, prCheck.newKg),
          };
          return [
            ...prev.filter((p) => p.exerciseName.toLowerCase() !== item.exerciseName.toLowerCase()),
            nextRecord,
          ];
        });
      }

      const summaryParts = [newLoad, newReps ? `${newReps} reps` : ''].filter(Boolean);
      onBanner(
        prCheck.isNewPr
          ? `🏆 Novo PR em ${item.exerciseName}! (${summaryParts.join(' · ')})`
          : `Registo de ${item.exerciseName} guardado (${summaryParts.join(' · ')}).`
      );
    } catch {
      onBanner('Não foi possível guardar o registo. Verifica a ligação e tenta novamente.');
    } finally {
      setSavingItemId(null);
    }
  };

  const handleFinishSession = () => {
    setRestRemaining(0);
    setSummaryData({
      planId: plan.id,
      planTitle: `${client.name} · ${plan.title}`,
      durationSeconds: elapsedSeconds,
      completedSets: progress.completedSets,
      totalSets: progress.totalSets,
      completedExercises: progress.completedExercises,
      totalExercises: progress.totalExercises,
      totalVolumeKg: progress.totalVolumeKg,
      brokenPrs,
    });
  };

  const handleQuickSessionFeedback = async () => {
    if (!summaryData || savingFeedback) return;
    setSavingFeedback(true);
    try {
      const note = `Sessão acompanhada pelo PT (${formatWorkoutDuration(summaryData.durationSeconds)} · ${summaryData.completedSets}/${summaryData.totalSets} séries${summaryData.totalVolumeKg > 0 ? ` · ${summaryData.totalVolumeKg} kg` : ''}).`;
      await repo.addWorkoutFeedback(uid, {
        clientId: client.id,
        clientName: client.name,
        planId: plan.id,
        planTitle: plan.title,
        rpe: 7,
        feeling: 'IDEAL',
        note,
      });
      onBanner('Resumo registado no histórico de feedback do aluno!');
      setSummaryData(null);
      onClose();
    } catch {
      onBanner('Não foi possível registar o resumo no feedback.');
    } finally {
      setSavingFeedback(false);
    }
  };

  const renderExerciseCard = (
    item: WorkoutPlanItemRecord,
    label: string,
    isSupersetNonLast = false
  ) => {
    const targetSets = Math.max(1, Math.round(item.sets || 1));
    const doneSets = Math.max(0, Math.min(targetSets, completedSetsByItemId[item.id] ?? 0));
    const isComplete = doneSets >= targetSets;
    const isSaving = savingItemId === item.id;
    const isSaved = savedItemIds.has(item.id);
    const key = normalizeExerciseKey(item.exerciseId, item.exerciseName);
    const pr = prsByKey.get(key);

    return (
      <div
        key={item.id}
        className={`rounded-2xl border p-3.5 space-y-3 transition ${
          isComplete
            ? 'border-[#22C55E]/60 bg-[#14241B]'
            : 'border-[#323238] bg-[#1B1B1E]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-extrabold text-[#F4F4F5]">
                {label}. {item.exerciseName}
              </span>
              {isSaved && <StatusPill tone="green">Guardado</StatusPill>}
              {brokenPrs.some(
                (p) => p.exerciseName.toLowerCase() === item.exerciseName.toLowerCase()
              ) && <StatusPill tone="gold">🏆 Novo PR</StatusPill>}
            </div>
            <p className="mt-0.5 text-xs font-semibold text-[#EAB308]">
              Objetivo: {item.sets} séries × {item.reps}
              {!isSupersetNonLast && item.restSeconds > 0 ? ` · Descanso ${item.restSeconds}s` : ''}
            </p>
            {(item.lastLoadKg || item.lastRepsDone || pr) && (
              <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                {[
                  item.lastLoadKg ? `Anterior: ${item.lastLoadKg}` : '',
                  item.lastRepsDone ? `${item.lastRepsDone} reps` : '',
                  pr ? `PR: ${pr.prLabel}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {item.notes && <p className="mt-1 text-[11px] text-[#D4D4D8]">{item.notes}</p>}
          </div>
          <button
            type="button"
            onClick={() => setHistoryItem(item)}
            aria-label={`Ver histórico de ${item.exerciseName}`}
            title="Ver histórico de cargas"
            className="shrink-0 rounded-xl border border-[#323238] bg-[#242429] p-2 text-[#FACC15] hover:border-[#EAB308]"
          >
            <History className="h-4 w-4" />
          </button>
        </div>

        {/* Large gym-friendly set toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from({ length: targetSets }, (_, idx) => {
            const setNum = idx + 1;
            const checked = setNum <= doneSets;
            return (
              <button
                key={setNum}
                type="button"
                onClick={() => toggleSet(item, setNum)}
                aria-pressed={checked}
                className={`inline-flex min-h-[40px] min-w-[48px] items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold transition ${
                  checked
                    ? 'border-[#22C55E] bg-[#22C55E] text-[#121214]'
                    : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308] hover:text-[#F4F4F5]'
                }`}
              >
                {checked && <Check className="h-3.5 w-3.5" />}
                S{setNum}
              </button>
            );
          })}
          {!isSupersetNonLast && item.restSeconds > 0 && (
            <button
              type="button"
              onClick={() => startRest(item)}
              className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#EAB308]/40 bg-[#3D3314]/40 px-3 text-xs font-bold text-[#FACC15] hover:border-[#EAB308]"
            >
              <Timer className="h-3.5 w-3.5" />
              {item.restSeconds}s
            </button>
          )}
        </div>

        {/* Quick live load & reps recording (0 extra Firestore reads via NS-AG-006 patch!) */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#A1A1AA]">Peso (kg)</label>
            <input
              type="text"
              value={loadInputs[item.id] ?? ''}
              onChange={(e) => setLoadInputs((prev) => ({ ...prev, [item.id]: e.target.value }))}
              placeholder="Ex.: 42,5 kg"
              aria-label={`Peso (kg) para ${item.exerciseName}`}
              className="min-h-[40px] w-full rounded-xl border border-[#323238] bg-[#242429] px-3 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#A1A1AA]">Repetições</label>
            <input
              type="text"
              value={repsInputs[item.id] ?? ''}
              onChange={(e) => setRepsInputs((prev) => ({ ...prev, [item.id]: e.target.value }))}
              placeholder={item.reps ? `Ex.: ${item.reps}` : 'Ex.: 12, 11, 10'}
              aria-label={`Repetições para ${item.exerciseName}`}
              className="min-h-[40px] w-full rounded-xl border border-[#323238] bg-[#242429] px-3 text-xs font-semibold text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#EAB308]"
            />
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveItem(item)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#EAB308] px-3.5 text-xs font-extrabold text-[#121214] transition hover:bg-[#FACC15] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {isSaving ? 'A guardar...' : 'Guardar'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Sticky live coaching HUD */}
      <BrandCard
        highlight
        className="md:sticky md:top-[76px] z-10 border-[#EAB308]/80 bg-gradient-to-br from-[#272213] via-[#1B1B1E] to-[#1B1B1E] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Voltar aos planos"
              className="shrink-0 rounded-xl border border-[#323238] bg-[#242429] p-2 text-[#F4F4F5] hover:border-[#EAB308]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide text-[#FACC15]">
                  <Play className="h-3 w-3 fill-current" />
                  Acompanhamento Presencial
                </span>
                <StatusPill tone="gold">{formatWorkoutDuration(elapsedSeconds)}</StatusPill>
              </div>
              <h2 className="truncate text-lg font-extrabold text-[#F4F4F5]">
                {client.name} — {plan.title}
              </h2>
            </div>
          </div>

          <GoldButton type="button" onClick={handleFinishSession}>
            <Trophy className="h-4 w-4" />
            Terminar Sessão
          </GoldButton>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[#242429]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              progress.pct >= 100 ? 'bg-[#22C55E]' : 'bg-[#EAB308]'
            }`}
            style={{ width: `${progress.pct}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-4">
          <div className="rounded-xl border border-[#323238] bg-[#242429] p-2">
            <p className="text-[10px] text-[#A1A1AA]">Exercícios</p>
            <p className="text-sm font-extrabold tabular-nums text-[#F4F4F5]">
              {progress.completedExercises}/{progress.totalExercises}
            </p>
          </div>
          <div className="rounded-xl border border-[#323238] bg-[#242429] p-2">
            <p className="text-[10px] text-[#A1A1AA]">Séries</p>
            <p className="text-sm font-extrabold tabular-nums text-[#22C55E]">
              {progress.completedSets}/{progress.totalSets}
            </p>
          </div>
          <div className="rounded-xl border border-[#323238] bg-[#242429] p-2">
            <p className="text-[10px] text-[#A1A1AA]">Volume</p>
            <p className="text-sm font-extrabold tabular-nums text-[#FACC15]">
              {progress.totalVolumeKg > 0 ? `${progress.totalVolumeKg} kg` : '—'}
            </p>
          </div>
          <div className="hidden rounded-xl border border-[#323238] bg-[#242429] p-2 sm:block">
            <p className="text-[10px] text-[#A1A1AA]">Novos PRs</p>
            <p className="text-sm font-extrabold tabular-nums text-[#FACC15]">
              {brokenPrs.length}
            </p>
          </div>
        </div>

        {restRemaining > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EAB308]/60 bg-[#3D3314] px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-bold text-[#FACC15]">
              <Timer className="h-4 w-4" />
              Descanso ({restLabel}):{' '}
              <span className="tabular-nums text-sm">{formatWorkoutDuration(restRemaining)}</span>
            </span>
            <SecondaryButton type="button" onClick={() => setRestRemaining(0)}>
              <Square className="h-3 w-3" />
              Parar
            </SecondaryButton>
          </div>
        )}
      </BrandCard>

      {/* Exercise blocks grid */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {blocks.map((block) => {
          if (block.isGrouped) {
            return (
              <div
                key={`live_group_${block.supersetGroup}_${block.blockNumber}`}
                className="xl:col-span-2 rounded-2xl border border-[#EAB308]/60 border-l-4 border-l-[#EAB308] bg-[#18181B] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusPill tone="gold">{block.groupLabel}</StatusPill>
                </div>
                <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {block.items.map((item, idx) =>
                    renderExerciseCard(
                      item,
                      formatBlockItemLabel(block, idx),
                      idx < block.items.length - 1
                    )
                  )}
                </div>
              </div>
            );
          }
          return renderExerciseCard(block.items[0], formatBlockItemLabel(block, 0), false);
        })}
      </div>

      {/* Exit helper */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#323238] bg-[#1B1B1E] px-3 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-[#F4F4F5]"
        >
          <X className="h-3.5 w-3.5" />
          Sair sem terminar
        </button>
      </div>

      {historyItem && (
        <ExerciseProgressModal
          open
          clientId={client.id}
          clientName={client.name}
          exerciseId={historyItem.exerciseId}
          exerciseName={historyItem.exerciseName}
          currentLoadKg={historyItem.loadKg}
          lastLoadKg={historyItem.lastLoadKg}
          lastLoggedAtMillis={historyItem.lastLoggedAtMillis}
          workoutLoadLogs={workoutLoadLogs}
          onClose={() => setHistoryItem(null)}
        />
      )}

      <ActiveWorkoutSummaryModal
        summary={summaryData}
        studentName={client.name}
        feedbackButtonLabel="Registar Resumo no Histórico"
        onClose={() => {
          setSummaryData(null);
          onClose();
        }}
        onSendFeedback={() => void handleQuickSessionFeedback()}
        onBanner={onBanner}
      />
    </div>
  );
};
