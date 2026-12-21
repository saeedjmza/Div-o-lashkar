import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Clock,
  Flame,
  Globe,
  Home,
  Landmark,
  Layers,
  Lightbulb,
  Menu,
  RefreshCw,
  RotateCcw,
  Shield,
  Trophy,
  Undo2,
  User,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AboutZavarehPanel } from './components/AboutZavarehPanel';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { GameBoard } from './components/GameBoard';
import { GameOverModal, OnlineMatchSummary } from './components/GameOverModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { OnlineLobbyPhase, OnlineMatchmakingModal } from './components/OnlineMatchmakingModal';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RulesPanel } from './components/RulesPanel';
import { SetupStep, SetupWizard } from './components/SetupWizard';
import { StageSelectView } from './components/StageSelectView';
import { UpdateModal } from './components/UpdateModal';
import { ZavarehBackdrop } from './components/ZavarehBackdrop';
import {
  UpdateCheckResult,
  checkForAppUpdate,
  exitNativeApp,
  getBuildVersion,
  getCurrentAppVersion,
  isNativeAndroidApp,
} from './services/appUpdater';
import {
  advancePositionCounts,
  applyMove,
  applyThreefoldRepetitionCheck,
  chooseAIMove,
  chooseStageDivMove,
  countRemainingLashkar,
  createInitialGameState,
  createStageGameState,
  getAllLegalMoves,
  getLegalMovesForCell,
  getPositionRepetitionCount,
  sameCoord,
  serializeBoardState,
  toPersianNumber,
} from './game/engine';
import {
  formatDuration,
  loadRecords,
  saveCompetitiveDraw,
  saveCompetitiveWin,
  saveStageWin,
} from './game/records';
import { playCaptureSound, playMoveSound, playWinSound } from './game/sound';
import { getStageById, StageDefinition } from './game/stages';
import {
  AIDifficulty,
  Coord,
  GameMode,
  GameState,
  INITIAL_LASHKAR_COUNT,
  Move,
  PlayerSide,
  RecordsStore,
} from './game/types';
import {
  PlayerProfile,
  loadPlayerProfile,
  persistPlayerProfile,
  recordMatchOutcome,
  saveAndSyncPlayerProfile,
  switchToNewGuestAccount,
  syncProfileEntityStats,
} from './services/authProfile';
import {
  getBrainCloudProfileId,
  isBrainCloudConfigured,
  isNetworkOnline,
} from './services/brainCloudClient';
import {
  OnlineMatchRecord,
  OnlinePlayerSummary,
  clearOnlineSeekingStateBestEffort,
  fetchPlayerSummary,
  findOrCreateMatch,
  getMyOnlineSide,
  leaveOrForfeitMatch,
  matchRecordToGameState,
  submitMove,
  submitScore,
  subscribeToMatch,
} from './services/onlineGame';

const LOGO_URL = '/pwa-192x192.png';

const DIFFICULTY_LABELS: Record<AIDifficulty, string> = {
  easy: 'آسان',
  medium: 'متوسط',
  hard: 'سخت',
};

function describeDirection(from: Coord, to: Coord): string {
  const dr = to.row - from.row;
  const dc = to.col - from.col;
  const vert = dr < 0 ? 'بالا' : dr > 0 ? 'پایین' : '';
  const horiz = dc < 0 ? 'چپ' : dc > 0 ? 'راست' : '';
  if (vert && horiz) return `${vert} و ${horiz}`;
  return vert || horiz || '';
}

const STORAGE_KEY = 'div_lashkar_prefs_v1';

