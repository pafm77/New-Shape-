import type {
  ExerciseRecord,
  PhysicalAssessmentRecord,
  WorkoutFeedbackRecord,
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
} from '../types/studio';

export type SecondaryBundlePatch =
  | { kind: 'exerciseUpsert'; record: ExerciseRecord }
  | { kind: 'exerciseDelete'; id: string }
  | { kind: 'planUpdateSchedule'; id: string; availableFromDate: string; activeUntilDate?: string }
  | { kind: 'plansDelete'; planIds: string[]; itemIds?: string[] }
  | { kind: 'plansAdd'; plans: WorkoutPlanRecord[]; items: WorkoutPlanItemRecord[] }
  | {
      kind: 'planItemUpsert';
      record: WorkoutPlanItemRecord;
      updatedPrevious?: { id: string; patch: Partial<WorkoutPlanItemRecord> };
    }
  | { kind: 'planItemPatch'; id: string; patch: Partial<WorkoutPlanItemRecord> }
  | { kind: 'planItemsPatchMany'; patches: Array<{ id: string; patch: Partial<WorkoutPlanItemRecord> }> }
  | {
      kind: 'planItemDelete';
      id: string;
      updatedLone?: { id: string; patch: Partial<WorkoutPlanItemRecord> };
    }
  | { kind: 'workoutLogAppend'; record: WorkoutLoadLogRecord }
  | { kind: 'assessmentUpsert'; record: PhysicalAssessmentRecord }
  | { kind: 'assessmentDelete'; id: string }
  | { kind: 'feedbackUpsert'; record: WorkoutFeedbackRecord }
  | { kind: 'feedbackDelete'; id: string }
  | { kind: 'templateUpdateBody'; templateKey: string; body: string }
  | { kind: 'paymentDelete'; id: string };

/** Plans and exercises exactly as just written, so the screen needs no new read. */
export function plansAddPatch(
  writes: Array<{ id: string; data: Record<string, unknown> }>
): Extract<SecondaryBundlePatch, { kind: 'plansAdd' }> {
  const plans: WorkoutPlanRecord[] = [];
  const items: WorkoutPlanItemRecord[] = [];
  for (const { id, data } of writes) {
    const { createdAt: _createdAt, updatedAt: _updatedAt, ...fields } = data;
    if ('planId' in fields) items.push({ id, ...fields } as unknown as WorkoutPlanItemRecord);
    else plans.push({ id, ...fields } as unknown as WorkoutPlanRecord);
  }
  return { kind: 'plansAdd', plans, items };
}

export function sortExercises(list: ExerciseRecord[]): ExerciseRecord[] {
  return [...list].sort(
    (a, b) => a.muscleGroup.localeCompare(b.muscleGroup) || a.name.localeCompare(b.name)
  );
}

export function applyExercisesPatch(
  current: ExerciseRecord[],
  patch: SecondaryBundlePatch
): ExerciseRecord[] {
  if (patch.kind === 'exerciseUpsert') {
    return sortExercises([...current.filter((e) => e.id !== patch.record.id), patch.record]);
  }
  if (patch.kind === 'exerciseDelete') {
    const next = current.filter((e) => e.id !== patch.id);
    return next.length === current.length ? current : next;
  }
  return current;
}

export function applyWorkoutPlansPatch(
  current: WorkoutPlanRecord[],
  patch: SecondaryBundlePatch
): WorkoutPlanRecord[] {
  if (patch.kind === 'planUpdateSchedule') {
    let changed = false;
    const next = current.map((p) => {
      if (p.id !== patch.id) return p;
      changed = true;
      return {
        ...p,
        availableFromDate: patch.availableFromDate,
        ...(patch.activeUntilDate !== undefined ? { activeUntilDate: patch.activeUntilDate } : {}),
      };
    });
    return changed ? next : current;
  }
  if (patch.kind === 'plansAdd') {
    const added = new Set(patch.plans.map((p) => p.id));
    return [...current.filter((p) => !added.has(p.id)), ...patch.plans].sort(
      (a, b) => b.createdAtMillis - a.createdAtMillis
    );
  }
  if (patch.kind === 'plansDelete') {
    const planIdSet = new Set(patch.planIds);
    const next = current.filter((p) => !planIdSet.has(p.id));
    return next.length === current.length ? current : next;
  }
  return current;
}

