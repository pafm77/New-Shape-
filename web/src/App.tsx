import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACCOUNT_UID_KEY, isAccountUser } from './services/studentSessionMarker';
import { accountEntry } from './services/studentAccountMode';
import { sharedAccessClosed } from './services/studentAccountRuntime';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  AlertCircle,
  Bell,
  Briefcase,
  Clock,
  Dumbbell,
  Home,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  AnnouncementReadRecord,
  BookingRecord,
  BookingWithSession,
  ClientRecord,
  ExerciseRecord,
  FidelizacaoRecord,
  MessageTemplateRecord,
  PaymentRecord,
  PendingConfirmationCard,
  PhysicalAssessmentRecord,
  PtAccountRecord,
  PtNotificationRecord,
  StudioAnnouncementRecord,
  StudioSettingsRecord,
  TrainingSessionRecord,
  TrainingWeekRecord,
  WaitlistEntryRecord,
  WeekResponseRecord,
  WorkoutFeedbackRecord,
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
  SUPER_ADMIN_EMAIL,
  isSuperAdminEmail,
} from './types/studio';
import {
  buildWhatsAppUrl,
  DEFAULT_WEB_BASE_URL,
  formatTimeAgo,
  getMondayOfWeek,
  formatWeekKey,
  isWeekContainingDate,
  mergeMessageTemplates,
  pickDefaultWeekForDate,
} from './data/seedCatalog';
import * as repo from './services/firestoreRepository';
import { occupancyCandidates } from './services/occupancy';
import { createRequestGate } from './services/requestGate';
import { newestEvent } from './services/bundleCache';
import {
  applyAssessmentsPatch,
  applyExercisesPatch,
  applyFeedbackPatch,
  applyPaymentsPatch,
  applyTemplatesPatch,
  applyWorkoutLoadLogsPatch,
  applyWorkoutPlanItemsPatch,
  applyWorkoutPlansPatch,
} from './services/secondaryBundlePatch';
import {
  dispatchLocalPushNotification,
  getNotificationPermission,
  getPtAlertsPreference,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  savePtAlertsPreference,
} from './services/notificationService';
import {
  isIosDevice,
  isStandalonePwa,
  syncPtPwaManifest,
  syncStudentPwaUrlAndManifest,
} from './services/pwaInstall';
import { NewShapeLogo } from './components/NewShapeLogo';
import { AuthRoleScreen, PtEmailSignInScreen } from './components/AuthScreens';
import type { PtHomeSubTab } from './components/PtHomeSection';
import type { ManagementSubTab } from './components/PtManagementSection';
import type { StudentTab } from './components/StudentPortal';
import { BrandCard, GoldButton, Modal, SecondaryButton, StatusPill } from './components/UiPrimitives';
import { ScrollToTopButton, scrollPageToTop } from './components/ScrollToTopButton';

const PtHomeSection = lazy(() =>
  import('./components/PtHomeSection').then((m) => ({ default: m.PtHomeSection }))
);
const PtClientsSection = lazy(() =>
  import('./components/PtClientsSection').then((m) => ({ default: m.PtClientsSection }))
);
const PtTrainingSection = lazy(() =>
  import('./components/PtTrainingSection').then((m) => ({ default: m.PtTrainingSection }))
);
const PtAssessmentSection = lazy(() =>
  import('./components/PtAssessmentSection').then((m) => ({ default: m.PtAssessmentSection }))
);
const PtManagementSection = lazy(() =>
  import('./components/PtManagementSection').then((m) => ({ default: m.PtManagementSection }))
);
const StudentPortal = lazy(() =>
  import('./components/StudentPortal').then((m) => ({ default: m.StudentPortal }))
);

const StudentAccountGate = lazy(() =>
  import('./components/StudentAccountScreens').then((m) => ({ default: m.StudentAccountGate }))
);
const StudentAccountSection = lazy(() =>
  import('./components/StudentAccountScreens').then((m) => ({ default: m.StudentAccountSection }))
);
const SectionLoadingFallback: React.FC<{ fullScreen?: boolean }> = ({ fullScreen = false }) => (
  <div
    className={
      fullScreen
        ? 'flex min-h-screen flex-col items-center justify-center gap-3 bg-[#121214] p-6 text-[#F4F4F5]'
        : 'flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-[#323238] bg-[#1B1B1E]/60 p-8 text-[#A1A1AA]'
    }
  >
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#EAB308]/30 border-t-[#EAB308]" />
    <p className="text-xs font-semibold text-[#A1A1AA]">A carregar…</p>
  </div>
);

type PtMainTab = 'home' | 'clients' | 'training' | 'assessment' | 'management';

const LS_PORTAL_PT_UID = 'newshape_portal_pt_uid';
const LS_PORTAL_CODE = 'newshape_portal_code';
const LS_PORTAL_CRED = 'newshape_portal_cred';
const LS_PORTAL_JOINED = 'newshape_portal_joined_key';
const LS_LAST_MODE = 'newshape_last_mode';
const LS_PIN_OK_PREFIX = 'newshape_pin_ok_';

