import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { WindowControls } from './components/WindowControls';
import { api, licenceConfig } from './lib/ipc';
import { defaultQuickShortcut, isTauriRuntime } from './lib/platform';
import type {
  AppSettings,
  FolderItem,
  HomeData,
  LicenceState,
  PowerInfo,
  QueueSummary,
  RouteName,
  StorageInfo,
} from './lib/types';
import { FoldersScreen } from './screens/FoldersScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlayerScreen } from './screens/PlayerScreen';
import { ProcessingScreen } from './screens/ProcessingScreen';
import { QuickSearchWindow } from './screens/QuickSearchWindow';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SpeedCheckScreen } from './screens/SpeedCheckScreen';
import { UnlockDialog } from './screens/UnlockDialog';
import { WelcomeScreen } from './screens/WelcomeScreen';

const INITIAL_HOME: HomeData = {
  recentSearches: [],
  recentMoments: [],
  collections: [],
  indexedVideoCount: 0,
  indexedImageCount: 0,
  waitingVideoCount: 0,
  folderCount: 0,
};

const INITIAL_QUEUE: QueueSummary = {
  doneVideos: 0,
  totalActiveVideos: 0,
  freeVideoLimit: licenceConfig.freeVideoLimit,
  searchableImages: 0,
  waitingVideos: 0,
  isRunning: false,
  pauseReason: null,
  etaSeconds: null,
  workerStatus: 'OK',
  jobs: [],
};

const INITIAL_SETTINGS: AppSettings = {
  processOnlyWhenPluggedIn: true,
  watchFoldersAutomatically: true,
  startAtLogin: false,
  quickSearchEnabled: true,
  quickSearchShortcut: defaultQuickShortcut(),
  shortcutConflict: null,
  speechModel: 'base',
  languageMode: 'auto',
  tamilOcrEnabled: false,
  hasSeenCloseToTrayNotice: false,
};

const INITIAL_POWER: PowerInfo = {
  hasBattery: false,
  isPluggedIn: true,
  batteryPercent: null,
};

const INITIAL_STORAGE: StorageInfo = {
  speechModelBytes: 0,
  ocrModelBytes: 0,
  indexDbBytes: 0,
  proxyCacheBytes: 0,
  proxyCacheLimitBytes: 2 * 1024 * 1024 * 1024,
  totalBytes: 0,
};

const INITIAL_LICENCE: LicenceState = {
  isUnlocked: false,
  freeVideoLimit: licenceConfig.freeVideoLimit,
  priceLabel: licenceConfig.priceLabel,
  checkoutConfigured:
    Boolean(licenceConfig.checkoutUrl?.trim()) &&
    licenceConfig.priceLabel.trim() !== '' &&
    licenceConfig.priceLabel !== '[YOUR PRICE]',
  maxComputers: licenceConfig.maxComputers,
  activatedDevices: 0,
  maskedKey: null,
  statusMessage: null,
};

