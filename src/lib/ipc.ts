import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import licenceConfigJson from '../../config/licence.json';
import { isTauriRuntime, defaultQuickShortcut } from './platform';
import type {
  AppSettings,
  FolderItem,
  HomeData,
  LicenceConfig,
  LicenceState,
  MediaDetail,
  PowerInfo,
  QueueSummary,
  SearchFilter,
  SearchResponse,
  SpeedCheckResult,
  StorageInfo,
} from './types';

export const licenceConfig = licenceConfigJson as LicenceConfig;

function emptySettings(): AppSettings {
  return {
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
}

function emptyQueue(): QueueSummary {
  return {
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
    readyLatest: 0,
    latestTotal: 0,
  };
}

function emptyLicence(): LicenceState {
  const configured =
    Boolean(licenceConfig.checkoutUrl?.trim()) &&
    licenceConfig.priceLabel.trim() !== '' &&
    licenceConfig.priceLabel !== '[YOUR PRICE]';
  return {
    isUnlocked: false,
    freeVideoLimit: licenceConfig.freeVideoLimit,
    priceLabel: licenceConfig.priceLabel,
    checkoutConfigured: configured,
    maxComputers: licenceConfig.maxComputers,
    activatedDevices: 0,
    maskedKey: null,
    statusMessage: null,
  };
}

export function resolveLocalFileSrc(path: string | null): string | null {
  if (!path) return null;
  if (!isTauriRuntime()) return null;
  try {
    return convertFileSrc(path);
  } catch {
    return null;
  }
}

export const api = {
  async hasCompletedOnboarding(): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return invoke<boolean>('has_completed_onboarding');
  },

  async completeOnboarding(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('complete_onboarding');
  },

  async getHomeData(): Promise<HomeData> {
    if (!isTauriRuntime()) {
      return {
        recentSearches: [],
        recentMoments: [],
        jumpBack: [],
        indexedVideoCount: 0,
        indexedImageCount: 0,
        waitingVideoCount: 0,
        folderCount: 0,
        readyLatest: 0,
        latestTotal: 0,
      };
    }
    return invoke<HomeData>('get_home_data');
  },

  async listFolders(): Promise<FolderItem[]> {
    if (!isTauriRuntime()) return [];
    return invoke<FolderItem[]>('list_folders');
  },

  async addFolder(path: string): Promise<FolderItem> {
    return invoke<FolderItem>('add_folder', { path });
  },

  async toggleFolder(id: string, enabled: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('toggle_folder', { id, enabled });
  },

  async removeFolder(id: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('remove_folder', { id });
  },

  async excludeSubfolder(folderId: string, subfolderPath: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('exclude_subfolder', { folderId, subfolderPath });
  },

  async pickFolderDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    return invoke<string | null>('pick_folder_dialog');
  },

  async pickVideoDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    return invoke<string | null>('pick_video_dialog');
  },

  async search(query: string, filter: SearchFilter, searchId: number): Promise<SearchResponse> {
    if (!isTauriRuntime()) {
      return {
        query,
        filter,
        totalHits: 0,
        totalFiles: 0,
        groups: [],
        lockedMatchCount: 0,
        waitingVideoCount: 0,
        usedTypoFallback: false,
        elapsedMs: 0,
      };
    }
    return invoke<SearchResponse>('search_media', { query, filter, searchId });
  },

  async getMediaDetail(mediaId: string): Promise<MediaDetail> {
    return invoke<MediaDetail>('get_media_detail', { mediaId });
  },

  async ensurePlayableSource(mediaId: string, startMs: number): Promise<{ url: string; isPreparingProxy: boolean }> {
    if (!isTauriRuntime()) return { url: '', isPreparingProxy: false };
    return invoke('ensure_playable_source', { mediaId, startMs });
  },

  async preparePlaybackProxy(mediaId: string): Promise<string> {
    return invoke<string>('prepare_playback_proxy', { mediaId });
  },

  async recordRecentMoment(mediaId: string, timestampMs: number, snippet: string, kind: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('record_recent_moment', { mediaId, timestampMs, snippet, kind });
  },

  async getQueueSummary(): Promise<QueueSummary> {
    if (!isTauriRuntime()) return emptyQueue();
    return invoke<QueueSummary>('get_queue_summary');
  },

  async startProcessing(overrideBattery: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('start_processing', { overrideBattery });
  },

  async pauseProcessing(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('pause_processing');
  },

  async skipJob(jobId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('skip_job', { jobId });
  },

  async retryJob(jobId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('retry_job', { jobId });
  },

  async getSettings(): Promise<AppSettings> {
    if (!isTauriRuntime()) return emptySettings();
    return invoke<AppSettings>('get_settings');
  },

  async updateSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
    if (!isTauriRuntime()) return { ...emptySettings(), ...settings };
    return invoke<AppSettings>('update_settings', { patch: settings });
  },

  async getPowerInfo(): Promise<PowerInfo> {
    if (!isTauriRuntime()) {
      return { hasBattery: false, isPluggedIn: true, batteryPercent: null };
    }
    return invoke<PowerInfo>('get_power_info');
  },

  async getStorageInfo(): Promise<StorageInfo> {
    if (!isTauriRuntime()) {
      return {
        speechModelBytes: 0,
        ocrModelBytes: 0,
        indexDbBytes: 0,
        previewBytes: 0,
        proxyCacheBytes: 0,
        proxyCacheLimitBytes: 2 * 1024 * 1024 * 1024,
        totalBytes: 0,
      };
    }
    return invoke<StorageInfo>('get_storage_info');
  },

  async clearSearchIndex(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('clear_search_index');
  },

  async removeAllData(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('remove_all_data');
  },

  async saveProblemReport(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    return invoke<string | null>('save_problem_report');
  },

  async revealInFileManager(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('reveal_in_file_manager', { path });
  },

  async shareClip(mediaId: string, centerMs: number): Promise<string> {
    return invoke<string>('share_clip_15s', { mediaId, centerMs });
  },

  async copyText(text: string): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke('copy_text', { text });
        return;
      } catch {
        // Fallback to browser clipboard API
      }
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
  },

  async getLicenceState(): Promise<LicenceState> {
    if (!isTauriRuntime()) return emptyLicence();
    return invoke<LicenceState>('get_licence_state');
  },

  async activateLicence(key: string): Promise<LicenceState> {
    return invoke<LicenceState>('activate_licence', { key });
  },

  async deactivateLicence(): Promise<LicenceState> {
    return invoke<LicenceState>('deactivate_licence');
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!url) return;
    if (isTauriRuntime()) {
      return invoke('open_external_url', { url });
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async openFromQuickSearch(mediaId: string, startMs: number): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('open_from_quick_search', { mediaId, startMs });
  },

  async hideQuickSearch(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('hide_quick_search');
  },

  async windowMinimize(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('window_minimize');
  },

  async windowToggleMaximize(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('window_toggle_maximize');
  },

  async windowClose(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke('window_close');
  },

  async runSpeedCheck(filePath: string): Promise<SpeedCheckResult[]> {
    return invoke<SpeedCheckResult[]>('run_speed_check', { filePath });
  },
};