function safeGetStorage(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore private-mode / WebView storage restrictions
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function generatePortalCredential(): { email: string; password: string } {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const rand = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return {
    email: `aluno_${rand(12)}@portal.newshape.local`,
    password: `Ns!${rand(18)}9`,
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou palavra-passe incorretos.';
    case 'auth/email-already-in-use':
      return 'Já existe uma conta registada com este e-mail. Usa "Iniciar sessão".';
    case 'auth/weak-password':
      return 'A palavra-passe tem de ter pelo menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'O endereço de e-mail não é válido.';
    case 'auth/too-many-requests':
      return 'Demasiadas tentativas seguidas. Aguarda uns minutos e tenta novamente.';
    case 'auth/operation-not-allowed':
      return 'O login por E-mail/Palavra-passe ainda não está ativado na Consola Firebase (Authentication → Sign-in method → E-mail/palavra-passe).';
    case 'auth/unauthorized-domain':
      return 'Domínio não autorizado no Firebase (Authentication → Settings → Authorized domains).';
    case 'permission-denied':
      return 'O link do estúdio está desatualizado ou o código foi renovado. Pede ao teu Personal Trainer o novo Link do Aluno.';
    case 'resource-exhausted':
      return 'Foi atingido o limite diário gratuito da base de dados (renova às 08:00, hora de Portugal). Os teus dados estão seguros.';
    case 'unavailable':
      return 'Não foi possível ligar ao servidor. Verifica a tua ligação à internet e tenta novamente.';
    default:
      return err instanceof Error ? err.message : 'Erro ao autenticar.';
  }
}

export function App() {
  // Individual student accounts (phone + password). Null unless switched on.
  const account = useMemo(() => accountEntry(), []);
  const [accountReady, setAccountReady] = useState(false);
  const pathInfo = useMemo(() => {
    if (account) {
      return {
        routeType: 'STUDENT' as const,
        weekSlug: undefined,
        portalPtUid: account.studio,
        portalCode: '',
        initialStudentId: '',
      };
    }
    const p = window.location.pathname.toLowerCase();
    const search = new URLSearchParams(window.location.search);
    const urlPt = search.get('pt')?.trim() || '';
    const urlCode = search.get('code')?.trim() || '';
    const urlCid = search.get('cid')?.trim() || '';
    if (urlPt) safeSetStorage(LS_PORTAL_PT_UID, urlPt);
    if (urlCode) safeSetStorage(LS_PORTAL_CODE, urlCode);
    if (urlCid) safeSetStorage('newshape_student_id', urlCid);

    const savedPt = urlPt || safeGetStorage(LS_PORTAL_PT_UID);
    const savedCode = urlCode || safeGetStorage(LS_PORTAL_CODE);
    const savedCid = urlCid || safeGetStorage('newshape_student_id');
    const lastMode = safeGetStorage(LS_LAST_MODE);

    if (p.startsWith('/s/')) {
      if (savedPt && savedCode) safeSetStorage(LS_LAST_MODE, 'STUDENT');
      return {
        routeType: 'STUDENT_WEEK' as const,
        weekSlug: p.slice(3).split('/')[0] || undefined,
        portalPtUid: savedPt,
        portalCode: savedCode,
        initialStudentId: savedCid,
      };
    }
    if (p.startsWith('/aluno')) {
      if (savedPt && savedCode) safeSetStorage(LS_LAST_MODE, 'STUDENT');
      return {
        routeType: 'STUDENT' as const,
        weekSlug: undefined,
        portalPtUid: savedPt,
        portalCode: savedCode,
        initialStudentId: savedCid,
      };
    }
    if (p.startsWith('/painel')) {
      safeSetStorage(LS_LAST_MODE, 'PT');
      return {
        routeType: 'PT' as const,
        weekSlug: undefined,
        portalPtUid: '',
        portalCode: '',
        initialStudentId: '',
      };
    }
    // Root "/" opened with student invite params OR from a saved Student Home Screen shortcut
    if (
      (urlPt && urlCode) ||
      ((p === '/' || p === '') && savedPt && savedCode && lastMode === 'STUDENT')
    ) {
      safeSetStorage(LS_LAST_MODE, 'STUDENT');
      return {
        routeType: 'STUDENT' as const,
        weekSlug: undefined,
        portalPtUid: savedPt,
        portalCode: savedCode,
        initialStudentId: savedCid,
      };
    }
    return {
      routeType: 'ROLE' as const,
      weekSlug: undefined,
      portalPtUid: savedPt,
      portalCode: savedCode,
      initialStudentId: savedCid,
    };
  }, []);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const isPortalAuthAccount = Boolean(authUser?.email?.endsWith('@portal.newshape.local'));
  // A student account session is only used on the account screens. Anywhere else
  // (trainer address, feature switched off) it is signed out, never a new trainer.
  const isAccountSession = !account && isAccountUser(authUser, safeGetStorage(ACCOUNT_UID_KEY));
  const hasStudentInviteParams = Boolean(pathInfo.portalPtUid && (pathInfo.portalCode || account));
  const isStudentRoute =
    pathInfo.routeType === 'STUDENT' ||
    pathInfo.routeType === 'STUDENT_WEEK' ||
    (pathInfo.routeType === 'ROLE' && isPortalAuthAccount && hasStudentInviteParams);
  const isExternalStudentPortal = isStudentRoute && hasStudentInviteParams;

  const [portalJoinState, setPortalJoinState] = useState<'idle' | 'joining' | 'joined' | 'error'>(
    'idle'
  );
  const [portalJoinError, setPortalJoinError] = useState<string | null>(null);

  const [role, setRole] = useState<'NONE' | 'PT' | 'STUDENT'>(() => {
    if (pathInfo.routeType === 'PT') return 'PT';
    if (
      (pathInfo.routeType === 'STUDENT' || pathInfo.routeType === 'STUDENT_WEEK') &&
      pathInfo.initialStudentId
    ) {
      return 'STUDENT';
    }
    return 'NONE';
  });
  const [studentId, setStudentId] = useState<string | null>(
    () => (account ? null : pathInfo.initialStudentId || safeGetStorage('newshape_student_id') || null)
  );

  // Firestore synced collections
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [weeks, setWeeks] = useState<TrainingWeekRecord[]>([]);
  const [sessions, setSessions] = useState<TrainingSessionRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [bookingsReady, setBookingsReady] = useState(false);
  const [weekResponses, setWeekResponses] = useState<WeekResponseRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [fidelizacoes, setFidelizacoes] = useState<FidelizacaoRecord[]>([]);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlanRecord[]>([]);
  const [workoutPlanItems, setWorkoutPlanItems] = useState<WorkoutPlanItemRecord[]>([]);
  const [workoutLoadLogs, setWorkoutLoadLogs] = useState<WorkoutLoadLogRecord[]>([]);
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistEntryRecord[]>([]);
  const [studioAnnouncements, setStudioAnnouncements] = useState<StudioAnnouncementRecord[]>([]);
  const [announcementReads, setAnnouncementReads] = useState<AnnouncementReadRecord[]>([]);
  const [workoutFeedback, setWorkoutFeedback] = useState<WorkoutFeedbackRecord[]>([]);
  const [assessments, setAssessments] = useState<PhysicalAssessmentRecord[]>([]);
  const [templates, setTemplates] = useState<MessageTemplateRecord[]>([]);
  const [ptNotifications, setPtNotifications] = useState<PtNotificationRecord[]>([]);
  const [ownPtAccount, setOwnPtAccount] = useState<PtAccountRecord | null>(null);
  const [ptAccountReady, setPtAccountReady] = useState(false);
  const [allPtAccounts, setAllPtAccounts] = useState<PtAccountRecord[]>([]);
  const [settingsState, setSettingsState] = useState<StudioSettingsRecord | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);
  const birthDateWindowInitRef = useRef<Set<string>>(new Set());

  // UI state
  const [ptTab, setPtTab] = useState<PtMainTab>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [studentTab, setStudentTab] = useState<StudentTab>('agenda');
  useEffect(() => {
    scrollPageToTop(false);
  }, [ptTab, role]);
  const [includeFullHistory, setIncludeFullHistory] = useState(false);
  const [loadedBundles, setLoadedBundles] = useState({
    training: false,
    assessments: false,
    payments: false,
    templates: false,
    announcements: false,
  });
  const loadedBundlesRef = useRef(loadedBundles);
  loadedBundlesRef.current = loadedBundles;
  // One request per module at a time, with at most one trailing refresh.
  const bundleGate = useMemo(() => createRequestGate<repo.SecondaryBundleKey>(), []);
  const lastBookedSyncSigRef = useRef<string>('');
  // Modules shown from the copy on this device, and when that copy was fetched.
  const [deviceCopy, setDeviceCopy] = useState<{ training?: number | null; assessments?: number | null }>({});
  const [requestedHomeSubTab, setRequestedHomeSubTab] = useState<{
    tab: PtHomeSubTab;
    nonce: number;
  } | null>(null);
  const [jumpClientId, setJumpClientId] = useState<string | undefined>(undefined);
  const [assessmentJumpNonce, setAssessmentJumpNonce] = useState(0);
  const [mgmtSubTab, setMgmtSubTab] = useState<ManagementSubTab>('finance');
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'FEEDBACK' | 'ASSESSMENT' | 'SCHEDULE'>('all');
  const [ptNotifPerm, setPtNotifPerm] = useState(() => getNotificationPermission());
  const [ptPushAlertsEnabled, setPtPushAlertsEnabled] = useState(() => getPtAlertsPreference());
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const [activeMondayMs, setActiveMondayMs] = useState<number>(() =>
    getMondayOfWeek(new Date()).getTime()
  );
  const [lockedByWhatsApp, setLockedByWhatsApp] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    clientName: string;
    bookings: BookingRecord[];
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);
  const seededUidsRef = useRef<Set<string>>(new Set());

  const showBanner = (msg: string) => {
    setBannerMsg(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBannerMsg(null), 4000);
  };

  const handleFirestoreError = (err: unknown) => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (code === 'resource-exhausted' || /quota|resource-exhausted/i.test(msg)) {
      setQuotaExceeded(true);
      showBanner(
        'Limite diário gratuito da base de dados atingido. Os teus dados estão seguros — renova às 08:00 (Portugal).'
      );
      return;
    }
    if (code === 'permission-denied' && isExternalStudentPortal) {
      safeRemoveStorage(LS_PORTAL_JOINED);
    }
    showBanner(msg || 'Erro ao sincronizar com a base de dados.');
  };

  useEffect(() => {
    void registerNotificationServiceWorker();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Keep student URL & dynamic PWA manifest synced so "Add to Home Screen" always opens Student Portal directly
  useEffect(() => {
    if (!isExternalStudentPortal || account) return;
    safeSetStorage(LS_LAST_MODE, 'STUDENT');
    syncStudentPwaUrlAndManifest(pathInfo.portalPtUid, pathInfo.portalCode, studentId);
    if (studentId && role === 'NONE') {
      setRole('STUDENT');
    }
  }, [isExternalStudentPortal, pathInfo.portalPtUid, pathInfo.portalCode, studentId, role]);

  // Keep PT manifest & last mode synced for real PT accounts
  useEffect(() => {
    if (isExternalStudentPortal) return;
    if (pathInfo.routeType === 'PT' || (authUser && !isPortalAuthAccount && !isAccountSession)) {
      safeSetStorage(LS_LAST_MODE, 'PT');
      syncPtPwaManifest();
    }
  }, [isExternalStudentPortal, pathInfo.routeType, authUser, isPortalAuthAccount, isAccountSession]);

  // Never trap an orphan @portal.newshape.local student session inside the PT login/approval flow
  useEffect(() => {
    if (authReady && isPortalAuthAccount && !hasStudentInviteParams && pathInfo.routeType !== 'PT') {
      signOut(auth).catch(() => {});
    }
  }, [authReady, isPortalAuthAccount, hasStudentInviteParams, pathInfo.routeType]);

  useEffect(() => {
    if (authReady && isAccountSession) signOut(auth).catch(() => {});
  }, [authReady, isAccountSession]);

  // Automatic portal session & studio join when opening a Student Link (/aluno?pt=...&code=...)
  useEffect(() => {
    if (!authReady || !isExternalStudentPortal || account || isAccountSession) return;
    let cancelled = false;

    const connectPortal = async () => {
      setPortalJoinState('joining');
      setPortalJoinError(null);
      try {
        let user = auth.currentUser;
        if (!user) {
          let cred: { email: string; password: string } | null = null;
          try {
            const raw = safeGetStorage(LS_PORTAL_CRED);
            if (raw) cred = JSON.parse(raw) as { email: string; password: string };
          } catch {
            cred = null;
          }
          if (!cred?.email || !cred?.password) {
            cred = generatePortalCredential();
            safeSetStorage(LS_PORTAL_CRED, JSON.stringify(cred));
          }
          try {
            const res = await signInWithEmailAndPassword(auth, cred.email, cred.password);
            user = res.user;
          } catch (err) {
            const code =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : '';
            if (
              code === 'auth/user-not-found' ||
              code === 'auth/invalid-credential' ||
              code === 'auth/wrong-password' ||
              code === 'auth/user-disabled' ||
              code === 'auth/invalid-email'
            ) {
              try {
                const res = await createUserWithEmailAndPassword(auth, cred.email, cred.password);
                user = res.user;
              } catch (createErr) {
                const createCode =
                  typeof createErr === 'object' && createErr !== null && 'code' in createErr
                    ? String((createErr as { code?: unknown }).code)
                    : '';
                if (
                  createCode === 'auth/email-already-in-use' ||
                  createCode === 'auth/invalid-email'
                ) {
                  cred = generatePortalCredential();
                  safeSetStorage(LS_PORTAL_CRED, JSON.stringify(cred));
                  const res = await createUserWithEmailAndPassword(auth, cred.email, cred.password);
                  user = res.user;
                } else {
                  throw createErr;
                }
              }
            } else {
              throw err;
            }
          }
        }

        if (user && user.uid !== pathInfo.portalPtUid) {
          const joinKey = `${pathInfo.portalPtUid}:${pathInfo.portalCode}:${user.uid}`;
          if (safeGetStorage(LS_PORTAL_JOINED) !== joinKey) {
            await repo.joinStudioPortal(pathInfo.portalPtUid, pathInfo.portalCode, user.uid);
            safeSetStorage(LS_PORTAL_JOINED, joinKey);
          }
        }
        if (await sharedAccessClosed(pathInfo.portalPtUid)) {
          window.location.replace(`/aluno/entrar?pt=${encodeURIComponent(pathInfo.portalPtUid)}`);
          return;
        }
        if (!cancelled) {
          setPortalJoinState('joined');
        }
      } catch (err) {
        if (!cancelled) {
          setPortalJoinState('error');
          setPortalJoinError(mapFirebaseAuthError(err));
        }
      }
    };

    connectPortal();
    return () => {
      cancelled = true;
    };
  }, [authReady, isExternalStudentPortal, pathInfo.portalPtUid, pathInfo.portalCode, isAccountSession]);

  const studioUid = useMemo(() => {
    if (isExternalStudentPortal) {
      return portalJoinState === 'joined' ? pathInfo.portalPtUid : '';
    }
    return isAccountSession ? '' : authUser?.uid || '';
  }, [isExternalStudentPortal, portalJoinState, pathInfo.portalPtUid, authUser?.uid, isAccountSession]);

  const isStudioOwner = Boolean(authUser && studioUid && authUser.uid === studioUid);

  // Sync student clientId on portal_members when launching directly into a saved/URL ?cid= student account
  useEffect(() => {
    if (
      !isExternalStudentPortal ||
      portalJoinState !== 'joined' ||
      !studioUid ||
      !authUser ||
      isStudioOwner ||
      !studentId
    ) {
      return;
    }
    repo.updatePortalMemberClientId(studioUid, authUser.uid, studentId).catch(() => {});
  }, [isExternalStudentPortal, portalJoinState, studioUid, authUser, isStudioOwner, studentId]);

  const isSuperAdmin = useMemo(
    () => !isExternalStudentPortal && isSuperAdminEmail(authUser?.email),
    [isExternalStudentPortal, authUser?.email]
  );

  // Register/sync PT account & approval status (external student portal accounts never touch pt_accounts)
  useEffect(() => {
    if (isExternalStudentPortal || !authUser || isAccountSession) {
      setOwnPtAccount(null);
      setPtAccountReady(true);
      setAllPtAccounts([]);
      return;
    }

    const email = authUser.email || '';
    if (email.endsWith('@portal.newshape.local')) {
      setOwnPtAccount(null);
      setPtAccountReady(true);
      return;
    }

    let cancelled = false;
    setPtAccountReady(false);
    repo
      .ensurePtAccount(authUser.uid, email, authUser.displayName || '')
      .then((acc) => {
        if (!cancelled) {
          setOwnPtAccount(acc);
          setPtAccountReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setPtAccountReady(true);
      });

    const unsubOwn = repo.subscribeOwnPtAccount(
      authUser.uid,
      (acc) => {
        if (!cancelled) {
          setOwnPtAccount(acc);
          setPtAccountReady(true);
        }
      },
      () => {}
    );

    const unsubAll = isSuperAdmin
      ? repo.subscribeAllPtAccounts(
          (list) => {
            if (!cancelled) setAllPtAccounts(list);
          },
          () => {}
        )
      : () => {};

    return () => {
      cancelled = true;
      unsubOwn();
      unsubAll();
    };
  }, [isExternalStudentPortal, authUser, isSuperAdmin, isAccountSession]);

  const isPtApproved = isSuperAdmin || ownPtAccount?.status === 'APPROVED';
  const externalScopedClientId = isExternalStudentPortal ? studentId : null;
  const [pinCheckTick, setPinCheckTick] = useState(0);

  const rawSelectedStudent = studentId ? clients.find((c) => c.id === studentId) || null : null;
  const activeStudent =
    rawSelectedStudent && (isStudioOwner || rawSelectedStudent.active) ? rawSelectedStudent : null;

  const isStudentPinVerified = (c: ClientRecord | null): boolean => {
    if (account || !c || !c.loginPinHash) return true;
    try {
      return localStorage.getItem(`${LS_PIN_OK_PREFIX}${c.id}`) === c.loginPinHash;
    } catch {
      return false;
    }
  };

  const activeStudentPinOk = activeStudent !== null && isStudentPinVerified(activeStudent);

  useEffect(() => {
    if (account || !studioUid || !authUser || isStudioOwner || !activeStudent || !activeStudentPinOk) return;
    repo.updatePortalMemberClientId(studioUid, authUser.uid, activeStudent.id).catch(() => {});
  }, [studioUid, authUser, isStudioOwner, activeStudent, activeStudentPinOk, pinCheckTick]);

  useEffect(() => {
    if (!studioUid) {
      setDataLoaded(false);
      return;
    }
    if (isStudioOwner && !isPtApproved) {
      setDataLoaded(false);
      return;
    }

    if (isStudioOwner && !seededUidsRef.current.has(studioUid)) {
      seededUidsRef.current.add(studioUid);
      repo.ensureSeeded(studioUid, isSuperAdmin).catch((e) => {
        seededUidsRef.current.delete(studioUid);
        handleFirestoreError(e);
      });
    }

    seenNotifIdsRef.current = null;
    setBookingsReady(false);
    const unsub = repo.subscribeStudioData(
      studioUid,
      {
        clients: (list) => {
          setClients(list);
          setDataLoaded(true);
          setQuotaExceeded(false);
        },
        weeks: setWeeks,
        sessions: setSessions,
        bookings: (list) => {
          setBookings(list);
          setBookingsReady(true);
        },
        weekResponses: setWeekResponses,
        fidelizacoes: setFidelizacoes,
        waitlistEntries: setWaitlistEntries,
        studioAnnouncements: setStudioAnnouncements,
        announcementReads: setAnnouncementReads,
        ptNotifications: (list) => {
          setPtNotifications(list);
          if (seenNotifIdsRef.current === null) {
            seenNotifIdsRef.current = new Set(list.map((n) => n.id));
            return;
          }
          const newUnread = list.filter(
            (n) => !n.read && !seenNotifIdsRef.current!.has(n.id)
          );
          list.forEach((n) => seenNotifIdsRef.current!.add(n.id));
          if (newUnread.length > 0 && getPtAlertsPreference()) {
            const first = newUnread[0];
            const title =
              first.type === 'CANCELLED'
                ? 'Treino cancelado · New Shape'
                : first.type === 'UNAVAILABLE'
                ? 'Aluno indisponível · New Shape'
                : first.type === 'ASSESSMENT'
                ? `Nova avaliação física · ${first.clientName}`
                : first.type === 'FEEDBACK'
                ? `Feedback pós-treino · ${first.clientName}`
                : 'Horário alterado · New Shape';
            void dispatchLocalPushNotification(title, first.summary, first.id, '/painel');
          }
        },
        settings: setSettingsState,
        onError: (err) => handleFirestoreError(err),
      },
      {
        includePtNotifications: isStudioOwner,
        scopedClientId: externalScopedClientId,
        minimalAuthOnly: isExternalStudentPortal && !externalScopedClientId,
        includeFullHistory,
      }
    );

    return unsub;
  }, [
    studioUid,
    isStudioOwner,
    isPtApproved,
    isSuperAdmin,
    isExternalStudentPortal,
    externalScopedClientId,
    includeFullHistory,
  ]);

  // Reset one-time secondary bundle caches when studio or logged-in student changes
  useEffect(() => {
    setLoadedBundles({
      training: false,
      assessments: false,
      payments: false,
      templates: false,
      announcements: false,
    });
    bundleGate.activate();
    loadedBundlesRef.current = { training: false, assessments: false, payments: false, templates: false, announcements: false };
    lastBookedSyncSigRef.current = '';
    setDeviceCopy({});
    setExercises([]);
    setWorkoutPlans([]);
    setWorkoutPlanItems([]);
    setWorkoutLoadLogs([]);
    setWorkoutFeedback([]);
    setAssessments([]);
    setPayments([]);
    setTemplates([]);
    if (isExternalStudentPortal) {
      setFidelizacoes([]);
    }
    return () => bundleGate.invalidate();
  }, [studioUid, externalScopedClientId, isExternalStudentPortal, bundleGate]);

  const canFetchSecondary =
    Boolean(studioUid) &&
    (!isStudioOwner || isPtApproved) &&
    !(isExternalStudentPortal && !externalScopedClientId);

  const loadSecondaryBundle = useCallback(
    // 'manual' is the refresh button: only an answer from the server counts.
    async (bundle: repo.SecondaryBundleKey, force: boolean | 'manual' = false) => {
      if (!canFetchSecondary || !studioUid) return;
      if (!force && loadedBundlesRef.current[bundle]) return;
      if (bundle === 'templates' && !isStudioOwner) return;
      if (bundle === 'announcements' && !isStudioOwner) return;
      if (bundle === 'payments' && !externalScopedClientId && !isSuperAdmin) return;

      // A change made while this module loads is fetched once, afterwards.
      if (force && !bundleGate.queueRefresh(bundle)) return;
      const token = bundleGate.begin(bundle);
      if (!token) return;
      const current = () => bundleGate.isCurrent(bundle, token);
      const serverOnly = force === 'manual';
      let failed = false;
      try {
        if (bundle === 'training') {
          const res = await repo.fetchTrainingBundle(studioUid, {
            scopedClientId: externalScopedClientId,
            includeExercises: isStudioOwner,
            checkedPerPlan: Boolean(account),
            fresh: Boolean(force),
            serverOnly,
          });
          if (!current()) return;
          setDeviceCopy((prev) => ({ ...prev, training: res.fetchedAt }));
          setExercises(res.exercises);
          setWorkoutPlans(res.workoutPlans);
          setWorkoutPlanItems(res.workoutPlanItems);
          setWorkoutLoadLogs(res.workoutLoadLogs);
          setWorkoutFeedback(res.workoutFeedback);
        } else if (bundle === 'assessments') {
          const res = await repo.fetchAssessmentsBundle(studioUid, externalScopedClientId, Boolean(force), serverOnly);
          if (!current()) return;
          setDeviceCopy((prev) => ({ ...prev, assessments: res.fetchedAt }));
          setAssessments(res.assessments);
        } else if (bundle === 'payments') {
          if (externalScopedClientId) {
            const res = await repo.fetchStudentFinanceBundle(studioUid, externalScopedClientId);
            if (!current()) return;
            setPayments(res.payments);
            setFidelizacoes(res.fidelizacoes);
          } else if (isSuperAdmin) {
            const list = await repo.fetchPaymentsBundle(studioUid, null);
            if (!current()) return;
            setPayments(list);
          }
        } else if (bundle === 'templates') {
          const list = await repo.fetchTemplatesOnce(studioUid);
          if (!current()) return;
          setTemplates(list);
        } else if (bundle === 'announcements') {
          const res = await repo.fetchPtAnnouncementsBundle(studioUid);
          if (!current()) return;
          setStudioAnnouncements(res.studioAnnouncements);
          setAnnouncementReads(res.announcementReads);
        }
        setLoadedBundles((prev) => (prev[bundle] ? prev : { ...prev, [bundle]: true }));
      } catch (err) {
        failed = true;
        // The refresh button reports its own failure and keeps what is on screen.
        if (current() && !serverOnly) handleFirestoreError(err);
      } finally {
        if (bundleGate.finish(bundle, token)) void loadSecondaryBundle(bundle, true);
      }
      return !failed;
    },
    [canFetchSecondary, studioUid, externalScopedClientId, isStudioOwner, isSuperAdmin, bundleGate]
  );

  const applySecondaryBundlePatch = useCallback(
    (bundle: repo.SecondaryBundleKey, patch: repo.SecondaryBundlePatch) => {
      if (bundle === 'training') {
        setExercises((prev) => applyExercisesPatch(prev, patch));
        setWorkoutPlans((prev) => applyWorkoutPlansPatch(prev, patch));
        setWorkoutPlanItems((prev) => applyWorkoutPlanItemsPatch(prev, patch));
        setWorkoutLoadLogs((prev) => applyWorkoutLoadLogsPatch(prev, patch));
        setWorkoutFeedback((prev) => applyFeedbackPatch(prev, patch));
      } else if (bundle === 'assessments') {
        setAssessments((prev) => applyAssessmentsPatch(prev, patch));
      } else if (bundle === 'templates') {
        setTemplates((prev) => {
          const patched = applyTemplatesPatch(prev, patch);
          if (
            patch.kind === 'templateUpdateBody' &&
            !prev.some((t) => t.templateKey === patch.templateKey)
          ) {
            const base = mergeMessageTemplates(prev, '');
            return applyTemplatesPatch(base, patch);
          }
          return patched;
        });
      } else if (bundle === 'payments') {
        setPayments((prev) => applyPaymentsPatch(prev, patch));
      }
    },
    []
  );

  // Auto-refresh a one-time secondary bundle right after local writes mutate its collections
  useEffect(() => {
    return repo.onSecondaryBundleDirty((bundle) => {
      if (loadedBundlesRef.current[bundle]) {
        void loadSecondaryBundle(bundle, true);
      }
    });
  }, [loadSecondaryBundle]);

  // A student's new feedback or assessment is newer than the copy on this device.
  useEffect(() => {
    const kinds = [
      ['training', 'FEEDBACK'],
      ['assessments', 'ASSESSMENT'],
    ] as const;
    for (const [bundle, type] of kinds) {
      const copiedAt = deviceCopy[bundle];
      // Two minutes of slack for the clock of the student's phone.
      if (copiedAt && newestEvent(ptNotifications, type) > copiedAt - 120_000) {
        setDeviceCopy((prev) => ({ ...prev, [bundle]: null }));
        void loadSecondaryBundle(bundle, true);
      }
    }
  }, [ptNotifications, deviceCopy, loadSecondaryBundle]);

  // Apply server-confirmed single/bounded mutations directly in memory (0 extra Firestore reads)
  useEffect(() => {
    return repo.onSecondaryBundlePatch((bundle, patch) => {
      if (bundleGate.has(bundle)) {
        void loadSecondaryBundle(bundle, true);
        return;
      }
      if (!loadedBundlesRef.current[bundle]) return;
      applySecondaryBundlePatch(bundle, patch);
    });
  }, [loadSecondaryBundle, applySecondaryBundlePatch]);

  // One-time load of PT message templates (only ~5 docs, no permanent realtime listener)
  useEffect(() => {
    if (canFetchSecondary && isStudioOwner) {
      void loadSecondaryBundle('templates');
    }
  }, [canFetchSecondary, isStudioOwner, loadSecondaryBundle]);

  // Lazy one-time fetch triggers when user visits secondary tabs
  useEffect(() => {
    if (!canFetchSecondary) return;
    if (
      (role === 'PT' && (ptTab === 'training' || ptTab === 'assessment')) ||
      (role === 'STUDENT' && (studentTab === 'treino' || studentTab === 'avaliacao'))
    ) {
      void loadSecondaryBundle('training');
    }
    if (
      (role === 'PT' && ptTab === 'assessment') ||
      (role === 'STUDENT' && studentTab === 'avaliacao')
    ) {
      void loadSecondaryBundle('assessments');
    }
    if (
      (role === 'PT' && isSuperAdmin && (ptTab === 'management' || ptTab === 'clients')) ||
      (role === 'STUDENT' &&
        studentTab === 'agenda' &&
        (Boolean(externalScopedClientId) || isSuperAdmin))
    ) {
      void loadSecondaryBundle('payments');
    }
    if (isStudioOwner && role === 'PT' && ptTab === 'management') {
      void loadSecondaryBundle('announcements');
    }
  }, [
    canFetchSecondary,
    role,
    ptTab,
    studentTab,
    externalScopedClientId,
    isStudioOwner,
    isSuperAdmin,
    loadSecondaryBundle,
  ]);

  const [refreshing, setRefreshing] = useState(false);
  // Reads again what is already open. Bookings, clients and settings are live.
  const refreshData = async () => {
    const offline = 'Não foi possível atualizar. Verifica a ligação; os dados no ecrã são os anteriores.';
    if (!navigator.onLine) {
      showBanner(offline);
      return;
    }
    setRefreshing(true);
    const open = (Object.keys(loadedBundlesRef.current) as repo.SecondaryBundleKey[]).filter(
      (bundle) => loadedBundlesRef.current[bundle]
    );
    const results = await Promise.all(open.map((bundle) => loadSecondaryBundle(bundle, 'manual')));
    setRefreshing(false);
    showBanner(results.includes(false) ? offline : 'Dados atualizados.');
  };

  const canRefresh =
    loadedBundles.training || loadedBundles.assessments || loadedBundles.payments || loadedBundles.announcements;

  // When the training data or assessments on screen came from the copy on the device.
  const copiedAt = Math.min(deviceCopy.training ?? Infinity, deviceCopy.assessments ?? Infinity);
  const copyTime = Number.isFinite(copiedAt)
    ? new Date(copiedAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
    : '';

  // The student list needs none of the training data: a record does.
  const loadStudentRecord = useCallback(() => {
    void loadSecondaryBundle('training');
    void loadSecondaryBundle('assessments');
  }, [loadSecondaryBundle]);

  // Repair the places taken in upcoming classes. The downloaded bookings only
  // flag a class; the server is asked before anything is written.
  useEffect(() => {
    if (!studioUid || !isStudioOwner || !isPtApproved || !dataLoaded || !bookingsReady || isExternalStudentPortal) {
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const candidates = occupancyCandidates(sessions, bookings, today.getTime());
    if (candidates.length === 0) {
      lastBookedSyncSigRef.current = '';
      return;
    }
    const sig = JSON.stringify([studioUid, candidates]);
    if (sig === lastBookedSyncSigRef.current) return;
    const timer = window.setTimeout(() => {
      lastBookedSyncSigRef.current = sig;
      void repo.syncSessionBookedCounts(studioUid, candidates).catch(() => {
        lastBookedSyncSigRef.current = '';
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [studioUid, isStudioOwner, isPtApproved, dataLoaded, bookingsReady, isExternalStudentPortal, sessions, bookings]);

  // Automatically initialize the 30-day birth date reminder window once when PT/Admin loads
  useEffect(() => {
    if (!studioUid || !isStudioOwner || !isPtApproved || !settingsState) return;
    if ((settingsState.birthDateReminderUntilMillis ?? 0) > 0) return;
    if (birthDateWindowInitRef.current.has(studioUid)) return;
    birthDateWindowInitRef.current.add(studioUid);
    void repo.setBirthDateReminderWindow(studioUid, 30).catch(() => {
      birthDateWindowInitRef.current.delete(studioUid);
    });
  }, [studioUid, isStudioOwner, isPtApproved, settingsState]);

  const effectiveSettings: StudioSettingsRecord = useMemo(
    () =>
      settingsState || {
        id: 'studio',
        userId: studioUid,
        clientsCanEdit: true,
        cutoffHours: 0,
        cutoffMinutes: 15,
        reminderLeadMinutes: 60,
        whatsappWebMode: false,
        siteBaseUrl: window.location.origin || DEFAULT_WEB_BASE_URL,
        studentPortalCode: pathInfo.portalCode || '',
        seeded: true,
      },
    [settingsState, studioUid, pathInfo.portalCode]
  );

  const effectiveTemplates: MessageTemplateRecord[] = useMemo(
    () => mergeMessageTemplates(templates, studioUid),
    [templates, studioUid]
  );

  const activeWeekKey = useMemo(
    () => formatWeekKey(new Date(activeMondayMs)),
    [activeMondayMs]
  );

  const activeWeek: TrainingWeekRecord | null = useMemo(() => {
    const targetDate = new Date(activeMondayMs);
    return (
      weeks.find((w) => isWeekContainingDate(w, targetDate)) ||
      pickDefaultWeekForDate(weeks, targetDate)
    );
  }, [weeks, activeMondayMs]);

  useEffect(() => {
    if (!isStudioOwner || !studioUid || !dataLoaded) return;
    const targetDate = new Date(activeMondayMs);
    if (!weeks.some((w) => isWeekContainingDate(w, targetDate))) {
      repo.ensureWeekExists(studioUid, activeMondayMs).catch(() => {});
    }
  }, [isStudioOwner, studioUid, dataLoaded, activeWeekKey, activeMondayMs, weeks]);

  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const pendingQueue: PendingConfirmationCard[] = useMemo(() => {
    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const weekMap = new Map(weeks.map((w) => [w.weekKey, w]));
    const sessionMap = new Map(sessions.map((s) => [s.id, s]));

    const pendingBookings = bookings.filter(
      (b) => b.status === 'PENDING' || b.status === 'ALTERED' || b.status === 'CANCELLED'
    );

    const grouped = new Map<string, BookingRecord[]>();
    pendingBookings.forEach((b) => {
      const k = `${b.clientId}__${b.weekKey}`;
      const arr = grouped.get(k) || [];
      arr.push(b);
      grouped.set(k, arr);
    });

    const cards: PendingConfirmationCard[] = [];
    grouped.forEach((list) => {
      const first = list[0];
      const client = clientMap.get(first.clientId);
      const week = weekMap.get(first.weekKey);
      if (!client || !week) return;
      const items: BookingWithSession[] = list
        .map((b) => {
          const s = sessionMap.get(b.sessionId);
          if (!s) return null;
          if (s.startMillis > 0 && s.startMillis <= nowTick) return null;
          return { booking: b, session: s };
        })
        .filter((x): x is BookingWithSession => x !== null)
        .sort((a, b) => a.session.startMillis - b.session.startMillis);
      if (items.length === 0) return;

      const activeBookings = items.map((i) => i.booking);
      const minReq = Math.min(...activeBookings.map((b) => b.requestedAtMillis));
      const isCancelledAll = activeBookings.every((b) => b.status === 'CANCELLED');
      cards.push({
        client,
        week,
        items,
        requestedAtMillis: minReq,
        isCancelledAll,
        isAltered: !isCancelledAll && activeBookings.some((b) => b.status === 'ALTERED'),
      });
    });

    return cards.sort((a, b) => a.requestedAtMillis - b.requestedAtMillis);
  }, [bookings, clients, weeks, sessions, nowTick]);

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      if (pathInfo.routeType === 'PT') setRole('PT');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailSignUp = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      setRole('PT');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthInfo(`Enviámos um e-mail de recuperação para ${email}. Verifica a caixa de entrada e o spam.`);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      await signInWithPopup(auth, googleProvider);
      if (pathInfo.routeType === 'PT') setRole('PT');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    localStorage.removeItem('newshape_student_id');
    setStudentId(null);
    setRole('NONE');
    if (account) {
      await signOut(auth);
      window.location.reload();
      return;
    }
    if (isExternalStudentPortal) {
      syncStudentPwaUrlAndManifest(pathInfo.portalPtUid, pathInfo.portalCode, null);
    } else {
      await signOut(auth);
    }
  };

  const handleConfirmCard = async (card: PendingConfirmationCard) => {
    if (!studioUid) return;
    const snapshots = card.items.map((i) => ({ ...i.booking }));
    const sessionsById = new Map(sessions.map((s) => [s.id, s]));
    await repo.confirmClientBookings(studioUid, snapshots, sessionsById);
    setUndoSnapshot({ clientName: card.client.name, bookings: snapshots });
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoSnapshot(null), 10000);
  };

  const handleUndoConfirmation = async () => {
    if (!studioUid || !undoSnapshot) return;
    const sessionsById = new Map(sessions.map((s) => [s.id, s]));
    await repo.restoreBookings(studioUid, undoSnapshot.bookings, sessionsById);
    setUndoSnapshot(null);
    showBanner('Confirmação desfeita.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#121214] flex items-center justify-center text-sm text-[#A1A1AA]">
        A carregar New Shape...
      </div>
    );
  }

  if (account && !accountReady) {
    return (
      <Suspense fallback={<SectionLoadingFallback fullScreen />}>
        <StudentAccountGate
          entry={account}
          onSession={({ clientId }) => {
            setStudentId(clientId);
            setRole('STUDENT');
            setPortalJoinState('joined');
            setAccountReady(true);
          }}
        />
      </Suspense>
    );
  }
  // The only screen an account can be on is its own: no phone lookup, no PIN.
  if (account && !activeStudent) {
    return (
      <div className="min-h-screen bg-[#121214] flex flex-col items-center justify-center gap-3 text-sm text-[#A1A1AA]">
        A carregar os teus dados...
        <button type="button" onClick={handleSignOut} className="text-xs text-[#EAB308] hover:underline">
          Terminar sessão
        </button>
      </div>
    );
  }

  // Student Link connecting state
  if (isExternalStudentPortal && portalJoinState !== 'joined') {
    if (portalJoinState === 'error') {
      return (
        <div className="min-h-screen bg-[#121214] px-4 py-10 flex items-center justify-center">
          <div className="w-full max-w-md space-y-5">
            <NewShapeLogo />
            <BrandCard highlight>
              <div className="flex items-start gap-2.5 text-[#FCA5A5]">
                <AlertCircle className="h-5 w-5 shrink-0 text-[#EF4444] mt-0.5" />
                <div className="space-y-1.5 text-sm">
                  <p className="font-bold text-[#F4F4F5]">Não foi possível abrir o Portal do Aluno</p>
                  <p className="text-xs leading-relaxed text-[#FCA5A5]">
                    {portalJoinError ||
                      'O link pode estar desatualizado ou inválido. Pede ao teu Personal Trainer o Link do Aluno atualizado.'}
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <GoldButton fullWidth onClick={() => window.location.reload()}>
                  Tentar novamente
                </GoldButton>
                <SecondaryButton
                  fullWidth
                  onClick={async () => {
                    safeRemoveStorage(LS_PORTAL_CRED);
                    safeRemoveStorage(LS_PORTAL_JOINED);
                    safeRemoveStorage('newshape_student_id');
                    try {
                      await signOut(auth);
                    } catch {
                      // ignore signOut errors
                    }
                    window.location.reload();
                  }}
                >
                  Limpar sessão e tentar de novo
                </SecondaryButton>
              </div>
            </BrandCard>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#121214] flex items-center justify-center text-sm text-[#A1A1AA]">
        A ligar ao teu estúdio New Shape...
      </div>
    );
  }

  // Bare /aluno or /s/... without ?pt=...&code=... and no PT login
  if (isStudentRoute && !hasStudentInviteParams && !authUser) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#1A1811] via-[#121214] to-[#121214] px-4 py-10 flex items-center justify-center">
        <div className="w-full max-w-md space-y-5">
          <div className="h-1.5 w-24 rounded-full bg-[#EAB308]" />
          <NewShapeLogo />
          <BrandCard highlight>
            <h1 className="text-xl font-bold text-[#F4F4F5]">Link do Estúdio necessário</h1>
            <p className="mt-2 text-sm text-[#A1A1AA]">
              Para entrares como aluno, abre o link personalizado enviado pelo teu Personal Trainer
              (contém o código do estúdio).
            </p>
            <div className="mt-4">
              <GoldButton
                fullWidth
                onClick={() => {
                  window.location.href = '/painel';
                }}
              >
                <Dumbbell className="h-4 w-4" />
                Sou Personal Trainer · Ir para Login PT
              </GoldButton>
            </div>
          </BrandCard>
        </div>
      </div>
    );
  }

  // PT login screen (Email + Password, no Google required)
  if (!isExternalStudentPortal && !authUser) {
    return (
      <PtEmailSignInScreen
        loading={authBusy}
        error={authError}
        info={authInfo}
        isPtRoute={pathInfo.routeType === 'PT'}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onResetPassword={handleResetPassword}
        onGoogleSignIn={handleGoogleSignIn}
      />
    );
  }

  // PT Registration Approval Gate (non-admin PTs must be approved by pafm77pedrinho77@gmail.com)
  if (!isExternalStudentPortal && authUser && (isPortalAuthAccount || isAccountSession)) {
    return (
      <div className="min-h-screen bg-[#121214] flex items-center justify-center text-sm text-[#A1A1AA]">
        A preparar acesso...
      </div>
    );
  }

  if (!isExternalStudentPortal && authUser && !isSuperAdmin) {
    if (!ptAccountReady) {
      return (
        <div className="min-h-screen bg-[#121214] flex items-center justify-center text-sm text-[#A1A1AA]">
          A verificar estado da conta PT...
        </div>
      );
    }
    const ptStatus = ownPtAccount?.status || 'PENDING';
    if (ptStatus !== 'APPROVED') {
      const isRejected = ptStatus === 'REJECTED';
      return (
        <div className="min-h-screen bg-gradient-to-b from-[#1A1811] via-[#121214] to-[#121214] px-4 py-10 flex items-center justify-center">
          <div className="w-full max-w-md space-y-5">
            <div className="h-1.5 w-24 rounded-full bg-[#EAB308]" />
            <NewShapeLogo />
            <BrandCard highlight>
              <div className="flex items-start gap-3">
                {isRejected ? (
                  <AlertCircle className="h-6 w-6 shrink-0 text-[#EF4444] mt-0.5" />
                ) : (
                  <Clock className="h-6 w-6 shrink-0 text-[#FACC15] mt-0.5" />
                )}
                <div className="space-y-2">
                  <StatusPill tone={isRejected ? 'red' : 'amber'}>
                    {isRejected ? 'Acesso recusado' : 'A aguardar confirmação'}
                  </StatusPill>
                  <h1 className="text-lg font-bold text-[#F4F4F5]">
                    {isRejected
                      ? 'Registo não autorizado'
                      : 'Registo PT enviado para confirmação'}
                  </h1>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    {isRejected ? (
                      <>
                        O administrador da aplicação New Shape recusou ou revogou o acesso da conta{' '}
                        <strong className="text-[#F4F4F5]">{authUser.email}</strong>. Contacta o
                        administrador se precisares de ajuda.
                      </>
                    ) : (
                      <>
                        A tua conta{' '}
                        <strong className="text-[#F4F4F5]">{authUser.email}</strong> foi registada
                        com sucesso e aguarda confirmação do administrador (
                        <span className="text-[#FACC15]">{SUPER_ADMIN_EMAIL}</span>). Assim que for
                        aprovada, este ecrã desbloqueia automaticamente.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex justify-end">
                <SecondaryButton fullWidth onClick={handleSignOut}>
                  <LogOut className="h-4 w-4" />
                  Terminar sessão
                </SecondaryButton>
              </div>
            </BrandCard>
          </div>
        </div>
      );
    }
  }

  const lockedStudentOnly = isExternalStudentPortal;

  const markStudentPinVerified = (cid: string, pinHash?: string) => {
    try {
      if (pinHash) {
        localStorage.setItem(`${LS_PIN_OK_PREFIX}${cid}`, pinHash);
      } else {
        localStorage.removeItem(`${LS_PIN_OK_PREFIX}${cid}`);
      }
    } catch {
      // ignore storage errors
    }
    setPinCheckTick((n) => n + 1);
  };

  const handleSetStudentPin = async (cid: string, loginPinHash: string) => {
    const target = clients.find((c) => c.id === cid) || null;
    if (target?.loginPinHash && !isStudentPinVerified(target)) {
      throw new Error('Verifica primeiro o teu PIN atual.');
    }
    if (authUser && !isStudioOwner) {
      await repo.updatePortalMemberClientId(studioUid, authUser.uid, cid);
    }
    await repo.updateClientPinHash(studioUid, cid, loginPinHash);
    markStudentPinVerified(cid, loginPinHash || undefined);
  };

  const handleEnterStudent = (cid: string, verifiedPinHash?: string) => {
    const target = clients.find((c) => c.id === cid) || null;
    const pinHash = verifiedPinHash || target?.loginPinHash;
    if (pinHash) {
      markStudentPinVerified(cid, pinHash);
    }
    localStorage.setItem('newshape_student_id', cid);
    setStudentId(cid);
    setRole('STUDENT');
    if (authUser && !isStudioOwner) {
      repo.updatePortalMemberClientId(studioUid, authUser.uid, cid).catch(() => {});
    }
  };

  const needsStudentPinChallenge =
    role === 'STUDENT' && activeStudent !== null && !isStudentPinVerified(activeStudent);

  if (
    lockedStudentOnly &&
    (role !== 'STUDENT' || !activeStudent || needsStudentPinChallenge)
  ) {
    if (!dataLoaded) {
      return (
        <div className="min-h-screen bg-[#121214] flex items-center justify-center text-sm text-[#A1A1AA]">
          A carregar dados do estúdio...
        </div>
      );
    }

    return (
      <AuthRoleScreen
        clients={clients}
        userEmail={authUser?.email || ''}
        initialRoleTab="STUDENT"
        lockedStudentOnly
        weekSlugLabel={pathInfo.weekSlug}
        initialPendingPinClientId={needsStudentPinChallenge && activeStudent ? activeStudent.id : null}
        onSignOut={handleSignOut}
        onEnterPt={() => setRole('PT')}
        onEnterStudent={handleEnterStudent}
        onSetStudentPin={handleSetStudentPin}
        onLookupStudentByPhone={async (cleanPhone) => {
          const found = await repo.findClientByPhone(studioUid, cleanPhone);
          if (found) {
            setClients((prev) => (prev.some((c) => c.id === found.id) ? prev : [...prev, found]));
          }
          return found;
        }}
        onRegisterNewStudent={async (fullName, cleanPhone, rgpdConsentNote, loginPinHash) => {
          let newId: string;
          try {
            newId = await repo.addClient(studioUid, {
              name: fullName,
              phone: cleanPhone,
              notes: rgpdConsentNote,
              newClient: true,
              loginPinHash,
            });
          } catch (err) {
            const errCode =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : '';
            const isPermErr =
              errCode === 'permission-denied' ||
              (err instanceof Error && /permission/i.test(err.message));
            const currentUser = auth.currentUser;
            if (
              isPermErr &&
              currentUser &&
              pathInfo.portalPtUid &&
              pathInfo.portalCode &&
              currentUser.uid !== pathInfo.portalPtUid
            ) {
              await repo.joinStudioPortal(
                pathInfo.portalPtUid,
                pathInfo.portalCode,
                currentUser.uid
              );
              newId = await repo.addClient(studioUid, {
                name: fullName,
                phone: cleanPhone,
                notes: rgpdConsentNote,
                newClient: true,
                loginPinHash,
              });
            } else {
              throw err;
            }
          }
          if (loginPinHash) {
            markStudentPinVerified(newId, loginPinHash);
          }
          localStorage.setItem('newshape_student_id', newId);
          setStudentId(newId);
          setRole('STUDENT');
          if (authUser && !isStudioOwner) {
            repo.updatePortalMemberClientId(studioUid, authUser.uid, newId).catch(() => {});
          }
          showBanner(
            loginPinHash
              ? 'Conta criada com PIN e consentimento RGPD! Bem-vindo ao New Shape.'
              : 'Conta criada com consentimento RGPD! Bem-vindo ao New Shape.'
          );
        }}
      />
    );
  }

  if (
    role === 'NONE' ||
    (role === 'STUDENT' && !activeStudent && dataLoaded) ||
    needsStudentPinChallenge
  ) {
    return (
      <AuthRoleScreen
        clients={clients}
        userEmail={authUser?.email || ''}
        initialRoleTab={isStudentRoute || needsStudentPinChallenge ? 'STUDENT' : 'PT'}
        weekSlugLabel={pathInfo.weekSlug}
        initialPendingPinClientId={needsStudentPinChallenge && activeStudent ? activeStudent.id : null}
        onSignOut={handleSignOut}
        onEnterPt={() => setRole('PT')}
        onEnterStudent={handleEnterStudent}
        onSetStudentPin={handleSetStudentPin}
        onRegisterNewStudent={async (fullName, cleanPhone, rgpdConsentNote, loginPinHash) => {
          const newId = await repo.addClient(studioUid, {
            name: fullName,
            phone: cleanPhone,
            notes: rgpdConsentNote,
            newClient: true,
            loginPinHash,
          });
          if (loginPinHash) {
            markStudentPinVerified(newId, loginPinHash);
          }
          localStorage.setItem('newshape_student_id', newId);
          setStudentId(newId);
          setRole('STUDENT');
          showBanner(
            loginPinHash
              ? 'Conta criada com PIN e consentimento RGPD! Bem-vindo ao New Shape.'
              : 'Conta criada com consentimento RGPD! Bem-vindo ao New Shape.'
          );
        }}
      />
    );
  }

  if (role === 'STUDENT' && activeStudent) {
    return (
      <>
        <Suspense fallback={<SectionLoadingFallback fullScreen />}>
          <StudentPortal
          uid={studioUid}
          client={activeStudent}
          weeks={weeks}
          sessions={sessions}
          bookings={bookings}
          waitlistEntries={waitlistEntries}
          weekResponses={weekResponses}
          payments={payments}
          fidelizacoes={fidelizacoes}
          workoutPlans={workoutPlans}
          workoutPlanItems={workoutPlanItems}
          workoutLoadLogs={workoutLoadLogs}
          assessments={assessments}
          studioAnnouncements={studioAnnouncements}
          announcementReads={announcementReads}
          workoutFeedback={workoutFeedback}
          settings={effectiveSettings}
          initialWeekSlug={pathInfo.weekSlug}
          showInstallPrompt={isExternalStudentPortal}
          onUpdateStudentPin={(hash) => handleSetStudentPin(activeStudent.id, hash)}
          accountSection={account ? <StudentAccountSection studio={account.studio} /> : undefined}
          onSwitchStudent={() => {
            localStorage.removeItem('newshape_student_id');
            setStudentId(null);
            setRole('NONE');
            if (isExternalStudentPortal) {
              syncStudentPwaUrlAndManifest(pathInfo.portalPtUid, pathInfo.portalCode, null);
            }
          }}
          onSwitchToPt={lockedStudentOnly ? undefined : () => setRole('PT')}
          onSignOut={handleSignOut}
          onBanner={showBanner}
          onTabChange={setStudentTab}
          paymentsLoaded={loadedBundles.payments || (!externalScopedClientId && !isSuperAdmin)}
          onRefreshTab={(currentTab) => {
            if (currentTab === 'treino') {
              void loadSecondaryBundle('training', true);
              showBanner('Plano de treino atualizado.');
            } else if (currentTab === 'avaliacao') {
              void loadSecondaryBundle('assessments', true);
              void loadSecondaryBundle('training', true);
              showBanner('Avaliações atualizadas.');
            }
          }}
        />
        </Suspense>
        <ScrollToTopButton />
        {bannerMsg && <FloatingToast message={bannerMsg} />}
      </>
    );
  }

  const unreadNotifCount = ptNotifications.filter((n) => !n.read).length;
  const pendingPtCount = isSuperAdmin
    ? allPtAccounts.filter((a) => !a.isAdmin && a.status === 'PENDING').length
    : 0;

  const navItems: {
    id: PtMainTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'home',
      label: 'Início',
      icon: <Home className="h-4 w-4" />,
      badge: pendingQueue.length + unreadNotifCount,
    },
    { id: 'clients', label: 'Alunos', icon: <Users className="h-4 w-4" /> },
    { id: 'training', label: 'Treino', icon: <Dumbbell className="h-4 w-4" /> },
    { id: 'assessment', label: 'Avaliação', icon: <Scale className="h-4 w-4" /> },
    {
      id: 'management',
      label: 'Gestão',
      icon: <Briefcase className="h-4 w-4" />,
      badge: pendingPtCount > 0 ? pendingPtCount : undefined,
    },
  ];

  const ptTabMeta: Record<PtMainTab, { title: string; subtitle: string }> = {
    home: { title: 'Painel do Treinador', subtitle: 'Resumo operacional, confirmações e alertas do dia' },
    clients: { title: 'Alunos', subtitle: 'Diretório centralizado e ficha individual lado a lado' },
    training: { title: 'Treino', subtitle: 'Editor de planos, modelos, marcações e biblioteca' },
    assessment: { title: 'Avaliação Física', subtitle: 'Composição corporal, evolução de cargas e relatórios' },
    management: { title: 'Gestão do Estúdio', subtitle: 'Finanças, fidelizações, assiduidade, equipa e avisos' },
  };
  const activePtMeta = ptTabMeta[ptTab];
  const todayHeaderLabel = new Date().toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="min-h-screen bg-[#121214] text-[#F4F4F5] pb-28 md:pb-0 md:flex">
      {/* Tablet & Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 z-30 border-r border-[#323238] bg-[#18181B] transition-[width] duration-200 ${
          sidebarCollapsed ? 'md:w-[76px] p-3' : 'md:w-56 lg:w-64 p-4'
        }`}
      >
        <div className={`mb-5 flex ${sidebarCollapsed ? 'flex-col items-center gap-2' : 'items-start justify-between gap-2'}`}>
          <div className="min-w-0">
            {sidebarCollapsed ? (
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#EAB308]/50 bg-[#3D3314] text-sm font-black tracking-tight text-[#FACC15]"
                title="New Shape"
              >
                NS
              </div>
            ) : (
              <>
                <NewShapeLogo compact />
                <p className="mt-2 truncate text-xs text-[#A1A1AA]">{authUser?.email}</p>
                {isSuperAdmin && (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#EAB308]/50 bg-[#3D3314] px-2 py-0.5 text-[10px] font-bold text-[#FACC15]">
                    <ShieldCheck className="h-3 w-3" />
                    Administrador
                  </span>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            className="shrink-0 rounded-lg border border-[#323238] bg-[#242429] p-1.5 text-[#A1A1AA] transition hover:border-[#EAB308] hover:text-[#FACC15]"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav aria-label="Menu lateral do estúdio" className="flex-1 space-y-1">
          {navItems.map((item) => {
            const isActive = ptTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPtTab(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex w-full items-center rounded-xl py-2.5 text-sm font-bold transition ${
                  sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                } ${
                  isActive
                    ? 'bg-[#EAB308] text-[#121214] shadow-[0_6px_18px_rgba(234,179,8,0.22)]'
                    : 'text-[#A1A1AA] hover:bg-[#242429] hover:text-white'
                }`}
              >
                <span className={`flex items-center ${sidebarCollapsed ? '' : 'gap-2.5'}`}>
                  {item.icon}
                  <span className={sidebarCollapsed ? 'sr-only' : ''}>{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`rounded-full font-extrabold ${
                      sidebarCollapsed
                        ? 'absolute -right-0.5 -top-0.5 px-1 text-[9px] leading-4'
                        : 'px-2 py-0.5 text-[11px]'
                    } ${
                      isActive
                        ? 'bg-[#121214] text-[#FACC15]'
                        : 'bg-[#EAB308] text-[#121214]'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 space-y-2 border-t border-[#323238] pt-4">
          <button
            type="button"
            title={sidebarCollapsed ? 'Notificações' : undefined}
            onClick={() => {
              setPtNotifPerm(getNotificationPermission());
              setPtPushAlertsEnabled(getPtAlertsPreference());
              setShowNotifModal(true);
            }}
            className={`relative flex w-full items-center rounded-xl border border-[#323238] bg-[#242429] py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308] ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
            }`}
          >
            <span className={`flex items-center ${sidebarCollapsed ? '' : 'gap-2'}`}>
              <Bell className="h-4 w-4 text-[#EAB308]" />
              <span className={sidebarCollapsed ? 'sr-only' : ''}>Notificações</span>
            </span>
            {unreadNotifCount > 0 && (
              <span
                className={`rounded-full bg-[#EF4444] font-extrabold text-white ${
                  sidebarCollapsed
                    ? 'absolute -right-0.5 -top-0.5 px-1 text-[9px] leading-4'
                    : 'px-2 py-0.5 text-[10px]'
                }`}
              >
                {unreadNotifCount}
              </span>
            )}
          </button>
          <button
            type="button"
            title={sidebarCollapsed ? (includeFullHistory ? 'Histórico completo' : 'Modo 4 semanas') : undefined}
            onClick={() => {
              setIncludeFullHistory((v) => !v);
              showBanner(
                includeFullHistory
                  ? 'Modo económico ativo (últimas 4 semanas).'
                  : 'A carregar histórico completo de semanas e marcações...'
              );
            }}
            className={`flex w-full items-center rounded-xl border py-2 text-xs font-bold transition ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
            } ${
              includeFullHistory
                ? 'border-[#EAB308] bg-[#3D3314] text-[#FACC15]'
                : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308] hover:text-[#F4F4F5]'
            }`}
          >
            <span className={`flex items-center ${sidebarCollapsed ? '' : 'gap-2'}`}>
              <Clock className="h-4 w-4 text-[#EAB308]" />
              <span className={sidebarCollapsed ? 'sr-only' : ''}>
                {includeFullHistory ? 'Histórico completo' : 'Modo 4 semanas'}
              </span>
            </span>
          </button>
          <button
            type="button"
            title={sidebarCollapsed ? 'Definições' : undefined}
            onClick={() => {
              setPtTab('home');
              setRequestedHomeSubTab({ tab: 'settings', nonce: Date.now() });
            }}
            className={`flex w-full items-center rounded-xl border border-[#323238] bg-[#242429] py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308] ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-3'
            }`}
          >
            <Settings className="h-4 w-4 text-[#EAB308]" />
            <span className={sidebarCollapsed ? 'sr-only' : ''}>Definições</span>
          </button>
          <button
            type="button"
            title={sidebarCollapsed ? 'Vista Aluno' : undefined}
            onClick={() => setRole('NONE')}
            className={`flex w-full items-center rounded-xl border border-[#323238] bg-[#242429] py-2 text-xs font-bold text-[#F4F4F5] hover:border-[#EAB308] ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-3'
            }`}
          >
            <UserCheck className="h-4 w-4 text-[#EAB308]" />
            <span className={sidebarCollapsed ? 'sr-only' : ''}>Vista Aluno</span>
          </button>
          <button
            type="button"
            title={sidebarCollapsed ? 'Terminar sessão' : undefined}
            onClick={handleSignOut}
            className={`flex w-full items-center rounded-xl py-2 text-xs font-medium text-[#A1A1AA] hover:bg-[#242429] hover:text-white ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-3'
            }`}
          >
            <LogOut className="h-4 w-4" />
            <span className={sidebarCollapsed ? 'sr-only' : ''}>Terminar sessão</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        className={`flex-1 min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-56 lg:pl-64'
        }`}
      >
        {/* Tablet & Desktop Workspace Top Bar */}
        <header className="sticky top-0 z-20 hidden items-center justify-between gap-4 border-b border-[#323238] bg-[#121214]/92 px-6 py-3 backdrop-blur-md md:flex xl:px-8">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="h-5 w-1 rounded-full bg-[#EAB308]" aria-hidden="true" />
              <p className="truncate text-base font-extrabold tracking-tight text-[#F4F4F5]">
                {activePtMeta.title}
              </p>
              <span className="hidden rounded-full border border-[#323238] bg-[#1B1B1E] px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#A1A1AA] xl:inline-flex">
                {todayHeaderLabel}
              </span>
            </div>
            <p className="mt-0.5 truncate pl-3.5 text-xs text-[#A1A1AA]">{activePtMeta.subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                includeFullHistory
                  ? 'border-[#EAB308]/60 bg-[#3D3314] text-[#FACC15]'
                  : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA]'
              }`}
            >
              {includeFullHistory ? 'Histórico completo' : 'Modo económico · 4 sem.'}
            </span>
            {canRefresh && (
              <button
                type="button"
                onClick={() => void refreshData()}
                disabled={refreshing}
                title="Ler outra vez planos, avaliações e pagamentos"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#323238] bg-[#1B1B1E] px-3 py-1 text-[11px] font-bold text-[#A1A1AA] transition hover:border-[#EAB308] hover:text-[#F4F4F5] disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 text-[#EAB308] ${refreshing ? 'animate-spin' : ''}`} />
                Atualizar{copyTime && ` · dados das ${copyTime}`}
              </button>
            )}
            {pendingQueue.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPtTab('home');
                  setRequestedHomeSubTab({ tab: 'confirm', nonce: Date.now() });
                }}
                className="rounded-full border border-[#EAB308]/60 bg-[#3D3314] px-3 py-1 text-[11px] font-bold text-[#FACC15] transition hover:bg-[#EAB308] hover:text-[#121214]"
              >
                {pendingQueue.length} por confirmar
              </button>
            )}
          </div>
        </header>

        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#323238] bg-[#121214]/95 px-4 py-3 backdrop-blur-md md:hidden">
          <NewShapeLogo compact />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIncludeFullHistory((v) => !v);
                showBanner(
                  includeFullHistory
                    ? 'Modo económico ativo (últimas 4 semanas).'
                    : 'A carregar histórico completo de semanas e marcações...'
                );
              }}
              aria-label={includeFullHistory ? 'Voltar para 4 semanas' : 'Carregar histórico completo'}
              title={includeFullHistory ? 'Histórico completo ativo' : 'Modo 4 semanas (toca para histórico completo)'}
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
                includeFullHistory
                  ? 'border-[#EAB308] bg-[#3D3314] text-[#FACC15]'
                  : 'border-[#323238] bg-[#1B1B1E] text-[#A1A1AA]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 text-[#EAB308]" />
              {includeFullHistory ? 'Tudo' : '4 sem.'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPtNotifPerm(getNotificationPermission());
                setPtPushAlertsEnabled(getPtAlertsPreference());
                setShowNotifModal(true);
              }}
              aria-label="Notificações"
              className="relative rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#FACC15]"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-[#EF4444] px-1.5 text-[9px] font-extrabold text-white">
                  {unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setPtTab('home');
                setRequestedHomeSubTab({ tab: 'settings', nonce: Date.now() });
              }}
              aria-label="Definições"
              title="Definições"
              className="rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#FACC15]"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setRole('NONE')}
              className="rounded-xl border border-[#323238] bg-[#1B1B1E] px-2.5 py-1.5 text-xs font-bold text-[#FACC15]"
            >
              Vista Aluno
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sair"
              className="rounded-xl border border-[#323238] bg-[#1B1B1E] p-1.5 text-[#A1A1AA]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-5 space-y-4 md:px-6 xl:px-8">
          {canRefresh && (
            <div className="-mt-2 flex justify-end md:hidden">
              <button
                type="button"
                onClick={() => void refreshData()}
                disabled={refreshing}
                aria-label="Atualizar dados"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#323238] bg-[#1B1B1E] px-3 py-1 text-[11px] font-bold text-[#A1A1AA] disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 text-[#EAB308] ${refreshing ? 'animate-spin' : ''}`} />
                Atualizar{copyTime && ` · dados das ${copyTime}`}
              </button>
            </div>
          )}
          {quotaExceeded && (
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-[#F59E0B] bg-[#3D2E10] px-4 py-3 text-xs text-[#FDE68A]">
              <div className="space-y-1">
                <p className="font-bold text-[#FACC15]">
                  Os teus dados estão todos seguros e guardados!
                </p>
                <p className="leading-relaxed">
                  Foi atingido o limite diário gratuito de leituras do Firebase (50.000/dia). Nada
                  foi apagado — todos os registos voltam a aparecer automaticamente quando o limite
                  renovar às <strong>08:00 (hora de Portugal)</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[#EAB308] px-3 py-1.5 font-bold text-[#121214]"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {lockedByWhatsApp && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EAB308] bg-[#3D3314] px-4 py-3 text-xs text-[#FACC15]">
              <span>
                <strong>WhatsApp aberto</strong> — quando regressares, confirma abaixo para
                desbloquear o próximo aluno da fila.
              </span>
              <button
                type="button"
                onClick={() => setLockedByWhatsApp(false)}
                className="rounded-lg bg-[#EAB308] px-3 py-1.5 font-bold text-[#121214]"
              >
                Já voltei
              </button>
            </div>
          )}

          {undoSnapshot && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#22C55E]/50 bg-[#143521] px-4 py-3 text-xs text-[#86EFAC]">
              <span>
                Confirmado para <strong>{undoSnapshot.clientName}</strong>.
              </span>
              <button
                type="button"
                onClick={handleUndoConfirmation}
                className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-3 py-1 font-bold text-[#121214]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Desfazer
              </button>
            </div>
          )}

          <Suspense fallback={<SectionLoadingFallback />}>
          {ptTab === 'home' && (
            <PtHomeSection
              uid={studioUid}
              isSuperAdmin={isSuperAdmin}
              userEmail={authUser?.email}
              clients={clients}
              weeks={weeks}
              activeWeek={activeWeek}
              sessions={sessions}
              bookings={bookings}
              payments={payments}
              paymentsLoaded={loadedBundles.payments || !isSuperAdmin}
              onLoadPayments={() => {
                void loadSecondaryBundle('payments', true);
              }}
              fidelizacoes={fidelizacoes}
              waitlistEntries={waitlistEntries}
              weekResponses={weekResponses}
              ptNotifications={ptNotifications}
              pendingPtCount={pendingPtCount}
              templates={effectiveTemplates}
              settings={effectiveSettings}
              pendingQueue={pendingQueue}
              lockedByWhatsApp={lockedByWhatsApp}
              requestedSubTab={requestedHomeSubTab}
              onShiftWeek={(delta) => {
                if (delta === 0) {
                  setActiveMondayMs(getMondayOfWeek(new Date()).getTime());
                  return;
                }
                const d = new Date(activeMondayMs);
                d.setDate(d.getDate() + delta * 7);
                setActiveMondayMs(d.getTime());
              }}
              onWhatsAppOpened={() => setLockedByWhatsApp(true)}
              onConfirmCard={handleConfirmCard}
              onJumpToTeamApprovals={() => {
                setMgmtSubTab('team');
                setPtTab('management');
              }}
              onJumpToFinance={() => {
                setMgmtSubTab('finance');
                setPtTab('management');
              }}
              onJumpToFidelizacoes={() => {
                setMgmtSubTab('fidelizacao');
                setPtTab('management');
              }}
              onJumpToAttendance={() => {
                setMgmtSubTab('attendance');
                setPtTab('management');
              }}
              onJumpToAssessment={(cid) => {
                setJumpClientId(cid);
                setAssessmentJumpNonce((n) => n + 1);
                setPtTab('assessment');
              }}
              onBanner={showBanner}
            />
          )}

          {ptTab === 'clients' && (
            <PtClientsSection
              uid={studioUid}
              isSuperAdmin={isSuperAdmin}
              clients={clients}
              activeWeek={activeWeek}
              sessions={sessions}
              bookings={bookings}
              weekResponses={weekResponses}
              payments={payments}
              fidelizacoes={fidelizacoes}
              assessments={assessments}
              workoutPlans={workoutPlans}
              workoutPlanItems={workoutPlanItems}
              workoutLoadLogs={workoutLoadLogs}
              plansReady={loadedBundles.training}
              reportReady={loadedBundles.training && loadedBundles.assessments}
              onOpenRecord={loadStudentRecord}
              onJumpToWorkout={(cid) => {
                setJumpClientId(cid);
                setPtTab('training');
              }}
              onBanner={showBanner}
              siteUrl={effectiveSettings.siteBaseUrl}
            />
          )}

          {ptTab === 'training' && (
            <PtTrainingSection
              uid={studioUid}
              clients={clients}
              weeks={weeks}
              activeWeek={activeWeek}
              sessions={sessions}
              bookings={bookings}
              exercises={exercises}
              workoutPlans={workoutPlans}
              workoutPlanItems={workoutPlanItems}
              workoutLoadLogs={workoutLoadLogs}
              workoutFeedback={workoutFeedback}
              templates={effectiveTemplates}
              settings={effectiveSettings}
              initialClientId={jumpClientId}
              onShiftWeek={(delta) => {
                if (delta === 0) {
                  setActiveMondayMs(getMondayOfWeek(new Date()).getTime());
                  return;
                }
                const d = new Date(activeMondayMs);
                d.setDate(d.getDate() + delta * 7);
                setActiveMondayMs(d.getTime());
              }}
              onOpenWhatsApp={(phone, msg) => {
                const url = buildWhatsAppUrl(phone, msg, effectiveSettings.whatsappWebMode);
                window.open(url, '_blank', 'noopener,noreferrer');
              }}
              onBanner={showBanner}
            />
          )}

          {ptTab === 'assessment' && (
            <PtAssessmentSection
              clients={clients}
              assessments={assessments}
              workoutLoadLogs={workoutLoadLogs}
              workoutPlans={workoutPlans}
              workoutPlanItems={workoutPlanItems}
              bookings={bookings}
              sessions={sessions}
              initialClientId={jumpClientId}
              jumpNonce={assessmentJumpNonce}
            />
          )}

          {ptTab === 'management' && (
            <PtManagementSection
              uid={studioUid}
              isSuperAdmin={isSuperAdmin}
              clients={clients}
              sessions={sessions}
              bookings={bookings}
              payments={payments}
              fidelizacoes={fidelizacoes}
              ptAccounts={allPtAccounts}
              studioAnnouncements={studioAnnouncements}
              announcementReads={announcementReads}
              settings={effectiveSettings}
              templates={effectiveTemplates}
              whatsappWebMode={effectiveSettings.whatsappWebMode}
              initialSubTab={mgmtSubTab}
              onOpenWhatsApp={(phone, msg) => {
                const url = buildWhatsAppUrl(phone, msg, effectiveSettings.whatsappWebMode);
                window.open(url, '_blank', 'noopener,noreferrer');
              }}
              onBanner={showBanner}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Nav — Floating Pill Capsule */}
      <nav
        aria-label="Navegação principal"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2 md:hidden"
      >
        <div className="pointer-events-auto mx-auto grid w-full max-w-md grid-cols-5 items-center gap-1 rounded-full border border-[#323238] bg-[#18181B]/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          {navItems.map((item) => {
            const isActive = ptTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPtTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-full px-1.5 py-2 text-center text-[10px] font-bold transition-all duration-200 ${
                  isActive
                    ? 'bg-[#3D3314] text-[#FACC15]'
                    : 'bg-transparent text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex min-w-[16px] items-center justify-center rounded-full bg-[#EAB308] px-1 text-[9px] font-extrabold leading-4 text-[#121214] shadow-sm">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="w-full truncate leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* PT Notifications Modal */}
      {showNotifModal && (
        <Modal
          open
          title="Notificações do Estúdio"
          subtitle="Avaliações físicas, feedback pós-treino, cancelamentos e alterações de horário"
          onClose={() => setShowNotifModal(false)}
        >
          <div className="space-y-3">
            {/* 1-tap Phone Notification Bar Control */}
            <div className="rounded-xl border border-[#EAB308]/40 bg-[#242429] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F4F4F5]">
                  Alertas na barra do telemóvel
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifModal(false);
                    setPtTab('home');
                    setRequestedHomeSubTab({ tab: 'settings', nonce: Date.now() });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FACC15] hover:underline"
                >
                  <Settings className="h-3 w-3" />
                  Definições
                </button>
              </div>
              {isIosDevice() && !isStandalonePwa() && (
                <p className="text-[11px] text-[#FDE68A]">
                  No iPhone, adiciona primeiro a app ao ecrã principal e abre pelo ícone.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {ptNotifPerm !== 'granted' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await requestNotificationPermission();
                      setPtNotifPerm(res);
                      if (res === 'granted') {
                        setPtPushAlertsEnabled(true);
                        savePtAlertsPreference(true);
                        showBanner('Notificações na barra do telemóvel ativadas!');
                      } else {
                        showBanner('Permissão de notificações não autorizada neste browser.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAB308] px-3 py-1.5 text-xs font-bold text-[#121214]"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {ptNotifPerm === 'unsupported'
                      ? 'Não suportado neste browser'
                      : 'Ativar notificações'}
                  </button>
                ) : (
                  <>
                    <StatusPill tone={ptPushAlertsEnabled ? 'green' : 'amber'}>
                      {ptPushAlertsEnabled ? 'Ativas ✓' : 'Em pausa'}
                    </StatusPill>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !ptPushAlertsEnabled;
                        setPtPushAlertsEnabled(next);
                        savePtAlertsPreference(next);
                        showBanner(next ? 'Alertas ativados.' : 'Alertas em pausa.');
                      }}
                      className="rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1 text-[11px] font-bold text-[#F4F4F5] hover:border-[#EAB308]"
                    >
                      {ptPushAlertsEnabled ? 'Pausar' : 'Retomar'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await dispatchLocalPushNotification(
                          'New Shape · Teste de Alerta PT',
                          'As notificações na barra do telemóvel estão a funcionar!'
                        );
                        showBanner('Notificação de teste enviada.');
                      }}
                      className="rounded-lg border border-[#323238] bg-[#1B1B1E] px-2.5 py-1 text-[11px] font-bold text-[#FACC15] hover:border-[#EAB308]"
                    >
                      Testar
                    </button>
                  </>
                )}
              </div>
            </div>

            {unreadNotifCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    await repo.markAllPtNotificationsRead(studioUid, ptNotifications);
                    showBanner('Todas as notificações marcadas como lidas.');
                  }}
                  className="text-xs font-bold text-[#FACC15] hover:underline"
                >
                  Marcar todas como lidas
                </button>
              </div>
            )}
            {ptNotifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#A1A1AA]">
                Sem notificações ainda.
              </p>
            ) : (() => {
              const fbCount = ptNotifications.filter((n) => n.type === 'FEEDBACK').length;
              const assCount = ptNotifications.filter((n) => n.type === 'ASSESSMENT').length;
              const schedCount = ptNotifications.filter(
                (n) => n.type === 'CANCELLED' || n.type === 'UNAVAILABLE' || n.type === 'ALTERED'
              ).length;
              const filteredNotifs = [...ptNotifications]
                .filter((n) => {
                  if (notifFilter === 'unread') return !n.read;
                  if (notifFilter === 'FEEDBACK') return n.type === 'FEEDBACK';
                  if (notifFilter === 'ASSESSMENT') return n.type === 'ASSESSMENT';
                  if (notifFilter === 'SCHEDULE') {
                    return n.type === 'CANCELLED' || n.type === 'UNAVAILABLE' || n.type === 'ALTERED';
                  }
                  return true;
                })
                .sort((a, b) => {
                  if (a.read !== b.read) return a.read ? 1 : -1;
                  return b.timestampMillis - a.timestampMillis;
                });

              return (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all' as const, label: `Todas (${ptNotifications.length})` },
                      { id: 'unread' as const, label: `Não lidas (${unreadNotifCount})` },
                      { id: 'FEEDBACK' as const, label: `Feedback (${fbCount})` },
                      { id: 'ASSESSMENT' as const, label: `Avaliação (${assCount})` },
                      { id: 'SCHEDULE' as const, label: `Agenda (${schedCount})` },
                    ].map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setNotifFilter(chip.id)}
                        aria-pressed={notifFilter === chip.id}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          notifFilter === chip.id
                            ? 'border-[#EAB308] bg-[#EAB308] text-[#121214]'
                            : 'border-[#323238] bg-[#242429] text-[#A1A1AA] hover:border-[#EAB308]/60 hover:text-white'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  {filteredNotifs.length === 0 ? (
                    <p className="rounded-xl border border-[#323238] bg-[#242429]/50 py-5 text-center text-xs text-[#A1A1AA]">
                      Sem notificações neste filtro.
                    </p>
                  ) : (
                    <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                      {filteredNotifs.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 ${
                      n.read
                        ? 'border-[#323238] bg-[#242429]/60'
                        : 'border-[#EAB308]/60 bg-[#3D3314]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[#F4F4F5]">{n.clientName}</span>
                          <StatusPill
                            tone={
                              n.type === 'CANCELLED'
                                ? 'red'
                                : n.type === 'UNAVAILABLE'
                                ? 'amber'
                                : n.type === 'ASSESSMENT'
                                ? 'green'
                                : n.type === 'FEEDBACK'
                                ? 'gold'
                                : 'gold'
                            }
                          >
                            {n.type === 'CANCELLED'
                              ? 'Cancelou'
                              : n.type === 'UNAVAILABLE'
                              ? 'Indisponível'
                              : n.type === 'ASSESSMENT'
                              ? 'Avaliação física'
                              : n.type === 'FEEDBACK'
                              ? 'Feedback treino'
                              : 'Alterou'}
                          </StatusPill>
                          <span className="text-[11px] text-[#A1A1AA]">
                            {formatTimeAgo(n.timestampMillis)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#D4D4D8]">{n.summary}</p>
                        {n.type === 'FEEDBACK' && n.clientId && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!n.read) {
                                void repo.markPtNotificationRead(studioUid, n.id);
                              }
                              setJumpClientId(n.clientId);
                              setPtTab('training');
                              setShowNotifModal(false);
                            }}
                            className="mt-2 inline-flex items-center rounded-lg border border-[#EAB308]/50 bg-[#3D3314]/50 px-2.5 py-1 text-[11px] font-bold text-[#FACC15] hover:bg-[#3D3314]"
                          >
                            Ver feedback no Treino →
                          </button>
                        )}
                        {n.type === 'ASSESSMENT' && n.clientId && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!n.read) {
                                void repo.markPtNotificationRead(studioUid, n.id);
                              }
                              setJumpClientId(n.clientId);
                              setAssessmentJumpNonce((prev) => prev + 1);
                              setPtTab('assessment');
                              setShowNotifModal(false);
                            }}
                            className="mt-2 inline-flex items-center rounded-lg border border-[#22C55E]/50 bg-[#143524]/40 px-2.5 py-1 text-[11px] font-bold text-[#22C55E] hover:bg-[#143524]"
                          >
                            Ver avaliação →
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => repo.markPtNotificationRead(studioUid, n.id)}
                            className="rounded-lg bg-[#EAB308] px-2 py-1 text-[10px] font-bold text-[#121214]"
                          >
                            Lida
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => repo.deletePtNotification(studioUid, n.id)}
                          aria-label="Apagar notificação"
                          className="rounded-lg p-1 text-[#EF4444] hover:bg-[#3B1518]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
        </Modal>
      )}

      <ScrollToTopButton />
      {bannerMsg && <FloatingToast message={bannerMsg} />}
    </div>
  );
}

const FloatingToast: React.FC<{ message: string }> = ({ message }) => (
  <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 lg:bottom-6 rounded-xl border border-[#EAB308] bg-[#1B1B1E] px-4 py-2.5 text-xs font-bold text-[#FACC15] shadow-2xl">
    {message}
  </div>
);

export default App;