export const App: React.FC = () => {
  const isQuickRoute = typeof window !== 'undefined' && window.location.hash === '#quick';

  const [route, setRoute] = useState<RouteName>('welcome');
  const [isFirstRunFlow, setIsFirstRunFlow] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [playerTarget, setPlayerTarget] = useState<{ mediaId: string; startMs: number; query: string } | null>(null);
  const [unlockState, setUnlockState] = useState<{ open: boolean; lockedCount: number }>({
    open: false,
    lockedCount: 0,
  });

  const [homeData, setHomeData] = useState<HomeData>(INITIAL_HOME);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [queue, setQueue] = useState<QueueSummary>(INITIAL_QUEUE);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [power, setPower] = useState<PowerInfo>(INITIAL_POWER);
  const [storage, setStorage] = useState<StorageInfo>(INITIAL_STORAGE);
  const [licence, setLicence] = useState<LicenceState>(INITIAL_LICENCE);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const refreshState = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [h, f, q, st, pw, sto, lic] = await Promise.all([
        api.getHomeData(),
        api.listFolders(),
        api.getQueueSummary(),
        api.getSettings(),
        api.getPowerInfo(),
        api.getStorageInfo(),
        api.getLicenceState(),
      ]);
      setHomeData(h);
      setFolders(f);
      setQueue(q);
      setSettings(st);
      setPower(pw);
      setStorage(sto);
      setLicence(lic);
    } catch {
      // Keep UI responsive even if backend isn't ready
    }
  }, []);

  useEffect(() => {
    if (isQuickRoute) return;
    if (!isTauriRuntime()) return;
    api
      .hasCompletedOnboarding()
      .then((done) => {
        if (done) {
          setIsFirstRunFlow(false);
          setRoute('home');
        }
        return refreshState();
      })
      .catch(() => {});
  }, [isQuickRoute, refreshState]);

  // Listen for Ctrl+F / Cmd+F to jump straight to Search
  useEffect(() => {
    if (isQuickRoute) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (route === 'welcome') return;
        setRoute('search');
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isQuickRoute, route]);

  if (isQuickRoute) {
    return <QuickSearchWindow />;
  }

  const handleChooseFoldersFromWelcome = () => {
    setRoute('folders');
  };

  const handleFoldersContinue = async () => {
    if (isFirstRunFlow) {
      await api.completeOnboarding();
      setIsFirstRunFlow(false);
    }
    setRoute('home');
    refreshState();
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = await api.updateSettings(patch);
    setSettings(next);
  };

  const handleToggleFolder = async (id: string, enabled: boolean) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, enabled } : f)));
    await api.toggleFolder(id, enabled);
    refreshState();
  };

  const handleAddFolder = async (path: string) => {
    if (!isTauriRuntime()) return;
    try {
      await api.addFolder(path);
      refreshState();
    } catch {
      // Backend reports invalid or refused paths via folder status
    }
  };

  const handleBrowseFolder = async () => {
    const picked = await api.pickFolderDialog();
    if (picked) {
      await handleAddFolder(picked);
    }
  };

  const handleRemoveFolder = async (id: string) => {
    await api.removeFolder(id);
    setFolders((prev) => prev.filter((f) => f.id !== id));
    refreshState();
  };

  const handleSearchFromHome = (q: string) => {
    setSearchQuery(q);
    setRoute('search');
    window.setTimeout(() => searchInputRef.current?.focus(), 40);
  };

  const handleOpenFullPlayer = (mediaId: string, startMs: number, query = '') => {
    setPlayerTarget({ mediaId, startMs, query });
    setRoute('player');
  };

  const handleProcessNow = async () => {
    await api.startProcessing(true);
    refreshState();
  };

  const handlePauseProcessing = async () => {
    await api.pauseProcessing();
    refreshState();
  };

  if (route === 'welcome') {
    return <WelcomeScreen onChooseFolders={handleChooseFoldersFromWelcome} />;
  }

  if (route === 'player' && playerTarget) {
    return (
      <PlayerScreen
        mediaId={playerTarget.mediaId}
        initialMs={playerTarget.startMs}
        query={playerTarget.query}
        onBack={() => setRoute('search')}
      />
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        route={route}
        queue={queue}
        onNavigate={(next) => {
          setRoute(next);
          if (next === 'home' || next === 'processing' || next === 'settings' || next === 'folders') {
            refreshState();
          }
        }}
        onProcessNow={handleProcessNow}
      />
      <WindowControls tone="dark" />

      <div className="app-main">
        {route === 'home' && (
          <HomeScreen
            data={homeData}
            onSearch={handleSearchFromHome}
            onOpenMoment={(mediaId, startMs) => handleOpenFullPlayer(mediaId, startMs, '')}
            onOpenFolders={() => setRoute('folders')}
            onOpenProcessing={() => setRoute('processing')}
          />
        )}

        {route === 'search' && (
          <SearchScreen
            query={searchQuery}
            onQueryChange={setSearchQuery}
            onOpenFullPlayer={handleOpenFullPlayer}
            onOpenUnlock={(lockedCount) => setUnlockState({ open: true, lockedCount })}
            onProcessNow={() => {
              handleProcessNow();
              setRoute('processing');
            }}
            onOpenFolders={() => setRoute('folders')}
            searchInputRef={searchInputRef}
          />
        )}

        {route === 'folders' && (
          <FoldersScreen
            folders={folders}
            settings={settings}
            power={power}
            freeVideoLimit={licence.freeVideoLimit}
            isFirstRunFlow={isFirstRunFlow}
            onToggleFolder={handleToggleFolder}
            onAddFolder={handleAddFolder}
            onBrowseFolder={handleBrowseFolder}
            onRemoveFolder={handleRemoveFolder}
            onUpdateSettings={handleUpdateSettings}
            onContinue={handleFoldersContinue}
          />
        )}

        {route === 'processing' && (
          <ProcessingScreen
            queue={queue}
            onStart={handleProcessNow}
            onPause={handlePauseProcessing}
            onSkip={async (jobId) => {
              await api.skipJob(jobId);
              refreshState();
            }}
            onRetry={async (jobId) => {
              await api.retryJob(jobId);
              refreshState();
            }}
            onOpen={(mediaId) => handleOpenFullPlayer(mediaId, 0, searchQuery)}
          />
        )}

        {route === 'settings' && (
          <SettingsScreen
            settings={settings}
            power={power}
            storage={storage}
            licence={licence}
            onUpdateSettings={handleUpdateSettings}
            onClearIndex={async () => {
              await api.clearSearchIndex();
              refreshState();
            }}
            onRemoveAllData={async () => {
              await api.removeAllData();
              setIsFirstRunFlow(true);
              setRoute('welcome');
            }}
            onOpenUnlock={() => setUnlockState({ open: true, lockedCount: 0 })}
            onDeactivateLicence={async () => {
              const next = await api.deactivateLicence();
              setLicence(next);
            }}
            onOpenSpeedCheck={import.meta.env.DEV ? () => setRoute('speedcheck') : undefined}
          />
        )}

        {import.meta.env.DEV && route === 'speedcheck' && (
          <SpeedCheckScreen onBack={() => setRoute('settings')} />
        )}
      </div>

      <UnlockDialog
        open={unlockState.open}
        lockedMatchCount={unlockState.lockedCount}
        licence={licence}
        onClose={() => setUnlockState({ open: false, lockedCount: 0 })}
        onLicenceUpdated={(next) => setLicence(next)}
      />
    </div>
  );
};

export default App;
