export type RouteName =
  | 'welcome'
  | 'home'
  | 'search'
  | 'folders'
  | 'processing'
  | 'settings'
  | 'player'
  | 'speedcheck';

export type MediaType = 'video' | 'image';

export type MatchKind = 'spoken' | 'screen' | 'image';

export type SearchFilter = 'All' | 'Videos' | 'Spoken Audio' | 'On-Screen Text' | 'Images';

export type JobStatus = 'WAITING' | 'RUNNING' | 'PAUSED' | 'DONE' | 'FAILED' | 'SKIPPED';

export type FolderStatus = 'READY' | 'MISSING' | 'ACCESS_REFUSED' | 'SCANNING';

export type SpeechModel = 'base' | 'small';

export type LanguageMode = 'auto' | 'en' | 'hi' | 'en-hi';

export interface FolderItem {
  id: string;
  path: string;
  name: string;
  enabled: boolean;
  excludedSubfolders: string[];
  status: FolderStatus;
  lastCheckedAt: string | null;
  videoCount: number;
  imageCount: number;
  cloudSkippedCount: number;
  thumbnailPath: string | null;
  isSuggested: boolean;
}

export interface SearchMatchHit {
  id: string;
  kind: MatchKind;
  startMs: number;
  endMs: number;
  text: string;
  /** Optional bounding box for image/screen-text highlights (normalized 0..1) */
  bbox?: { x: number; y: number; w: number; h: number } | null;
}

export interface SearchResultGroup {
  mediaId: string;
  path: string;
  name: string;
  folderName: string;
  type: MediaType;
  durationMs: number;
  thumbnailPath: string | null;
  availability: 'available' | 'missing' | 'moved' | 'unsupported';
  hits: SearchMatchHit[];
  bestHit: SearchMatchHit;
  isLocked: boolean;
}

export interface SearchResponse {
  query: string;
  filter: SearchFilter;
  totalHits: number;
  totalFiles: number;
  groups: SearchResultGroup[];
  lockedMatchCount: number;
  waitingVideoCount: number;
  usedTypoFallback: boolean;
  elapsedMs: number;
}

export interface TranscriptSegment {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  language?: string | null;
  bbox?: { x: number; y: number; w: number; h: number } | null;
}

export interface MediaDetail {
  id: string;
  path: string;
  name: string;
  folderName: string;
  type: MediaType;
  durationMs: number;
  sizeBytes: number;
  modifiedAt: string;
  thumbnailPath: string | null;
  playbackUrl: string | null;
  isPreparingProxy: boolean;
  availability: 'available' | 'missing' | 'moved' | 'unsupported';
  speechSegments: TranscriptSegment[];
  screenTexts: TranscriptSegment[];
  audioLevels: number[];
}

export interface RecentMoment {
  mediaId: string;
  name: string;
  timestampMs: number;
  snippet: string;
  kind: MatchKind;
  thumbnailPath: string | null;
}

export interface RecentSearch {
  text: string;
  searchedAt: string;
}

export interface CollectionCard {
  folderId: string;
  name: string;
  videoCount: number;
  imageCount: number;
  thumbnailPath: string | null;
  tone: 'coral' | 'mint' | 'cobalt' | 'blue';
}

export interface HomeData {
  recentSearches: RecentSearch[];
  recentMoments: RecentMoment[];
  collections: CollectionCard[];
  indexedVideoCount: number;
  indexedImageCount: number;
  waitingVideoCount: number;
  folderCount: number;
}

export interface IndexJobRow {
  id: string;
  mediaId: string;
  name: string;
  folderName: string;
  type: MediaType;
  durationMs: number;
  stage: 'PROBE' | 'SPEECH' | 'OCR' | 'DONE';
  status: JobStatus;
  positionMs: number;
  progressPercent: number;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  thumbnailPath: string | null;
  isNext: boolean;
}

export interface QueueSummary {
  doneVideos: number;
  totalActiveVideos: number;
  freeVideoLimit: number;
  searchableImages: number;
  waitingVideos: number;
  isRunning: boolean;
  pauseReason: 'BATTERY' | 'LOW_BATTERY' | 'USER' | 'BUSY' | 'DISK_FULL' | null;
  etaSeconds: number | null;
  workerStatus: 'OK' | 'STOPPED';
  jobs: IndexJobRow[];
}

export interface PowerInfo {
  hasBattery: boolean;
  isPluggedIn: boolean;
  batteryPercent: number | null;
}

export interface StorageInfo {
  speechModelBytes: number;
  ocrModelBytes: number;
  indexDbBytes: number;
  proxyCacheBytes: number;
  proxyCacheLimitBytes: number;
  totalBytes: number;
}

export interface LicenceState {
  isUnlocked: boolean;
  freeVideoLimit: number;
  priceLabel: string;
  checkoutConfigured: boolean;
  maxComputers: number;
  activatedDevices: number;
  maskedKey: string | null;
  statusMessage: string | null;
}

export interface AppSettings {
  processOnlyWhenPluggedIn: boolean;
  watchFoldersAutomatically: boolean;
  startAtLogin: boolean;
  quickSearchEnabled: boolean;
  quickSearchShortcut: string;
  shortcutConflict: string | null;
  speechModel: SpeechModel;
  languageMode: LanguageMode;
  tamilOcrEnabled: boolean;
  hasSeenCloseToTrayNotice: boolean;
}

export interface SpeedCheckResult {
  filePath: string;
  model: SpeechModel;
  elapsedMs: number;
  peakMemoryMb: number;
  usedGpu: boolean;
  gpuBackend: string;
  transcript: string;
}

export interface LicenceConfig {
  provider: string;
  mode: 'test' | 'live';
  priceLabel: string;
  checkoutUrl: string;
  productId: string;
  maxComputers: number;
  freeVideoLimit: number;
  updatesUrl: string;
}