interface SavedPrefs {
  player1Name?: string;
  player2Name?: string;
  difficulty?: AIDifficulty;
  soundEnabled?: boolean;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedPrefs;
  } catch {
    return {};
  }
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  const [screen, setScreen] = useState<'setup' | 'stage-select' | 'playing'>('setup');
  const [setupStep, setSetupStep] = useState<SetupStep>('splash');

  const [mode, setMode] = useState<GameMode>('ai');
  const [humanSide, setHumanSide] = useState<PlayerSide>('lashkar');
  const [difficulty, setDifficulty] = useState<AIDifficulty>(initialPrefs.difficulty ?? 'medium');
  const [player1Name, setPlayer1Name] = useState<string>(initialPrefs.player1Name ?? '');
  const [player2Name, setPlayer2Name] = useState<string>(initialPrefs.player2Name ?? '');
  const [player1Side, setPlayer1Side] = useState<PlayerSide>('lashkar');

  const [records, setRecords] = useState<RecordsStore>(() => loadRecords());
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    loadPlayerProfile(loadRecords(), initialPrefs.player1Name ?? '')
  );
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [isProfileSyncing, setIsProfileSyncing] = useState<boolean>(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
    suggestions?: string[];
  } | null>(null);
  const [, setNetworkTick] = useState<number>(0);

  const [activeStage, setActiveStage] = useState<StageDefinition | null>(null);
  const [showStageHint, setShowStageHint] = useState<boolean>(false);
  const [lastWinMeta, setLastWinMeta] = useState<{
    isNewRecord: boolean;
    stars: 1 | 2 | 3 | null;
    score: number | null;
  }>({ isNewRecord: false, stars: null, score: null });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const [gameState, setGameState] = useState<GameState>(() => createInitialGameState());
  const [history, setHistory] = useState<GameState[]>([]);
  const [positionCounts, setPositionCounts] = useState<Record<string, number>>({});
  const [showTwoPlayerDrawNotice, setShowTwoPlayerDrawNotice] = useState<boolean>(false);
  const [selected, setSelected] = useState<Coord | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialPrefs.soundEnabled ?? true);
  const [isAIThinking, setIsAIThinking] = useState<boolean>(false);

  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [activeInfoDialog, setActiveInfoDialog] = useState<'rules' | 'zavareh' | null>(null);
  const [leaderboardState, setLeaderboardState] = useState<{
    open: boolean;
    tab: 'stages' | 'competitive' | 'online';
  }>({ open: false, tab: 'stages' });
  const [pendingConfirmAction, setPendingConfirmAction] = useState<
    'restart' | 'home' | 'menu' | 'stages' | null
  >(null);
  const [sidebarTab, setSidebarTab] = useState<'rules' | 'zavareh'>('rules');
  const [logoFailed, setLogoFailed] = useState<boolean>(false);

  // Online multiplayer state
  const [onlineMatch, setOnlineMatch] = useState<OnlineMatchRecord | null>(null);
  const [onlineOpponent, setOnlineOpponent] = useState<OnlinePlayerSummary | null>(null);
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState<boolean>(false);
  const [onlineLobbyPhase, setOnlineLobbyPhase] = useState<OnlineLobbyPhase>('idle');
  const [onlineLobbyError, setOnlineLobbyError] = useState<string | null>(null);
  const [onlineLobbySuggestions, setOnlineLobbySuggestions] = useState<string[] | undefined>(undefined);
  const [selectedOnlineSide, setSelectedOnlineSide] = useState<PlayerSide>(
    () => profile.preferredSide ?? 'lashkar'
  );
  const [onlineConnectionState, setOnlineConnectionState] = useState<
    'connected' | 'reconnecting' | 'error'
  >('connected');
  const [isSubmittingOnlineMove, setIsSubmittingOnlineMove] = useState<boolean>(false);
  const [onlineMoveError, setOnlineMoveError] = useState<string | null>(null);

  // In-app update checker state
  const [appVersion, setAppVersion] = useState<string>(() => getBuildVersion());
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState<boolean>(false);
  const hasUpdateAvailable = updateResult?.status === 'update-available';
  const latestAvailableVersion =
    updateResult?.status === 'update-available' ? updateResult.release?.version : undefined;

  const dropdownRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<PlayerProfile>(profile);
  const recordsRef = useRef<RecordsStore>(records);
  const onlineMatchRef = useRef<OnlineMatchRecord | null>(null);
  const onlineOpponentRef = useRef<OnlinePlayerSummary | null>(null);
  const onlineProfileSyncedMatchIdRef = useRef<string | null>(null);
  const isAutoSyncingRef = useRef<boolean>(false);
  const player1NameRef = useRef<string>(player1Name);
  const searchTokenRef = useRef<number>(0);
  const onlineLobbyPhaseRef = useRef<OnlineLobbyPhase>(onlineLobbyPhase);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    player1NameRef.current = player1Name;
  }, [player1Name]);

  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  useEffect(() => {
    onlineMatchRef.current = onlineMatch;
  }, [onlineMatch]);

  useEffect(() => {
    onlineOpponentRef.current = onlineOpponent;
  }, [onlineOpponent]);

  useEffect(() => {
    onlineLobbyPhaseRef.current = onlineLobbyPhase;
  }, [onlineLobbyPhase]);

  // Clear active-seeking presence if user closes tab/app while waiting in matchmaking lobby
  useEffect(() => {
    const handleUnloadCleanup = () => {
      if (
        onlineLobbyPhaseRef.current === 'searching' ||
        onlineLobbyPhaseRef.current === 'waiting' ||
        onlineMatchRef.current?.status === 'waiting'
      ) {
        clearOnlineSeekingStateBestEffort(profileRef.current);
      }
    };
    window.addEventListener('pagehide', handleUnloadCleanup);
    window.addEventListener('beforeunload', handleUnloadCleanup);
    return () => {
      window.removeEventListener('pagehide', handleUnloadCleanup);
      window.removeEventListener('beforeunload', handleUnloadCleanup);
    };
  }, []);

  const silentBackgroundSync = useCallback(
    async (targetProfile: PlayerProfile, targetRecords: RecordsStore) => {
      if (
        !isBrainCloudConfigured() ||
        !isNetworkOnline() ||
        isAutoSyncingRef.current ||
        onlineLobbyPhaseRef.current === 'searching' ||
        onlineLobbyPhaseRef.current === 'waiting'
      ) {
        return;
      }
      const effectiveUsername =
        targetProfile.username.trim() || player1NameRef.current.trim();

      isAutoSyncingRef.current = true;
      setIsProfileSyncing(true);
      try {
        const res = await saveAndSyncPlayerProfile(targetProfile, {
          username: effectiveUsername,
          records: targetRecords,
          preferRemoteProfile: !targetProfile.username.trim(),
        });
        if (res.synced) {
          setProfile(res.profile);
          if (res.records) {
            recordsRef.current = res.records;
            setRecords(res.records);
          }
          if (res.profile.username && !player1NameRef.current.trim()) {
            setPlayer1Name(res.profile.username);
          }
        }
      } finally {
        isAutoSyncingRef.current = false;
        setIsProfileSyncing(false);
      }
    },
    []
  );

  // Resolve real installed Android/build version once on startup
  useEffect(() => {
    let active = true;
    void getCurrentAppVersion().then((info) => {
      if (active && info.versionName) {
        setAppVersion(info.versionName);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Automatic background sync on app launch, reconnect, and returning to foreground
  useEffect(() => {
    const startupTimer = window.setTimeout(() => {
      const currentProfile = profileRef.current;
      const currentRecords = recordsRef.current;
      const hasLocalData =
        Object.keys(currentRecords.stageBest).length > 0 ||
        currentRecords.competitiveRecords.some((r) => r.mode === 'ai');
      if (
        isBrainCloudConfigured() &&
        isNetworkOnline() &&
        (currentProfile.pendingSync || !currentProfile.lastSyncedAt || hasLocalData)
      ) {
        void silentBackgroundSync(currentProfile, currentRecords);
      }
      if (isNetworkOnline()) {
        void checkForAppUpdate({ silent: true }).then((res) => {
          if (res.status === 'update-available') {
            setUpdateResult(res);
          }
        });
      }
    }, 800);

    const handleOnline = () => {
      setNetworkTick((t) => t + 1);
      void silentBackgroundSync(profileRef.current, recordsRef.current);
    };
    const handleOffline = () => {
      setNetworkTick((t) => t + 1);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && profileRef.current.pendingSync) {
        void silentBackgroundSync(profileRef.current, recordsRef.current);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearTimeout(startupTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [silentBackgroundSync]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ player1Name, player2Name, difficulty, soundEnabled })
      );
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [player1Name, player2Name, difficulty, soundEnabled]);

  const stageMovesUsed = useMemo(() => {
    if (mode !== 'stages') return 0;
    return Math.ceil(gameState.moveCount / 2);
  }, [mode, gameState.moveCount]);

  const stageFailedByMoveLimit = useMemo(() => {
    if (mode !== 'stages' || !activeStage) return false;
    if (gameState.winner === 'lashkar') return false;
    if (gameState.winner === 'div') return true;
    return gameState.turn === 'div' && stageMovesUsed >= activeStage.maxMoves;
  }, [mode, activeStage, gameState.winner, gameState.turn, stageMovesUsed]);

  const aiSide: PlayerSide =
    mode === 'stages' ? 'div' : humanSide === 'lashkar' ? 'div' : 'lashkar';

  const isGameEnded = Boolean(gameState.winner || gameState.isDraw);

  const isAITurn =
    screen === 'playing' &&
    !isGameEnded &&
    !stageFailedByMoveLimit &&
    ((mode === 'ai' && gameState.turn === aiSide) ||
      (mode === 'stages' && gameState.turn === 'div'));

  const myOnlineSide = useMemo(
    () =>
      onlineMatch
        ? getMyOnlineSide(onlineMatch, getBrainCloudProfileId() ?? profile.id)
        : null,
    [onlineMatch, profile.id]
  );

  const isMyOnlineTurn =
    mode === 'online' &&
    screen === 'playing' &&
    Boolean(onlineMatch) &&
    onlineMatch?.status === 'playing' &&
    !isGameEnded &&
    myOnlineSide === gameState.turn;

  const isBoardLockedForOnline =
    mode === 'online' && (!isMyOnlineTurn || isSubmittingOnlineMove);

  const currentRepetitionCount = useMemo(() => {
    if ((mode !== 'local' && mode !== 'online') || isGameEnded) return 0;
    const activeCounts =
      mode === 'online' ? onlineMatch?.board_state?.positionCounts ?? positionCounts : positionCounts;
    return getPositionRepetitionCount(activeCounts, gameState);
  }, [mode, isGameEnded, onlineMatch?.board_state?.positionCounts, positionCounts, gameState]);

  const lashkarName = useMemo(() => {
    if (mode === 'online') {
      if (myOnlineSide === 'lashkar') return profile.username.trim() || onlineMatch?.player_lashkar_name || 'شما';
      return onlineOpponent?.username || onlineMatch?.player_lashkar_name || 'حریف آنلاین';
    }
    if (mode === 'stages') return player1Name.trim() || 'شما';
    if (mode === 'ai') {
      if (humanSide === 'lashkar') return player1Name.trim() || 'شما';
      return `هوش مصنوعی (${DIFFICULTY_LABELS[difficulty]})`;
    }
    const p1 = player1Name.trim() || 'بازیکن اول';
    const p2 = player2Name.trim() || 'بازیکن دوم';
    return player1Side === 'lashkar' ? p1 : p2;
  }, [
    mode,
    myOnlineSide,
    profile.username,
    onlineOpponent,
    onlineMatch?.player_lashkar_name,
    humanSide,
    difficulty,
    player1Name,
    player2Name,
    player1Side,
  ]);

  const divName = useMemo(() => {
    if (mode === 'online') {
      if (myOnlineSide === 'div') return profile.username.trim() || onlineMatch?.player_div_name || 'شما';
      return onlineOpponent?.username || onlineMatch?.player_div_name || 'حریف آنلاین';
    }
    if (mode === 'stages') return 'مدافع مرحله';
    if (mode === 'ai') {
      if (humanSide === 'div') return player1Name.trim() || 'شما';
      return `هوش مصنوعی (${DIFFICULTY_LABELS[difficulty]})`;
    }
    const p1 = player1Name.trim() || 'بازیکن اول';
    const p2 = player2Name.trim() || 'بازیکن دوم';
    return player1Side === 'div' ? p1 : p2;
  }, [
    mode,
    myOnlineSide,
    profile.username,
    onlineOpponent,
    onlineMatch?.player_div_name,
    humanSide,
    difficulty,
    player1Name,
    player2Name,
    player1Side,
  ]);

  const remainingLashkar = useMemo(
    () => countRemainingLashkar(gameState.board),
    [gameState.board]
  );

  const startingLashkarCount = useMemo(() => {
    if (mode === 'stages' && activeStage) return activeStage.lashkars.length;
    return INITIAL_LASHKAR_COUNT;
  }, [mode, activeStage]);

  const legalMovesFromSelected = useMemo<Move[]>(() => {
    if (
      !selected ||
      isGameEnded ||
      stageFailedByMoveLimit ||
      isAITurn ||
      isBoardLockedForOnline
    ) {
      return [];
    }
    return getLegalMovesForCell(gameState.board, gameState.turn, selected);
  }, [
    selected,
    gameState.board,
    gameState.turn,
    isGameEnded,
    stageFailedByMoveLimit,
    isAITurn,
    isBoardLockedForOnline,
  ]);

  // Close dropdown or modals on outside click / Escape key
  useEffect(() => {
    if (!isDropdownOpen && !activeInfoDialog && !leaderboardState.open && !isProfileOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (isDropdownOpen && dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDropdownOpen(false);
        setActiveInfoDialog(null);
        setIsProfileOpen(false);
        setLeaderboardState((prev) => ({ ...prev, open: false }));
        setPendingConfirmAction(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDropdownOpen, activeInfoDialog, leaderboardState.open, isProfileOpen]);

  const isMatchActive =
    screen === 'playing' &&
    !isGameEnded &&
    !stageFailedByMoveLimit &&
    !pendingConfirmAction &&
    !isExitConfirmOpen &&
    !activeInfoDialog &&
    !isProfileOpen &&
    !onlineLobbyOpen &&
    !leaderboardState.open;

  useEffect(() => {
    if (!isMatchActive) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isMatchActive]);

  const executeMove = useCallback(
    (move: Move) => {
      setHistory((prev) => [...prev, gameState]);
      const rawNextState = applyMove(gameState, move);
      let nextState = rawNextState;

      if (mode === 'local') {
        const nextCounts = advancePositionCounts(
          positionCounts,
          rawNextState,
          Boolean(move.capturedAt)
        );
        setPositionCounts(nextCounts);
        nextState = applyThreefoldRepetitionCheck(rawNextState, nextCounts);
      }

      setGameState(nextState);
      setSelected(null);

      // Record completion & best scores automatically when a game/stage concludes
      if (mode === 'stages' && activeStage && nextState.winner === 'lashkar') {
        const movesUsed = Math.ceil(nextState.moveCount / 2);
        const duration = Math.max(1, elapsedSeconds);
        const result = saveStageWin(records, activeStage, movesUsed, duration, player1Name);
        setRecords(result.store);
        setLastWinMeta({
          isNewRecord: result.isNewBest,
          stars: result.stars,
          score: result.score,
        });

        const totalStagesSolved = Object.keys(result.store.stageBest).length;
        const nextProfile = recordMatchOutcome(profileRef.current, {
          kind: 'stage-win',
          totalStagesSolved,
        });
        setProfile(nextProfile);
        void silentBackgroundSync(nextProfile, result.store);

        playWinSound(soundEnabled);
        return;
      }

      if (mode === 'local' && nextState.isDraw) {
        const remaining = countRemainingLashkar(nextState.board);
        const duration = Math.max(1, elapsedSeconds);
        const drawResult = saveCompetitiveDraw(records, {
          lashkarName,
          divName,
          moves: nextState.moveCount,
          durationSeconds: duration,
          lashkarRemaining: remaining,
          capturedCount: nextState.capturedCount,
        });
        setRecords(drawResult.store);
        setLastWinMeta({
          isNewRecord: false,
          stars: null,
          score: drawResult.splitScore,
        });
        playWinSound(soundEnabled);
        return;
      }

      if ((mode === 'ai' || mode === 'local') && nextState.winner) {
        const shouldRecordHuman = mode === 'local' || nextState.winner === humanSide;
        let updatedRecords = records;
        if (shouldRecordHuman) {
          const winnerName =
            nextState.winner === 'lashkar' ? lashkarName : divName;
          const remaining = countRemainingLashkar(nextState.board);
          const duration = Math.max(1, elapsedSeconds);
          const result = saveCompetitiveWin(records, {
            playerName: winnerName,
            mode,
            side: nextState.winner!,
            difficulty: mode === 'ai' ? difficulty : undefined,
            moves: nextState.moveCount,
            durationSeconds: duration,
            lashkarRemaining: remaining,
            capturedCount: nextState.capturedCount,
          });
          updatedRecords = result.store;
          setRecords(result.store);
          setLastWinMeta({
            isNewRecord: result.isTopRecord,
            stars: null,
            score: result.score,
          });
        } else {
          setLastWinMeta({ isNewRecord: false, stars: null, score: null });
        }

        if (mode === 'ai') {
          const nextProfile = recordMatchOutcome(profileRef.current, {
            kind: nextState.winner === humanSide ? 'ai-win' : 'ai-loss',
          });
          setProfile(nextProfile);
          void silentBackgroundSync(nextProfile, updatedRecords);
        }

        playWinSound(soundEnabled);
        return;
      }

      if (mode === 'stages' && activeStage && nextState.winner === 'div') {
        playWinSound(soundEnabled);
      } else if (move.capturedAt) {
        playCaptureSound(soundEnabled);
      } else {
        playMoveSound(soundEnabled);
      }
    },
    [
      gameState,
      positionCounts,
      mode,
      activeStage,
      elapsedSeconds,
      records,
      player1Name,
      humanSide,
      lashkarName,
      divName,
      difficulty,
      soundEnabled,
      silentBackgroundSync,
    ]
  );

  // Trigger AI turn (competitive AI or defending Stage Div AI)
  useEffect(() => {
    if (!isAITurn) {
      setIsAIThinking(false);
      return;
    }

    setIsAIThinking(true);
    const delay = mode === 'stages' ? 420 : 560;
    const timer = window.setTimeout(() => {
      const aiMove =
        mode === 'stages' && activeStage
          ? chooseStageDivMove(gameState, Math.max(0, activeStage.maxMoves - stageMovesUsed))
          : chooseAIMove(gameState, aiSide, difficulty, history);
      if (aiMove) {
        executeMove(aiMove);
      }
      setIsAIThinking(false);
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isAITurn, mode, activeStage, stageMovesUsed, gameState, history, aiSide, difficulty, executeMove]);

  const syncOnlineOutcomeToProfile = useCallback(async (finishedMatch: OnlineMatchRecord) => {
    if (onlineProfileSyncedMatchIdRef.current === finishedMatch.id) return;
    onlineProfileSyncedMatchIdRef.current = finishedMatch.id;

    const deltaObj = finishedMatch.rating_delta;
    const pid = getBrainCloudProfileId() ?? profileRef.current.id;

    if (deltaObj?.is_draw) {
      const base = profileRef.current;
      const amDiv = finishedMatch.player_div === pid;
      const nextRating = amDiv
        ? deltaObj.div_rating ?? base.rating + (deltaObj.div_delta ?? 0)
        : deltaObj.lashkar_rating ?? base.rating + (deltaObj.lashkar_delta ?? 0);
      const merged: PlayerProfile = {
        ...base,
        rating: nextRating,
        pendingSync: false,
        lastSyncedAt: Date.now(),
        updatedAt: Date.now(),
      };
      persistPlayerProfile(merged);
      setProfile(merged);

      void syncProfileEntityStats(merged).catch(() => {});
      void submitScore(merged.rating, {
        username: merged.username,
        avatarId: merged.avatarId,
        wins: merged.wins,
        losses: merged.losses,
        puzzlesSolved: merged.puzzlesSolved,
      });
      return;
    }

    const isWinner = deltaObj?.winner_id === pid || finishedMatch.winner_id === pid;
    const isLoser =
      deltaObj?.loser_id === pid ||
      (Boolean(finishedMatch.winner_id) && finishedMatch.winner_id !== pid);

    if (deltaObj && (isWinner || isLoser)) {
      const base = profileRef.current;
      const nextRating = isWinner
        ? deltaObj.winner_rating ?? base.rating + (deltaObj.winner_delta ?? 0)
        : deltaObj.loser_rating ?? Math.max(100, base.rating + (deltaObj.loser_delta ?? 0));
      const merged: PlayerProfile = {
        ...base,
        rating: nextRating,
        wins: isWinner ? base.wins + 1 : base.wins,
        losses: isLoser ? base.losses + 1 : base.losses,
        pendingSync: false,
        lastSyncedAt: Date.now(),
        updatedAt: Date.now(),
      };
      persistPlayerProfile(merged);
      setProfile(merged);

      // Push updated Elo and win/loss record to brainCloud entity + leaderboard
      void syncProfileEntityStats(merged).catch(() => {});
      void submitScore(merged.rating, {
        username: merged.username,
        avatarId: merged.avatarId,
        wins: merged.wins,
        losses: merged.losses,
        puzzlesSolved: merged.puzzlesSolved,
      });
      return;
    }

    const summary = await fetchPlayerSummary(profileRef.current.id);
    if (summary) {
      setProfile((prev) => {
        const merged: PlayerProfile = {
          ...prev,
          rating: summary.rating,
          wins: summary.wins,
          losses: summary.losses,
          puzzlesSolved: Math.max(prev.puzzlesSolved, summary.puzzles_solved),
          pendingSync: false,
          lastSyncedAt: Date.now(),
          updatedAt: Date.now(),
        };
        persistPlayerProfile(merged);
        return merged;
      });
    }
  }, []);

  // Controlled polling while waiting for opponent or playing an AsyncMatch on brainCloud
  useEffect(() => {
    const activeMatch = onlineMatch;
    const shouldListen =
      Boolean(activeMatch) &&
      (activeMatch?.status === 'waiting' ||
        (screen === 'playing' && mode === 'online' && activeMatch?.status === 'playing'));

    if (!activeMatch || !shouldListen) return;

    const unsubscribe = subscribeToMatch(activeMatch, profileRef.current, {
      onConnectionState: (state) => {
        setOnlineConnectionState(state);
      },
      onFatalError: (message) => {
        if (activeMatch.status === 'waiting') {
          setOnlineMatch(null);
          setOnlineOpponent(null);
          setOnlineLobbyPhase('error');
          setOnlineLobbyError(message);
        } else {
          setOnlineMoveError(message);
        }
      },
      onUpdate: (updated, updatedOpponent) => {
        const prev = onlineMatchRef.current;
        setOnlineMatch(updated);
        if (updatedOpponent) {
          setOnlineOpponent(updatedOpponent);
        } else {
          const myBcId = getBrainCloudProfileId() ?? profileRef.current.id;
          const opponentId =
            updated.player_div === myBcId
              ? updated.player_lashkar
              : updated.player_div;
          if (
            opponentId &&
            (!onlineOpponentRef.current || onlineOpponentRef.current.id !== opponentId)
          ) {
            void fetchPlayerSummary(opponentId).then((opp) => {
              if (opp) setOnlineOpponent(opp);
            });
          }
        }

        // Transition from waiting queue directly into AsyncMatch gameplay
        if (prev?.status === 'waiting' && updated.status === 'playing') {
          const nextGs = matchRecordToGameState(updated);
          setMode('online');
          setActiveStage(null);
          setShowStageHint(false);
          setLastWinMeta({ isNewRecord: false, stars: null, score: null });
          setElapsedSeconds(0);
          setHistory([]);
          setPositionCounts(
            updated.board_state?.positionCounts ?? {
              [serializeBoardState(nextGs.board, nextGs.turn)]: 1,
            }
          );
          setShowTwoPlayerDrawNotice(true);
          setSelected(null);
          setIsAIThinking(false);
          setIsDropdownOpen(false);
          setOnlineMoveError(null);
          setGameState(nextGs);
          setOnlineLobbyOpen(false);
          setOnlineLobbyPhase('idle');
          setScreen('playing');
          playMoveSound(soundEnabled);
          return;
        }

        if (updated.status === 'playing' || updated.status === 'finished') {
          const isNewRemoteProgress =
            !prev ||
            updated.move_count > prev.move_count ||
            updated.version > prev.version ||
            updated.status !== prev.status ||
            updated.winner_id !== prev.winner_id;

          if (isNewRemoteProgress) {
            const nextGs = matchRecordToGameState(updated);
            setGameState(nextGs);
            if (updated.board_state?.positionCounts) {
              setPositionCounts(updated.board_state.positionCounts);
            }
            setSelected(null);
            setOnlineMoveError(null);

            if (updated.status === 'finished') {
              playWinSound(soundEnabled);
              void syncOnlineOutcomeToProfile(updated);
            } else if (prev && updated.move_count > prev.move_count) {
              if (updated.board_state?.lastMove?.capturedAt) {
                playCaptureSound(soundEnabled);
              } else {
                playMoveSound(soundEnabled);
              }
            }
          }
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [
    onlineMatch?.id,
    onlineMatch?.status,
    screen,
    mode,
    soundEnabled,
    syncOnlineOutcomeToProfile,
  ]);

  const handleStartOnlineSearch = useCallback(
    async (usernameOverride?: string, sideOverride?: PlayerSide) => {
      setOnlineLobbySuggestions(undefined);
      setOnlineLobbyError(null);

      const chosenSide: PlayerSide =
        sideOverride === 'div' || sideOverride === 'lashkar'
          ? sideOverride
          : selectedOnlineSide;
      setSelectedOnlineSide(chosenSide);

      if (!isBrainCloudConfigured() || !isNetworkOnline()) {
        setOnlineLobbyPhase('offline');
        setOnlineLobbyError(
          !isBrainCloudConfigured()
            ? 'بخش آنلاین در حال حاضر در دسترس نیست؛ حالت‌های تک‌نفره، دونفره و ۵۰ مرحله به‌صورت آفلاین فعال هستند.'
            : 'اتصال اینترنت برقرار نیست؛ لطفاً اینترنت دستگاه خود را بررسی کرده و دوباره تلاش کنید.'
        );
        return;
      }

      let activeProfile: PlayerProfile = {
        ...profileRef.current,
        preferredSide: chosenSide,
      };
      persistPlayerProfile(activeProfile);
      setProfile(activeProfile);

      const requestToken = ++searchTokenRef.current;
      const isCancelled = () => searchTokenRef.current !== requestToken;

      const desiredName = (usernameOverride ?? activeProfile.username).trim();

      if (!desiredName || usernameOverride !== undefined) {
        setOnlineLobbyPhase('searching');
        const syncRes = await saveAndSyncPlayerProfile(activeProfile, {
          username: desiredName,
          records: recordsRef.current,
          requireUsernameForRemote: true,
        });
        if (isCancelled()) return;
        const syncedWithSide: PlayerProfile = {
          ...syncRes.profile,
          preferredSide: chosenSide,
        };
        persistPlayerProfile(syncedWithSide);
        setProfile(syncedWithSide);
        if (
          syncedWithSide.username &&
          (!player1Name.trim() || player1Name === activeProfile.username)
        ) {
          setPlayer1Name(syncedWithSide.username);
        }
        if (!syncRes.ok) {
          setOnlineLobbyPhase(
            syncRes.requiresUsername || syncRes.duplicateUsername ? 'need-username' : 'error'
          );
          setOnlineLobbyError(syncRes.error ?? 'نام کاربری معتبر نیست.');
          setOnlineLobbySuggestions(syncRes.suggestions);
          return;
        }
        activeProfile = syncedWithSide;
      }

      setOnlineLobbyPhase('searching');
      const result = await findOrCreateMatch(activeProfile, chosenSide, { isCancelled });
      if (isCancelled()) return;
      if (!result.ok || !result.data) {
        setOnlineLobbyPhase(result.offline ? 'offline' : 'error');
        setOnlineLobbyError(
          result.error ?? 'جستجوی حریف آنلاین با خطا مواجه شد؛ دوباره تلاش کنید.'
        );
        return;
      }

      const { match, opponent } = result.data;
      const bcProfileId = getBrainCloudProfileId();
      if (bcProfileId && bcProfileId !== profileRef.current.id) {
        const syncedIdProfile: PlayerProfile = {
          ...activeProfile,
          id: bcProfileId,
          preferredSide: chosenSide,
        };
        persistPlayerProfile(syncedIdProfile);
        setProfile(syncedIdProfile);
      }
      onlineProfileSyncedMatchIdRef.current = null;
      setOnlineMatch(match);
      setOnlineOpponent(opponent);
      setOnlineMoveError(null);
      setOnlineConnectionState('connected');

      if (match.status === 'playing') {
        const nextGs = matchRecordToGameState(match);
        setMode('online');
        setActiveStage(null);
        setShowStageHint(false);
        setLastWinMeta({ isNewRecord: false, stars: null, score: null });
        setElapsedSeconds(0);
        setHistory([]);
        setPositionCounts(
          match.board_state?.positionCounts ?? {
            [serializeBoardState(nextGs.board, nextGs.turn)]: 1,
          }
        );
        setShowTwoPlayerDrawNotice(true);
        setSelected(null);
        setIsAIThinking(false);
        setIsDropdownOpen(false);
        setGameState(nextGs);
        setOnlineLobbyOpen(false);
        setOnlineLobbyPhase('idle');
        setScreen('playing');
        playMoveSound(soundEnabled);
      } else {
        setOnlineLobbyPhase('waiting');
      }
    },
    [player1Name, selectedOnlineSide, soundEnabled]
  );

  const handleOpenOnlinePlay = useCallback(
    (preferredSide?: PlayerSide) => {
      setIsDropdownOpen(false);
      setOnlineLobbySuggestions(undefined);
      setOnlineLobbyError(null);
      setOnlineLobbyOpen(true);

      const nextSide: PlayerSide =
        preferredSide === 'div' || preferredSide === 'lashkar'
          ? preferredSide
          : profileRef.current.preferredSide ?? selectedOnlineSide;
      setSelectedOnlineSide(nextSide);

      if (!isBrainCloudConfigured() || !isNetworkOnline()) {
        setOnlineLobbyPhase('offline');
        setOnlineLobbyError(
          !isBrainCloudConfigured()
            ? 'بخش آنلاین در حال حاضر در دسترس نیست؛ تمام بخش‌های آفلاین فعال هستند.'
            : 'اتصال اینترنت برقرار نیست؛ برای بازی آنلاین اینترنت دستگاه را متصل کنید.'
        );
        return;
      }

      if (!profileRef.current.username.trim()) {
        setOnlineLobbyPhase('need-username');
        return;
      }

      if (!preferredSide) {
        setOnlineLobbyPhase('select-role');
        return;
      }

      void handleStartOnlineSearch(undefined, preferredSide);
    },
    [handleStartOnlineSearch, selectedOnlineSide]
  );

  const handleCancelOnlineSearch = useCallback(async () => {
    searchTokenRef.current += 1;
    const waitingMatch = onlineMatchRef.current;
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineLobbyOpen(false);
    setOnlineLobbyPhase('idle');
    setOnlineLobbyError(null);
    await leaveOrForfeitMatch(waitingMatch, profileRef.current, 'waiting');
  }, []);

  const handleStartMatch = useCallback(() => {
    const initial = createInitialGameState();
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineMoveError(null);
    setActiveStage(null);
    setShowStageHint(false);
    setLastWinMeta({ isNewRecord: false, stars: null, score: null });
    setElapsedSeconds(0);
    setGameState(initial);
    setHistory([]);
    setPositionCounts(
      mode === 'local' ? { [serializeBoardState(initial.board, initial.turn)]: 1 } : {}
    );
    setShowTwoPlayerDrawNotice(mode === 'local');
    setSelected(null);
    setIsAIThinking(false);
    setIsDropdownOpen(false);
    setScreen('playing');
  }, [mode]);

  const handleStartStage = useCallback((stage: StageDefinition) => {
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineMoveError(null);
    setMode('stages');
    setActiveStage(stage);
    setShowStageHint(false);
    setLastWinMeta({ isNewRecord: false, stars: null, score: null });
    setElapsedSeconds(0);
    setGameState(createStageGameState(stage));
    setHistory([]);
    setPositionCounts({});
    setShowTwoPlayerDrawNotice(false);
    setSelected(null);
    setIsAIThinking(false);
    setIsDropdownOpen(false);
    setScreen('playing');
  }, []);

  const handleRestart = useCallback(() => {
    if (mode === 'online') return;
    setLastWinMeta({ isNewRecord: false, stars: null, score: null });
    setElapsedSeconds(0);
    if (mode === 'stages' && activeStage) {
      setGameState(createStageGameState(activeStage));
      setPositionCounts({});
      setShowTwoPlayerDrawNotice(false);
    } else {
      const initial = createInitialGameState();
      setGameState(initial);
      setPositionCounts(
        mode === 'local' ? { [serializeBoardState(initial.board, initial.turn)]: 1 } : {}
      );
      setShowTwoPlayerDrawNotice(mode === 'local');
    }
    setHistory([]);
    setSelected(null);
    setIsAIThinking(false);
    setIsDropdownOpen(false);
  }, [mode, activeStage]);

  const handleNextStage = useCallback(() => {
    if (!activeStage || activeStage.id >= 50) return;
    const next = getStageById(activeStage.id + 1);
    if (next) {
      handleStartStage(next);
    }
  }, [activeStage, handleStartStage]);

  const handleOpenStageList = useCallback(() => {
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineMoveError(null);
    setIsDropdownOpen(false);
    setIsAIThinking(false);
    setSelected(null);
    setMode('stages');
    setScreen('stage-select');
  }, []);

  const handleBackToMenu = useCallback(() => {
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineMoveError(null);
    setIsDropdownOpen(false);
    setIsAIThinking(false);
    setSelected(null);
    setSetupStep('mode');
    setScreen('setup');
  }, []);

  const handleBackToHome = useCallback(() => {
    setOnlineMatch(null);
    setOnlineOpponent(null);
    setOnlineMoveError(null);
    setIsDropdownOpen(false);
    setIsAIThinking(false);
    setSelected(null);
    setSetupStep('splash');
    setScreen('setup');
  }, []);

  const requestGuardedAction = useCallback(
    (action: 'restart' | 'home' | 'menu' | 'stages') => {
      setIsDropdownOpen(false);
      // If match already concluded, execute immediately; otherwise show warning confirmation
      if (isGameEnded || stageFailedByMoveLimit) {
        if (action === 'restart') handleRestart();
        else if (action === 'home') handleBackToHome();
        else if (action === 'stages') handleOpenStageList();
        else handleBackToMenu();
        return;
      }
      setPendingConfirmAction(action);
    },
    [
      isGameEnded,
      stageFailedByMoveLimit,
      handleRestart,
      handleBackToHome,
      handleOpenStageList,
      handleBackToMenu,
    ]
  );

  const handleConfirmPendingAction = useCallback(() => {
    const action = pendingConfirmAction;
    setPendingConfirmAction(null);
    if (!action) return;

    const activeOnline = onlineMatchRef.current;
    if (
      mode === 'online' &&
      activeOnline &&
      activeOnline.status === 'playing' &&
      action !== 'restart'
    ) {
      void leaveOrForfeitMatch(activeOnline, profileRef.current, 'playing').then((res) => {
        if (res.data) {
          void syncOnlineOutcomeToProfile(res.data);
        }
      });
    }

    if (action === 'restart') handleRestart();
    else if (action === 'home') handleBackToHome();
    else if (action === 'stages') handleOpenStageList();
    else handleBackToMenu();
  }, [
    pendingConfirmAction,
    mode,
    syncOnlineOutcomeToProfile,
    handleRestart,
    handleBackToHome,
    handleOpenStageList,
    handleBackToMenu,
  ]);

  const handleHardwareBack = useCallback(() => {
    if (isExitConfirmOpen) {
      setIsExitConfirmOpen(false);
      return;
    }
    if (pendingConfirmAction) {
      setPendingConfirmAction(null);
      return;
    }
    if (isDropdownOpen) {
      setIsDropdownOpen(false);
      return;
    }
    if (isUpdateModalOpen) {
      setIsUpdateModalOpen(false);
      return;
    }
    if (onlineLobbyOpen) {
      if (onlineLobbyPhaseRef.current === 'searching' || onlineLobbyPhaseRef.current === 'waiting') {
        void handleCancelOnlineSearch();
      } else {
        setOnlineLobbyOpen(false);
        setOnlineLobbyPhase('idle');
      }
      return;
    }
    if (isProfileOpen) {
      setIsProfileOpen(false);
      return;
    }
    if (leaderboardState.open) {
      setLeaderboardState((prev) => ({ ...prev, open: false }));
      return;
    }
    if (activeInfoDialog) {
      setActiveInfoDialog(null);
      return;
    }

    if (screen === 'playing') {
      requestGuardedAction(mode === 'stages' ? 'stages' : 'menu');
      return;
    }
    if (screen === 'stage-select') {
      setSetupStep('mode');
      setScreen('setup');
      return;
    }
    if (setupStep === 'difficulty') {
      setSetupStep('players');
    } else if (setupStep === 'players') {
      setSetupStep('mode');
    } else if (setupStep === 'mode') {
      setSetupStep('splash');
    } else {
      setIsExitConfirmOpen(true);
    }
  }, [
    isExitConfirmOpen,
    pendingConfirmAction,
    isDropdownOpen,
    isUpdateModalOpen,
    onlineLobbyOpen,
    isProfileOpen,
    leaderboardState.open,
    activeInfoDialog,
    screen,
    mode,
    setupStep,
    handleCancelOnlineSearch,
    requestGuardedAction,
  ]);

  const hardwareBackRef = useRef<() => void>(handleHardwareBack);
  useEffect(() => {
    hardwareBackRef.current = handleHardwareBack;
  }, [handleHardwareBack]);

  useEffect(() => {
    window.__handleAppBack = () => hardwareBackRef.current();
    return () => {
      delete window.__handleAppBack;
    };
  }, []);

  const handleUndo = () => {
    if (mode === 'online' || history.length === 0 || isAIThinking) return;

    if (mode === 'ai' || mode === 'stages') {
      const targetSide: PlayerSide = mode === 'stages' ? 'lashkar' : humanSide;
      let targetIdx = history.length - 1;
      while (targetIdx > 0 && history[targetIdx].turn !== targetSide) {
        targetIdx -= 1;
      }
      if (history[targetIdx].turn === targetSide) {
        setGameState(history[targetIdx]);
        setHistory(history.slice(0, targetIdx));
        setSelected(null);
      }
      return;
    }

    const prev = history[history.length - 1];
    if (mode === 'local') {
      const nextHistory = history.slice(0, -1);
      const rebuilt: Record<string, number> = {};
      for (const s of [...nextHistory, prev]) {
        const key = serializeBoardState(s.board, s.turn);
        if (s.lastMove?.capturedAt) {
          for (const k of Object.keys(rebuilt)) delete rebuilt[k];
        }
        rebuilt[key] = (rebuilt[key] ?? 0) + 1;
      }
      setPositionCounts(rebuilt);
    }
    setGameState(prev);
    setHistory(history.slice(0, -1));
    setSelected(null);
  };

  const handleSelectCell = (coord: Coord) => {
    if (isGameEnded || stageFailedByMoveLimit || isAITurn || isBoardLockedForOnline) return;

    if (selected) {
      const targetMove = legalMovesFromSelected.find((m) => sameCoord(m.to, coord));
      if (targetMove) {
        if (mode === 'online' && onlineMatch) {
          const prevState = gameState;
          const prevCounts = onlineMatch.board_state?.positionCounts ?? positionCounts;
          const rawNextState = applyMove(prevState, targetMove);
          const nextCounts = advancePositionCounts(
            prevCounts,
            rawNextState,
            Boolean(targetMove.capturedAt)
          );
          const nextState = applyThreefoldRepetitionCheck(rawNextState, nextCounts);
          setGameState(nextState);
          setPositionCounts(nextCounts);
          setSelected(null);
          setOnlineMoveError(null);
          setIsSubmittingOnlineMove(true);

          if (nextState.winner || nextState.isDraw) {
            playWinSound(soundEnabled);
          } else if (targetMove.capturedAt) {
            playCaptureSound(soundEnabled);
          } else {
            playMoveSound(soundEnabled);
          }

          void submitMove({
            match: onlineMatch,
            player: profileRef.current,
            nextState,
            nextPositionCounts: nextCounts,
          }).then((res) => {
            setIsSubmittingOnlineMove(false);
            if (!res.ok || !res.data) {
              setGameState(prevState);
              setPositionCounts(prevCounts);
              setOnlineMoveError(
                res.error ?? 'ارسال حرکت انجام نشد؛ لطفاً دوباره تلاش کنید.'
              );
              return;
            }
            setOnlineMatch(res.data);
            setGameState(matchRecordToGameState(res.data));
            if (res.data.board_state?.positionCounts) {
              setPositionCounts(res.data.board_state.positionCounts);
            }
            if (res.data.status === 'finished') {
              void syncOnlineOutcomeToProfile(res.data);
            }
          });
          return;
        }

        executeMove(targetMove);
        return;
      }
      if (sameCoord(selected, coord)) {
        setSelected(null);
        return;
      }
    }

    const cell = gameState.board[coord.row][coord.col];
    const belongsToCurrentTurn =
      (gameState.turn === 'lashkar' && cell.lashkar > 0) ||
      (gameState.turn === 'div' && cell.div);

    if (belongsToCurrentTurn) {
      setSelected(coord);
    } else {
      setSelected(null);
    }
  };

  const lastMoveSummary = useMemo(() => {
    const m = gameState.lastMove;
    if (!m) return null;
    const actor = m.side === 'lashkar' ? `لشکر (${lashkarName})` : `دیو (${divName})`;
    const dir = describeDirection(m.from, m.to);
    const fromLabel = `(${toPersianNumber(m.from.row + 1)}،${toPersianNumber(m.from.col + 1)})`;
    const toLabel = `(${toPersianNumber(m.to.row + 1)}،${toPersianNumber(m.to.col + 1)})`;
    if (m.capturedAt) {
      return `آخرین حرکت: ${actor} به سمت ${dir} پرید، یک مهره زد و از ${fromLabel} به ${toLabel} رفت.`;
    }
    return `آخرین حرکت: ${actor} به سمت ${dir} از ${fromLabel} به ${toLabel} جابه‌جا شد.`;
  }, [gameState.lastMove, lashkarName, divName]);

  const helperMessage = useMemo(() => {
    if (stageFailedByMoveLimit) {
      return 'حرکات مجاز این مرحله تمام شد؛ دوباره تلاش کنید.';
    }
    if (gameState.isDraw) {
      return 'بازی با ۳ بار تکرار حرکت مساوی شد و امتیازها تقسیم گردید.';
    }
    if (gameState.winner) {
      return gameState.winner === 'lashkar'
        ? `بازی به پایان رسید — ${lashkarName} دیوها را محاصره کرد.`
        : `بازی به پایان رسید — ${divName} پیروز میدان شد.`;
    }
    if (mode === 'online') {
      if (onlineMoveError) {
        return onlineMoveError;
      }
      if (isSubmittingOnlineMove) {
        return 'در حال ثبت حرکت...';
      }
      if (!isMyOnlineTurn) {
        const oppName = onlineOpponent?.username || 'حریف';
        return `نوبت حریف (${oppName}) است؛ منتظر حرکت بمانید...`;
      }
    }
    if (isAITurn || isAIThinking) {
      return `${aiSide === 'div' ? divName : lashkarName} در حال بررسی حرکت...`;
    }
    if (selected) {
      const hasCaptures = legalMovesFromSelected.some((m) => Boolean(m.capturedAt));
      if (legalMovesFromSelected.length === 0) {
        return 'این مهره حرکت مجازی ندارد؛ مهره دیگری را لمس کنید.';
      }
      if (gameState.turn === 'div' && hasCaptures) {
        return 'نقاط سبزرنگ برای حرکت و نقاط خط‌چین قرمز برای پرش و زدن لشکر هستند.';
      }
      return 'روی یکی از نقاط مشخص‌شده ضربه بزنید.';
    }
    if (mode === 'stages' && activeStage) {
      const left = Math.max(0, activeStage.maxMoves - stageMovesUsed);
      return `حرکت لشکر را انتخاب کنید (${toPersianNumber(left)} حرکت باقی‌مانده از سقف ${toPersianNumber(activeStage.maxMoves)}).`;
    }
    const totalAvailable = getAllLegalMoves(gameState.board, gameState.turn).length;
    if (gameState.turn === 'lashkar') {
      return `نوبت ${lashkarName}: یک مهره لشکر را انتخاب کنید (${toPersianNumber(totalAvailable)} حرکت مجاز).`;
    }
    return `نوبت ${divName}: یکی از دیوها را انتخاب کنید (${toPersianNumber(totalAvailable)} حرکت مجاز).`;
  }, [
    stageFailedByMoveLimit,
    gameState.isDraw,
    gameState.winner,
    gameState.turn,
    gameState.board,
    mode,
    onlineMoveError,
    isSubmittingOnlineMove,
    isMyOnlineTurn,
    onlineOpponent,
    isAITurn,
    isAIThinking,
    aiSide,
    lashkarName,
    divName,
    selected,
    legalMovesFromSelected,
    activeStage,
    stageMovesUsed,
  ]);

  const canUndo =
    mode !== 'online' &&
    history.length > 0 &&
    !isAIThinking &&
    (mode === 'local' ||
      history.some((s) => s.turn === (mode === 'stages' ? 'lashkar' : humanSide)));

  const infoDialogModal = activeInfoDialog && (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/55 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={activeInfoDialog === 'rules' ? 'راهنمای بازی' : 'درباره زواره'}
      onClick={() => setActiveInfoDialog(null)}
    >
      <div
        className="animate-panel-enter w-full max-w-xl max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-[#FAF6EE] border-t sm:border border-stone-900/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-2.5 px-5 flex flex-col items-center border-b border-stone-900/10 shrink-0">
          <span className="sm:hidden w-10 h-1.5 rounded-full bg-stone-300 mb-2.5" aria-hidden="true" />
          <div className="w-full flex items-center justify-between">
            <span className="font-display-fa text-xl font-bold text-stone-900">
              {activeInfoDialog === 'rules' ? 'راهنمای بازی دیو و لشکر' : 'درباره شهر تاریخی زواره'}
            </span>
            <button
              type="button"
              onClick={() => setActiveInfoDialog(null)}
              aria-label="بستن"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-stone-600 hover:bg-stone-200/70 active:scale-95 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4">
          {activeInfoDialog === 'rules' ? <RulesPanel /> : <AboutZavarehPanel />}
        </div>

        <div className="p-4 pt-2.5 border-t border-stone-900/10 bg-[#FAF6EE] shrink-0">
          <button
            type="button"
            onClick={() => setActiveInfoDialog(null)}
            className="w-full min-h-[48px] rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );

  const handleOpenProfile = useCallback(() => {
    setIsDropdownOpen(false);
    setProfileFeedback(null);
    setIsProfileOpen(true);
    if (profileRef.current.pendingSync || !profileRef.current.lastSyncedAt) {
      void silentBackgroundSync(profileRef.current, recordsRef.current);
    }
  }, [silentBackgroundSync]);

  const handleSaveProfile = useCallback(
    async (username: string, avatarId: string) => {
      setIsProfileSyncing(true);
      try {
        const result = await saveAndSyncPlayerProfile(profile, {
          username,
          avatarId,
          records,
        });
        setProfile(result.profile);
        if (result.records) {
          recordsRef.current = result.records;
          setRecords(result.records);
        }
        if (result.profile.username && (!player1Name.trim() || player1Name === profile.username)) {
          setPlayer1Name(result.profile.username);
        }
        if (!result.ok) {
          setProfileFeedback({
            type: 'error',
            text: result.error ?? 'ذخیره پروفایل با خطا مواجه شد.',
            suggestions: result.suggestions,
          });
          return;
        }
        setProfileFeedback({
          type: result.synced ? 'success' : 'info',
          text: result.message ?? 'پروفایل ذخیره شد.',
        });
      } finally {
        setIsProfileSyncing(false);
      }
    },
    [profile, records, player1Name]
  );

  const handleEnsureAutoSynced = useCallback(async () => {
    if (profileRef.current.pendingSync || !profileRef.current.lastSyncedAt) {
      await silentBackgroundSync(profileRef.current, recordsRef.current);
    }
  }, [silentBackgroundSync]);

  const handleSwitchProfileAccount = useCallback(() => {
    if (isNativeAndroidApp()) {
      setProfileFeedback({
        type: 'info',
        text: 'در نسخه اندروید، حساب و امتیازات شما به‌صورت خودکار به این گوشی متصل است.',
      });
      return;
    }
    const oldUsername = profile.username;
    const fresh = switchToNewGuestAccount(profile.avatarId);
    setProfile(fresh);
    if (player1Name === oldUsername) {
      setPlayer1Name('');
    }
    setProfileFeedback({
      type: 'info',
      text: 'حساب مهمان جدید با شناسه یکتا ساخته شد. می‌توانید نام نمایشی دلخواه خود را وارد کنید.',
    });
  }, [profile.username, profile.avatarId, player1Name]);

  const leaderboardModal = (
    <LeaderboardModal
      key={`${leaderboardState.open}-${leaderboardState.tab}`}
      isOpen={leaderboardState.open}
      initialTab={leaderboardState.tab}
      records={records}
      currentPlayerId={profile.id}
      onEnsureSynced={handleEnsureAutoSynced}
      onClose={() => setLeaderboardState((prev) => ({ ...prev, open: false }))}
    />
  );

  const handleCheckForUpdates = useCallback(async () => {
    setIsDropdownOpen(false);
    setIsProfileOpen(false);
    setIsUpdateModalOpen(true);
    setIsCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate();
      setUpdateResult(res);
    } finally {
      setIsCheckingUpdate(false);
    }
  }, []);

  const updateModal = (
    <UpdateModal
      isOpen={isUpdateModalOpen}
      isChecking={isCheckingUpdate}
      result={updateResult}
      onCheckAgain={() => void handleCheckForUpdates()}
      onClose={() => setIsUpdateModalOpen(false)}
    />
  );

  const exitConfirmModal = (
    <ConfirmActionModal
      isOpen={isExitConfirmOpen}
      title="خروج از بازی؟"
      message="آیا می‌خواهید از محیط بازی دیو و لشکر خارج شوید؟"
      confirmLabel="بله، خروج از بازی"
      cancelLabel="انصراف و ماندن"
      variant="danger"
      onConfirm={() => {
        setIsExitConfirmOpen(false);
        void exitNativeApp();
      }}
      onCancel={() => setIsExitConfirmOpen(false)}
    />
  );

  const profileModal = (
    <ProfileModal
      isOpen={isProfileOpen}
      profile={profile}
      records={records}
      isSyncing={isProfileSyncing}
      feedback={profileFeedback}
      appVersion={appVersion}
      latestVersion={latestAvailableVersion}
      hasUpdateAvailable={hasUpdateAvailable}
      onCheckUpdates={() => void handleCheckForUpdates()}
      onClose={() => setIsProfileOpen(false)}
      onSaveProfile={handleSaveProfile}
      onSwitchAccount={handleSwitchProfileAccount}
    />
  );

  const onlineMatchmakingModal = (
    <OnlineMatchmakingModal
      isOpen={onlineLobbyOpen}
      phase={onlineLobbyPhase}
      profile={profile}
      selectedSide={selectedOnlineSide}
      assignedSide={myOnlineSide}
      errorMessage={onlineLobbyError}
      suggestions={onlineLobbySuggestions}
      onSelectSide={(side) => {
        setSelectedOnlineSide(side);
        setHumanSide(side);
      }}
      onStartSearch={handleStartOnlineSearch}
      onCancelSearch={handleCancelOnlineSearch}
      onClose={() => {
        setOnlineLobbyOpen(false);
        setOnlineLobbyPhase('idle');
      }}
    />
  );

  const onlineSummary = useMemo<OnlineMatchSummary | null>(() => {
    if (mode !== 'online' || !onlineMatch || !myOnlineSide || (!gameState.winner && !gameState.isDraw)) {
      return null;
    }
    const isDraw = Boolean(gameState.isDraw && !gameState.winner);
    const isWinner = !isDraw && gameState.winner === myOnlineSide;
    const deltaObj = onlineMatch.rating_delta;
    let ratingDelta: number | undefined;
    let myNewRating: number | undefined = profile.rating;

    const myBcId = getBrainCloudProfileId() ?? profile.id;
    if (deltaObj) {
      if (deltaObj.is_draw) {
        const amDiv = myOnlineSide === 'div';
        ratingDelta = amDiv ? deltaObj.div_delta : deltaObj.lashkar_delta;
        myNewRating = (amDiv ? deltaObj.div_rating : deltaObj.lashkar_rating) ?? profile.rating;
      } else if (deltaObj.winner_id === myBcId) {
        ratingDelta = deltaObj.winner_delta;
        myNewRating = deltaObj.winner_rating ?? profile.rating;
      } else if (deltaObj.loser_id === myBcId) {
        ratingDelta = deltaObj.loser_delta;
        myNewRating = deltaObj.loser_rating ?? profile.rating;
      }
    }

    const fallbackOpponentName =
      myOnlineSide === 'div' ? onlineMatch.player_lashkar_name : onlineMatch.player_div_name;
    const fallbackOpponentRating =
      myOnlineSide === 'div' ? onlineMatch.player_lashkar_rating : onlineMatch.player_div_rating;

    return {
      mySide: myOnlineSide,
      opponentName: onlineOpponent?.username || fallbackOpponentName || 'حریف آنلاین',
      opponentRating: onlineOpponent?.rating ?? fallbackOpponentRating ?? 1000,
      myNewRating,
      ratingDelta,
      isWinner,
      isDraw,
      wasForfeit: gameState.winReason === 'opponent_forfeit',
    };
  }, [mode, onlineMatch, myOnlineSide, gameState.winner, gameState.isDraw, gameState.winReason, profile.id, profile.rating, onlineOpponent]);

  const confirmDialogConfig = useMemo(() => {
    if (!pendingConfirmAction) return null;
    if (mode === 'online' && onlineMatch?.status === 'playing') {
      return {
        title: 'خروج و انصراف از مسابقه آنلاین؟',
        message:
          'خروج از مسابقه آنلاین پیش از پایان، به‌عنوان انصراف ثبت شده و پیروزی با تغییر امتیاز Elo به حریف تعلق می‌گیرد.',
        confirmLabel: 'بله، انصراف و خروج',
        variant: 'danger' as const,
      };
    }
    if (pendingConfirmAction === 'restart') {
      return {
        title: mode === 'stages' ? 'شروع مجدد مرحله؟' : 'شروع مجدد بازی؟',
        message:
          'آیا مطمئن هستید که می‌خواهید بازی فعلی را از نو شروع کنید؟ حرکات انجام‌شده در این دست پاک خواهند شد.',
        confirmLabel: 'بله، از نو شروع کن',
        variant: 'warning' as const,
      };
    }
    if (pendingConfirmAction === 'home') {
      return {
        title: 'بازگشت به صفحه اولیه؟',
        message:
          'آیا مطمئن هستید که می‌خواهید بازی فعلی را ترک کرده و به صفحه اولیه برگردید؟ پیشرفت این دست ذخیره نخواهد شد.',
        confirmLabel: 'بله، خروج به صفحه اولیه',
        variant: 'danger' as const,
      };
    }
    if (pendingConfirmAction === 'stages') {
      return {
        title: 'خروج از مرحله فعلی؟',
        message:
          'آیا مطمئن هستید که می‌خواهید این مرحله را رها کرده و به فهرست ۵۰ مرحله برگردید؟',
        confirmLabel: 'بله، بازگشت به مراحل',
        variant: 'danger' as const,
      };
    }
    return {
      title: 'خروج از بازی فعلی؟',
      message:
        'آیا مطمئن هستید که می‌خواهید بازی فعلی را ترک کرده و به منوی تنظیمات برگردید؟',
      confirmLabel: 'بله، خروج به منو',
      variant: 'danger' as const,
    };
  }, [pendingConfirmAction, mode, onlineMatch?.status]);

  if (screen === 'setup') {
    return (
      <>
        <SetupWizard
          step={setupStep}
          mode={mode}
          humanSide={humanSide}
          difficulty={difficulty}
          player1Name={player1Name}
          player2Name={player2Name}
          player1Side={player1Side}
          profile={profile}
          isProfileSyncing={isProfileSyncing}
          onStepChange={setSetupStep}
          onModeChange={setMode}
          onHumanSideChange={setHumanSide}
          onDifficultyChange={setDifficulty}
          onPlayer1NameChange={setPlayer1Name}
          onPlayer2NameChange={setPlayer2Name}
          onSwapTwoPlayerSides={() =>
            setPlayer1Side((prev) => (prev === 'lashkar' ? 'div' : 'lashkar'))
          }
          onOpenProfile={handleOpenProfile}
          onOpenOnlinePlay={handleOpenOnlinePlay}
          onOpenRules={() => setActiveInfoDialog('rules')}
          onOpenAboutZavareh={() => setActiveInfoDialog('zavareh')}
          onOpenLeaderboard={() =>
            setLeaderboardState({ open: true, tab: 'stages' })
          }
          onOpenStages={handleOpenStageList}
          appVersion={appVersion}
          latestVersion={latestAvailableVersion}
          hasUpdateAvailable={hasUpdateAvailable}
          onCheckUpdates={() => void handleCheckForUpdates()}
          onStartGame={handleStartMatch}
        />
        {infoDialogModal}
        {leaderboardModal}
        {profileModal}
        {onlineMatchmakingModal}
        {updateModal}
        {exitConfirmModal}
      </>
    );
  }

  if (screen === 'stage-select') {
    return (
      <>
        <StageSelectView
          records={records}
          playerName={player1Name}
          onPlayerNameChange={setPlayer1Name}
          onSelectStage={handleStartStage}
          onBack={() => {
            setSetupStep('mode');
            setScreen('setup');
          }}
          onOpenLeaderboard={() =>
            setLeaderboardState({ open: true, tab: 'stages' })
          }
        />
        {infoDialogModal}
        {leaderboardModal}
        {profileModal}
        {onlineMatchmakingModal}
        {updateModal}
        {exitConfirmModal}
      </>
    );
  }

  const stageMovesLeft = activeStage
    ? Math.max(0, activeStage.maxMoves - stageMovesUsed)
    : 0;

  return (
    <div className="relative h-dvh w-full overflow-hidden flex flex-col text-stone-900">
      <ZavarehBackdrop subtle />

      {/* Compact Touch-First Header with App Logo, Quick Home & Dropdown Menu */}
      <header className="shrink-0 z-30 border-b border-stone-900/10 bg-[#FAF6EE]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-2">
          {/* App Logo & Title */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-amber-700/45 bg-[#362116] shrink-0 shadow-sm">
              {!logoFailed ? (
                <img
                  src={LOGO_URL}
                  alt="لوگوی دیو و لشکر"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-amber-300">
                  <Shield className="w-4 h-4" />
                </div>
              )}
            </div>
            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900 whitespace-nowrap shrink-0">
                دیو و لشکر
              </h1>
              <span className="hidden sm:inline text-xs text-stone-600 truncate">
                {mode === 'stages' && activeStage
                  ? `مرحله ${toPersianNumber(activeStage.id)} از ۵۰ · ${activeStage.title}`
                  : mode === 'online'
                  ? `مسابقه آنلاین · حریف: ${onlineOpponent?.username || 'حریف آنلاین'}`
                  : 'بازی سنتی شهر زواره'}
              </span>
            </div>
          </div>

          {/* Right Controls: Quick Home + Menu */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => requestGuardedAction('home')}
              aria-label="بازگشت به صفحه اولیه"
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-xs font-semibold text-stone-800 transition-all cursor-pointer whitespace-nowrap"
            >
              <Home className="w-4 h-4 text-teal-800 shrink-0" />
              <span className="hidden sm:inline">صفحه اولیه</span>
            </button>

            <div className="relative shrink-0" ref={dropdownRef}>
              <button
                type="button"
                aria-expanded={isDropdownOpen}
                aria-haspopup="menu"
                onClick={() => setIsDropdownOpen((prev) => !prev)}
                className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-xs sm:text-sm font-semibold text-stone-900 transition-all cursor-pointer whitespace-nowrap"
              >
                <Menu className="w-4 h-4" />
                <span>منو</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    isDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isDropdownOpen && (
                <div
                  role="menu"
                  className="animate-panel-enter absolute left-0 mt-2 w-60 rounded-2xl bg-[#FAF6EE] border border-stone-900/15 shadow-xl py-1.5 z-50 overflow-hidden"
                >
                  {mode !== 'online' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => requestGuardedAction('restart')}
                      className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                    >
                      <RotateCcw className="w-4 h-4 text-teal-800 shrink-0" />
                      <span>{mode === 'stages' ? 'شروع مجدد مرحله' : 'شروع مجدد بازی'}</span>
                    </button>
                  )}

                  {mode === 'stages' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => requestGuardedAction('stages')}
                      className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                    >
                      <Layers className="w-4 h-4 text-amber-800 shrink-0" />
                      <span>فهرست ۵۰ مرحله</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleOpenProfile}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <User className="w-4 h-4 text-teal-800 shrink-0" />
                    <span>پروفایل و حساب آنلاین</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsDropdownOpen(false);
                      setLeaderboardState({
                        open: true,
                        tab:
                          mode === 'online'
                            ? 'online'
                            : mode === 'stages'
                            ? 'stages'
                            : 'competitive',
                      });
                    }}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <Trophy className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>جدول امتیازات و رکوردها</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsDropdownOpen(false);
                      setActiveInfoDialog('rules');
                    }}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <BookOpen className="w-4 h-4 text-amber-800 shrink-0" />
                    <span>راهنمای بازی</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsDropdownOpen(false);
                      setActiveInfoDialog('zavareh');
                    }}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <Landmark className="w-4 h-4 text-teal-800 shrink-0" />
                    <span>درباره زواره</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSoundEnabled((prev) => !prev);
                      setIsDropdownOpen(false);
                    }}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-stone-700 shrink-0" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-stone-500 shrink-0" />
                    )}
                    <span>{soundEnabled ? 'قطع صدای بازی' : 'روشن کردن صدا'}</span>
                  </button>

                  <PWAInstallButton
                    variant="menu"
                    onTriggered={() => setIsDropdownOpen(false)}
                  />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleCheckForUpdates()}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between gap-2.5 text-sm font-medium text-stone-800 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <RefreshCw className="w-4 h-4 text-teal-800 shrink-0" />
                      <span className="truncate">بررسی به‌روزرسانی</span>
                    </span>
                    {hasUpdateAvailable && (
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-600 shrink-0" aria-label="نسخه جدید موجود است" />
                    )}
                  </button>

                  <div className="my-1 border-t border-stone-900/10" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => requestGuardedAction('menu')}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-stone-700 hover:bg-stone-900/6 active:bg-stone-900/10 transition-colors cursor-pointer text-right"
                  >
                    <Layers className="w-4 h-4 text-stone-600 shrink-0" />
                    <span>تغییر حالت بازی</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => requestGuardedAction('home')}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-red-800 hover:bg-red-900/6 active:bg-red-900/10 transition-colors cursor-pointer text-right"
                  >
                    <Home className="w-4 h-4 text-red-700 shrink-0" />
                    <span>بازگشت به صفحه اولیه</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Locked to Remaining Viewport */}
      <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto px-2.5 sm:px-5 py-2 sm:py-3 flex flex-col justify-between gap-2 overflow-hidden">
        {/* Compact Single-Strip HUD for Mobile Phones (< md) */}
        <section
          aria-label="وضعیت سریع بازی"
          className="md:hidden shrink-0 rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3 py-1.5 flex items-center justify-between gap-2 text-xs min-w-0"
        >
          {mode === 'online' ? (
            <>
              <div className="flex items-center gap-1.5 font-bold min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                    isGameEnded
                      ? 'bg-stone-200 text-stone-800'
                      : isMyOnlineTurn
                      ? 'bg-teal-800 text-white'
                      : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {gameState.isDraw ? 'مساوی' : gameState.winner ? 'پایان' : isMyOnlineTurn ? 'نوبت شما' : 'نوبت حریف'}
                </span>
                <span className="inline-flex items-center gap-1 text-stone-800 truncate">
                  {myOnlineSide === 'lashkar' ? (
                    <Shield className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 text-red-700 shrink-0" />
                  )}
                  <span className="truncate">
                    شما: {myOnlineSide === 'lashkar' ? 'لشکر' : 'دیو'}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 tabular-nums shrink-0 min-w-0">
                {onlineConnectionState !== 'connected' && (
                  <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-label="بازبینی اتصال" />
                )}
                <span className="text-stone-700 font-semibold truncate max-w-[115px]">
                  {onlineOpponent?.username || 'حریف'}
                </span>
                <span className="text-stone-300" aria-hidden="true">|</span>
                <strong className="text-amber-900">
                  {toPersianNumber(onlineOpponent?.rating ?? 1000)}
                </strong>
              </div>
            </>
          ) : mode === 'stages' && activeStage ? (
            <>
              <div className="flex items-center gap-1.5 font-bold min-w-0">
                <Layers className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="text-stone-900 truncate">
                  مرحله {toPersianNumber(activeStage.id)} · {activeStage.title}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 tabular-nums shrink-0">
                <span>
                  <span className="text-stone-500">باقی: </span>
                  <strong className={stageMovesLeft <= 1 ? 'text-red-800' : 'text-teal-900'}>
                    {toPersianNumber(stageMovesLeft)}
                  </strong>
                </span>
                <span className="text-stone-300" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-0.5 text-stone-700 font-semibold">
                  <Clock className="w-3 h-3 text-teal-800 shrink-0" />
                  <span dir="ltr">{formatDuration(elapsedSeconds)}</span>
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 font-bold min-w-0">
                {gameState.isDraw ? (
                  <span>مساوی</span>
                ) : gameState.winner ? (
                  <span>پایان بازی</span>
                ) : gameState.turn === 'lashkar' ? (
                  <>
                    <Shield className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="text-amber-900 truncate">لشکر ({lashkarName})</span>
                  </>
                ) : (
                  <>
                    <Flame className="w-3.5 h-3.5 text-red-700 shrink-0" />
                    <span className="text-red-900 truncate">دیو ({divName})</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 tabular-nums shrink-0">
                <span>
                  <span className="text-stone-500">مانده: </span>
                  <strong className={remainingLashkar <= 12 ? 'text-red-800' : 'text-amber-900'}>
                    {toPersianNumber(remainingLashkar)}
                  </strong>
                </span>
                <span className="text-stone-300" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-0.5 text-stone-700 font-semibold">
                  <Clock className="w-3 h-3 text-teal-800 shrink-0" />
                  <span dir="ltr">{formatDuration(elapsedSeconds)}</span>
                </span>
              </div>
            </>
          )}
        </section>

        {/* Full 5-Card HUD for Small/Large Tablets & Desktop (md+) */}
        <section
          aria-label="وضعیت فعلی بازی"
          className="hidden md:grid shrink-0 grid-cols-5 gap-3"
        >
          {mode === 'online' ? (
            <>
              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">نقش شما</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-bold text-sm text-stone-900 min-w-0">
                  {myOnlineSide === 'lashkar' ? (
                    <>
                      <Shield className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="text-amber-900 truncate">لشکر · {profile.username || 'شما'}</span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-4 h-4 text-red-700 shrink-0" />
                      <span className="text-red-900 truncate">دیو · {profile.username || 'شما'}</span>
                    </>
                  )}
                </div>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2.5 min-w-0 ${
                  isMyOnlineTurn
                    ? 'bg-teal-900 border-teal-800 text-white'
                    : 'bg-[#FAF6EE]/95 border-stone-900/12 text-stone-900'
                }`}
              >
                <div className={`text-[11px] ${isMyOnlineTurn ? 'text-teal-100' : 'text-stone-500'}`}>
                  وضعیت نوبت
                </div>
                <div className="mt-0.5 font-extrabold text-sm truncate">
                  {gameState.isDraw
                    ? 'مسابقه مساوی شد'
                    : gameState.winner
                    ? 'مسابقه پایان یافت'
                    : isMyOnlineTurn
                    ? 'نوبت شماست'
                    : 'نوبت حریف'}
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">حریف آنلاین</div>
                <div className="mt-0.5 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-bold text-sm text-stone-900 truncate">
                    {onlineOpponent?.username || 'حریف'}
                  </span>
                  <span className="text-xs font-extrabold text-amber-900 tabular-nums shrink-0">
                    {toPersianNumber(onlineOpponent?.rating ?? 1000)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">لشکر باقی‌مانده</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span
                    className={`text-xl font-extrabold ${
                      remainingLashkar <= 12 ? 'text-red-800' : 'text-amber-900'
                    }`}
                  >
                    {toPersianNumber(remainingLashkar)}
                  </span>
                  <span className="text-xs text-stone-500">
                    از {toPersianNumber(startingLashkarCount)} · {toPersianNumber(gameState.moveCount)} حرکت
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500 flex items-center justify-between gap-1">
                  <span>زمان بازی</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-800">
                    {onlineConnectionState === 'connected' ? (
                      <>
                        <Globe className="w-3 h-3" />
                        <span>زنده</span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3 h-3 text-amber-700" />
                        <span className="text-amber-800">بازبینی</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-4 h-4 text-teal-800 shrink-0" />
                  <span dir="ltr" className="text-xl font-extrabold text-stone-900">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </div>
              </div>
            </>
          ) : mode === 'stages' && activeStage ? (
            <>
              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">مرحله فعلی</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-bold text-sm text-stone-900 min-w-0">
                  <Layers className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="truncate">
                    {toPersianNumber(activeStage.id)} · {activeStage.title}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">حرکات باقی‌مانده</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span
                    className={`text-xl font-extrabold ${
                      stageMovesLeft <= 1 ? 'text-red-800' : 'text-teal-900'
                    }`}
                  >
                    {toPersianNumber(stageMovesLeft)}
                  </span>
                  <span className="text-xs text-stone-500">
                    از {toPersianNumber(activeStage.maxMoves)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">زمان بازی</div>
                <div className="mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-4 h-4 text-teal-800 shrink-0" />
                  <span dir="ltr" className="text-xl font-extrabold text-stone-900">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">رکورد طلایی</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xl font-extrabold text-amber-800">
                    {toPersianNumber(activeStage.optimalMoves)}
                  </span>
                  <span className="text-xs text-stone-500">حرکت</span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">بهترین رکورد شما</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums truncate">
                  <span className="text-lg font-extrabold text-stone-900">
                    {records.stageBest[activeStage.id]
                      ? toPersianNumber(records.stageBest[activeStage.id].bestMoves)
                      : '—'}
                  </span>
                  {records.stageBest[activeStage.id] && (
                    <span className="text-xs text-stone-500 truncate">
                      حرکت ·{' '}
                      <span dir="ltr" className="inline-block">
                        {formatDuration(records.stageBest[activeStage.id].bestTimeSeconds)}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">نوبت فعلی</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-bold text-sm text-stone-900 min-w-0">
                  {gameState.isDraw ? (
                    <span>مساوی</span>
                  ) : gameState.winner ? (
                    <span>پایان بازی</span>
                  ) : gameState.turn === 'lashkar' ? (
                    <>
                      <Shield className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="text-amber-900 truncate">لشکر · {lashkarName}</span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-4 h-4 text-red-700 shrink-0" />
                      <span className="text-red-900 truncate">دیو · {divName}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">لشکر باقی‌مانده</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span
                    className={`text-xl font-extrabold ${
                      remainingLashkar <= 12 ? 'text-red-800' : 'text-amber-900'
                    }`}
                  >
                    {toPersianNumber(remainingLashkar)}
                  </span>
                  <span className="text-xs text-stone-500">
                    از {toPersianNumber(startingLashkarCount)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">مهره‌های زده‌شده</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xl font-extrabold text-red-800">
                    {toPersianNumber(gameState.capturedCount)}
                  </span>
                  <span className="text-xs text-stone-500">مهره لشکر</span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">تعداد کل حرکات</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xl font-extrabold text-stone-900">
                    {toPersianNumber(gameState.moveCount)}
                  </span>
                  <span className="text-xs text-stone-500">نوبت</span>
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-stone-500">زمان بازی</div>
                <div className="mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-4 h-4 text-teal-800 shrink-0" />
                  <span dir="ltr" className="text-xl font-extrabold text-stone-900">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Main 2-Column Stage */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-7 items-center">
          {/* Board Column */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center min-h-0 w-full">
            <GameBoard
              board={gameState.board}
              turn={gameState.turn}
              moveCount={gameState.moveCount}
              selected={selected}
              legalMovesFromSelected={legalMovesFromSelected}
              lastMove={gameState.lastMove}
              disabled={
                isGameEnded ||
                stageFailedByMoveLimit ||
                isAITurn ||
                isBoardLockedForOnline
              }
              isStageMode={mode === 'stages'}
              onSelectCell={handleSelectCell}
            />

            {/* Start-of-2P-Game Threefold Repetition Rule Notice */}
            {(mode === 'local' || mode === 'online') &&
              !isGameEnded &&
              showTwoPlayerDrawNotice && (
                <div className="mt-1.5 w-full max-w-[520px] rounded-xl bg-amber-50/95 border border-amber-300/80 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-amber-950 leading-5">
                  <span>
                    قانون بازی دونفره: ۳ بار تکرار وضعیت و حرکت دو بازیکن باعث پایان بازی با نتیجه مساوی و تقسیم امتیازها می‌شود.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTwoPlayerDrawNotice(false)}
                    aria-label="بستن اعلان"
                    className="p-1 rounded-lg text-amber-800 hover:bg-amber-200/60 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

            {/* Compact Live Turn Prompt & Hint Overlay */}
            <div className="mt-1 w-full max-w-[520px] space-y-0.5 text-center px-1 min-w-0">
              <p
                className={`text-[11px] sm:text-xs font-semibold leading-4 ${
                  mode === 'online' && onlineMoveError ? 'text-red-800' : 'text-stone-800'
                }`}
              >
                {helperMessage}
              </p>
              {(mode === 'local' || mode === 'online') && currentRepetitionCount === 2 && !isGameEnded && (
                <p className="rounded-lg bg-amber-100/90 border border-amber-400/70 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold text-amber-950 leading-4">
                  هشدار تکرار حرکت (۲ از ۳): یک بار تکرار دیگر این وضعیت بازی را مساوی می‌کند و امتیازها تقسیم می‌شود.
                </p>
              )}
              {mode === 'stages' && activeStage && showStageHint ? (
                <div className="rounded-xl bg-amber-50 border border-amber-300/70 px-3 py-1 text-[11px] sm:text-xs text-amber-950 leading-4 sm:leading-5">
                  {activeStage.hint}
                </div>
              ) : (
                lastMoveSummary && (
                  <p className="text-[10px] sm:text-[11px] text-teal-900 font-medium leading-4">
                    {lastMoveSummary}
                  </p>
                )
              )}
            </div>

            {/* Thumb-Zone Quick Bar below board */}
            {mode === 'online' ? (
              <div className="mt-2 w-full max-w-[520px] grid grid-cols-2 gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    isGameEnded ? handleOpenOnlinePlay() : requestGuardedAction('menu')
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#FAF6EE]/95 hover:bg-stone-200/60 active:scale-[0.98] text-xs font-semibold text-stone-800 transition-all cursor-pointer min-w-0"
                >
                  <Globe className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                  <span className="truncate">
                    {isGameEnded ? 'جستجوی حریف جدید' : 'انصراف و خروج'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => requestGuardedAction('home')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#FAF6EE]/95 hover:bg-stone-200/60 active:scale-[0.98] text-xs font-semibold text-stone-800 transition-all cursor-pointer min-w-0"
                >
                  <Home className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                  <span className="truncate">صفحه اول</span>
                </button>
              </div>
            ) : (
              <div
                className={`mt-2 w-full max-w-[520px] grid gap-1.5 sm:gap-2 shrink-0 ${
                  mode === 'stages' ? 'grid-cols-4' : 'grid-cols-3'
                }`}
              >
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  className="inline-flex items-center justify-center gap-1 min-h-[42px] px-1.5 sm:px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#FAF6EE]/95 hover:bg-stone-200/60 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed text-[11px] sm:text-xs font-semibold text-stone-800 transition-all cursor-pointer min-w-0"
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">بازگشت</span>
                </button>

                <button
                  type="button"
                  onClick={() => requestGuardedAction('restart')}
                  className="inline-flex items-center justify-center gap-1 min-h-[42px] px-1.5 sm:px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#FAF6EE]/95 hover:bg-stone-200/60 active:scale-[0.98] text-[11px] sm:text-xs font-semibold text-stone-800 transition-all cursor-pointer min-w-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">از نو</span>
                </button>

                {mode === 'stages' && (
                  <button
                    type="button"
                    onClick={() => setShowStageHint((prev) => !prev)}
                    className={`inline-flex items-center justify-center gap-1 min-h-[42px] px-1.5 sm:px-3 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] min-w-0 ${
                      showStageHint
                        ? 'border-amber-700 bg-amber-100 text-amber-950'
                        : 'border-amber-700/25 bg-amber-50/90 hover:bg-amber-100/70 text-amber-900'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">راهنمایی</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => requestGuardedAction(mode === 'stages' ? 'stages' : 'home')}
                  className="inline-flex items-center justify-center gap-1 min-h-[42px] px-1.5 sm:px-3 py-1.5 rounded-xl border border-stone-900/15 bg-[#FAF6EE]/95 hover:bg-stone-200/60 active:scale-[0.98] text-[11px] sm:text-xs font-semibold text-stone-800 transition-all cursor-pointer min-w-0"
                >
                  {mode === 'stages' ? (
                    <>
                      <Layers className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                      <span className="truncate">مراحل</span>
                    </>
                  ) : (
                    <>
                      <Home className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                      <span className="truncate">صفحه اول</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Large Tablets & Desktop Sidebar (internal scroll so outer viewport stays locked) */}
          <div className="hidden lg:flex lg:flex-col lg:col-span-5 h-full max-h-[calc(100dvh-165px)] min-h-0 space-y-2.5">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-900/6 border border-stone-900/10 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('rules')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sidebarTab === 'rules'
                    ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <BookOpen className="w-4 h-4 text-amber-800" />
                <span>راهنمای بازی</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('zavareh')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sidebarTab === 'zavareh'
                    ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Landmark className="w-4 h-4 text-teal-800" />
                <span>درباره زواره</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              {sidebarTab === 'rules' ? <RulesPanel /> : <AboutZavarehPanel />}
            </div>
          </div>
        </div>
      </main>

      {infoDialogModal}
      {leaderboardModal}
      {profileModal}
      {onlineMatchmakingModal}
      {updateModal}

      <ConfirmActionModal
        isOpen={Boolean(confirmDialogConfig)}
        title={confirmDialogConfig?.title ?? ''}
        message={confirmDialogConfig?.message ?? ''}
        confirmLabel={confirmDialogConfig?.confirmLabel ?? ''}
        variant={confirmDialogConfig?.variant ?? 'warning'}
        onConfirm={handleConfirmPendingAction}
        onCancel={() => setPendingConfirmAction(null)}
      />

      {exitConfirmModal}

      <GameOverModal
        mode={mode}
        gameState={gameState}
        lashkarName={lashkarName}
        divName={divName}
        activeStage={activeStage}
        stageMovesUsed={stageMovesUsed}
        elapsedSeconds={elapsedSeconds}
        stageFailedByMoveLimit={stageFailedByMoveLimit}
        isNewRecord={lastWinMeta.isNewRecord}
        stageStars={lastWinMeta.stars}
        recordScore={lastWinMeta.score}
        onlineSummary={onlineSummary}
        onRestart={handleRestart}
        onFindNewOnlineMatch={() => handleOpenOnlinePlay()}
        onNextStage={handleNextStage}
        onOpenStageList={handleOpenStageList}
        onOpenLeaderboard={() =>
          setLeaderboardState({
            open: true,
            tab: mode === 'online' ? 'online' : mode === 'stages' ? 'stages' : 'competitive',
          })
        }
        onBackToMenu={handleBackToHome}
      />
    </div>
  );
}
