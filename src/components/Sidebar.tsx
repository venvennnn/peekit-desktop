import React from 'react';
import { isMacOS } from '../lib/platform';
import type { QueueSummary, RouteName } from '../lib/types';
import {
  FolderIcon,
  HomeIcon,
  LockIcon,
  LogoMark,
  ProcessingIcon,
  SearchIcon,
  SettingsIcon,
} from './Icons';
import { ProgressRing } from './ProgressRing';

interface SidebarProps {
  route: RouteName;
  queue: QueueSummary;
  onNavigate: (route: RouteName) => void;
  onProcessNow: () => void;
}

const NAV_ITEMS: { id: RouteName; label: string; Icon: React.FC<{ color?: string }> }[] = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'search', label: 'Search', Icon: SearchIcon },
  { id: 'folders', label: 'Folders', Icon: FolderIcon },
  { id: 'processing', label: 'Processing', Icon: ProcessingIcon },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
];

export const Sidebar: React.FC<SidebarProps> = ({ route, queue, onNavigate, onProcessNow }) => {
  const activeRoute = route === 'player' ? 'search' : route;
  const total = Math.max(queue.totalActiveVideos, 0);
  const done = Math.min(queue.doneVideos, total);

  let statusSubtitle = 'Ready to search';
  if (queue.workerStatus === 'STOPPED') {
    statusSubtitle = 'Helper stopped';
  } else if (queue.isRunning) {
    statusSubtitle = 'Processing videos';
  } else if (queue.pauseReason === 'BATTERY') {
    statusSubtitle = 'Paused on battery';
  } else if (queue.pauseReason === 'LOW_BATTERY') {
    statusSubtitle = 'Battery under 20%';
  } else if (queue.pauseReason === 'DISK_FULL') {
    statusSubtitle = 'Disk full';
  } else if (total === 0) {
    statusSubtitle = 'Pick a folder to start';
  } else if (done < total) {
    statusSubtitle = `${total - done} waiting`;
  }

  return (
    <aside className={`sidebar${isMacOS() ? ' is-macos' : ''}`}>
      <div className="sidebar-glow" aria-hidden="true" />
      <div className="sidebar-brand" data-tauri-drag-region>
        <LogoMark />
        <span className="sidebar-brand-text">Momentiko</span>
      </div>

      <nav aria-label="Main" className="sidebar-nav">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isCurrent = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              className="nav-item"
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={label}
              title={label}
              onClick={() => onNavigate(id)}
            >
              <Icon color={isCurrent ? '#0C1B4D' : '#FFFFFF'} />
              <span className="nav-label">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-status-card">
        <div className="sidebar-status-top">
          <ProgressRing done={done} total={Math.max(total, 1)} size={46} />
          <div className="sidebar-status-copy">
            <div className="sidebar-status-title tabular">
              {total > 0 ? `${done} of ${total} videos` : 'No videos yet'}
            </div>
            <div className="sidebar-status-sub">{statusSubtitle}</div>
          </div>
        </div>
        {total > 0 && done < total && (
          <button
            type="button"
            className="sidebar-status-cta"
            onClick={() => {
              onProcessNow();
              onNavigate('processing');
            }}
          >
            Process now
          </button>
        )}
      </div>

      <div className="sidebar-privacy">
        <LockIcon size={16} color="#FFD23F" />
        <span className="sidebar-privacy-text">Stays on this computer</span>
      </div>
    </aside>
  );
};
