export type RouteName = 'welcome' | 'search' | 'library' | 'settings' | 'player' | 'speedcheck';

export type MediaType = 'video' | 'image';

export type MatchKind = 'spoken' | 'screen' | 'image';

export type SearchFilter = 'all' | 'spoken' | 'screen' | 'image';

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
  kind: MatchKind | string;
  startMs: number;
  endMs: number;
  text: string;
  bbox?: { x: number; y: number; w: number; h: number } | null;
}

export interface SearchResultGroup {
  mediaId: string;
  path: string;
  name: string;
  folderName: string;
  type: MediaType | string;
  durationMs: number;
  thumbnailPath: string | null;
  availability: string;
  hits: SearchMatchHit[];
  bestHit: SearchMatchHit;
  isLocked: boolean;
  width?: number;
  height?: number;
}

export interface SearchResponse {
  query: string;
  filter: string;
  totalHits: number;
  totalFiles: number;
  groups: SearchResultGroup[];
  lockedMatchCount: number;
  waitingVideoCount: number;
  usedTypoFallback: boolean;
  elapsedMs: number;
  filterCounts?: { all: number; spoken: number; screen: number; image: number };
}

export interface SpeechWord {
  startMs: number;
  endMs: number;
  text: string;
  position: number;
}

export interface TranscriptSegment {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  language: string | null;
  bbox: { x: number; y: number; w: number; h: number } | null;
  words?: SpeechWord[];
}

export interface MediaDetail {
  id: string;
  path: string;
  name: string;
  folderName: string;
  type: string;
  durationMs: number;
  sizeBytes: number;
  modifiedAt: string;
  thumbnailPath: string | null;
  playbackUrl: string | null;
  isPreparingProxy: boolean;
  availability: string;
  speechSegments: TranscriptSegment[];
  screenTexts: TranscriptSegment[];
  audioLevels: number[];
  previewFrames?: { atMs: number; path: string }[];
  width?: number;
  height?: number;
}

export interface RecentMoment {
  mediaId: string;
  name: string;
  timestampMs: number;
  snippet: string;
  kind: string;
  thumbnailPath: string | null;
  durationMs?: number;
}

export interface RecentSearch {
  text: string;
  searchedAt: string;
}

export interface JumpCard {
  mediaId: string;
  name: string;
  type: string;
  durationMs: number;
  thumbnailPath: string | null;
  atMs: number;
  snippet: string;
  kind: string;
  width?: number;
  height?: number;
}

export interface HomeData {
  recentSearches: RecentSearch[];
  recentMoments: RecentMoment[];
  jumpBack: JumpCard[];
  indexedVideoCount: number;
  indexedImageCount: number;
  waitingVideoCount: number;
  folderCount: number;
  readyLatest: number;
  latestTotal: number;
}

export interface IndexJobRow {
  id: string;
  mediaId: string;
  name: string;
  folderName: string;
  type: string;
  durationMs: number;
  stage: string;
  status: string;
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
  pauseReason: string | null;
  etaSeconds: number | null;
  workerStatus: string;
  jobs: IndexJobRow[];
  readyLatest: number;
  latestTotal: number;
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
  previewBytes: number;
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
  speechModel: string;
  languageMode: string;
  tamilOcrEnabled: boolean;
  hasSeenCloseToTrayNotice: boolean;
}

export interface LicenceConfig {
  provider: string;
  mode: string;
  priceLabel: string;
  checkoutUrl: string;
  productId: string;
  maxComputers: number;
  freeVideoLimit: number;
  updatesUrl: string;
}

export interface SpeedCheckResult {
  filePath: string;
  model: string;
  elapsedMs: number;
  peakMemoryMb: number;
  usedGpu: boolean;
  gpuBackend: string;
  transcript: string;
}

export interface LibraryCard {
  mediaId: string;
  name: string;
  type: string;
  durationMs: number;
  thumbnailPath: string | null;
  status: string;
  progress: number;
  positionMs: number;
}