export function applyWorkoutPlanItemsPatch(
  current: WorkoutPlanItemRecord[],
  patch: SecondaryBundlePatch
): WorkoutPlanItemRecord[] {
  if (patch.kind === 'plansDelete') {
    const planIdSet = new Set(patch.planIds);
    const itemIdSet = new Set(patch.itemIds ?? []);
    const next = current.filter((i) => !planIdSet.has(i.planId) && !itemIdSet.has(i.id));
    return next.length === current.length ? current : next;
  }
  if (patch.kind === 'plansAdd') {
    const added = new Set(patch.items.map((i) => i.id));
    return [...current.filter((i) => !added.has(i.id)), ...patch.items].sort(
      (a, b) => a.orderIndex - b.orderIndex
    );
  }
  if (patch.kind === 'planItemUpsert') {
    const prevPatch = patch.updatedPrevious;
    const base = current
      .filter((i) => i.id !== patch.record.id)
      .map((i) => (prevPatch && i.id === prevPatch.id ? { ...i, ...prevPatch.patch } : i));
    base.push(patch.record);
    return base.sort((a, b) => a.orderIndex - b.orderIndex);
  }
  if (patch.kind === 'planItemPatch') {
    let changed = false;
    const next = current.map((i) => {
      if (i.id !== patch.id) return i;
      changed = true;
      return { ...i, ...patch.patch };
    });
    return changed ? next : current;
  }
  if (patch.kind === 'planItemsPatchMany') {
    if (patch.patches.length === 0) return current;
    const patchMap = new Map(patch.patches.map((entry) => [entry.id, entry.patch]));
    let changed = false;
    const next = current.map((i) => {
      const p = patchMap.get(i.id);
      if (!p) return i;
      changed = true;
      return { ...i, ...p };
    });
    return changed ? next : current;
  }
  if (patch.kind === 'planItemDelete') {
    const lonePatch = patch.updatedLone;
    let changed = false;
    const next: WorkoutPlanItemRecord[] = [];
    for (const item of current) {
      if (item.id === patch.id) {
        changed = true;
        continue;
      }
      if (lonePatch && item.id === lonePatch.id) {
        changed = true;
        next.push({ ...item, ...lonePatch.patch });
      } else {
        next.push(item);
      }
    }
    return changed ? next : current;
  }
  return current;
}

export function applyWorkoutLoadLogsPatch(
  current: WorkoutLoadLogRecord[],
  patch: SecondaryBundlePatch
): WorkoutLoadLogRecord[] {
  if (patch.kind !== 'workoutLogAppend') return current;
  if (current.some((l) => l.id === patch.record.id)) return current;
  return [...current, patch.record].sort((a, b) => a.loggedAtMillis - b.loggedAtMillis);
}

export function applyAssessmentsPatch(
  current: PhysicalAssessmentRecord[],
  patch: SecondaryBundlePatch
): PhysicalAssessmentRecord[] {
  if (patch.kind === 'assessmentUpsert') {
    return [...current.filter((a) => a.id !== patch.record.id), patch.record].sort(
      (a, b) => a.dateMillis - b.dateMillis
    );
  }
  if (patch.kind === 'assessmentDelete') {
    const next = current.filter((a) => a.id !== patch.id);
    return next.length === current.length ? current : next;
  }
  return current;
}

export function applyFeedbackPatch(
  current: WorkoutFeedbackRecord[],
  patch: SecondaryBundlePatch
): WorkoutFeedbackRecord[] {
  if (patch.kind === 'feedbackUpsert') {
    return [...current.filter((f) => f.id !== patch.record.id), patch.record].sort(
      (a, b) => b.timestampMillis - a.timestampMillis
    );
  }
  if (patch.kind === 'feedbackDelete') {
    const next = current.filter((f) => f.id !== patch.id);
    return next.length === current.length ? current : next;
  }
  return current;
}

export function applyTemplatesPatch<T extends { templateKey: string; body: string }>(
  current: T[],
  patch: SecondaryBundlePatch
): T[] {
  if (patch.kind !== 'templateUpdateBody') return current;
  let changed = false;
  const next = current.map((t) => {
    if (t.templateKey !== patch.templateKey) return t;
    changed = true;
    return { ...t, body: patch.body };
  });
  return changed ? next : current;
}

export function applyPaymentsPatch<T extends { id: string }>(
  current: T[],
  patch: SecondaryBundlePatch
): T[] {
  if (patch.kind !== 'paymentDelete') return current;
  const next = current.filter((p) => p.id !== patch.id);
  return next.length === current.length ? current : next;
}
