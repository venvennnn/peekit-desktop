import React, { useState } from 'react';
import { AlertIcon, FolderIcon, PlugIcon, PlusIcon, RefreshIcon } from '../components/Icons';
import { Switch } from '../components/Switch';
import { resolveLocalFileSrc } from '../lib/ipc';
import type { AppSettings, FolderItem, PowerInfo } from '../lib/types';

interface FoldersScreenProps {
  folders: FolderItem[];
  settings: AppSettings;
  power: PowerInfo;
  freeVideoLimit: number;
  isFirstRunFlow: boolean;
  onToggleFolder: (id: string, enabled: boolean) => void;
  onAddFolder: (path: string) => void;
  onBrowseFolder: () => void;
  onRemoveFolder: (id: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onContinue: () => void;
}

export const FoldersScreen: React.FC<FoldersScreenProps> = ({
  folders,
  settings,
  power,
  freeVideoLimit,
  isFirstRunFlow,
  onToggleFolder,
  onAddFolder,
  onBrowseFolder,
  onRemoveFolder,
  onUpdateSettings,
  onContinue,
}) => {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [manualPath, setManualPath] = useState('');

  const selectedCount = folders.filter((f) => f.enabled).length;
  const totalCloudSkipped = folders.reduce((sum, f) => sum + f.cloudSkippedCount, 0);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const items = Array.from(e.dataTransfer.files);
    for (const file of items) {
      const maybePath = (file as File & { path?: string }).path;
      if (maybePath) {
        onAddFolder(maybePath);
      }
    }
  };

  return (
    <main
      className="scroll-area"
      style={{
        flex: 1,
        minWidth: 0,
        padding: '22px 28px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
    >
      <div style={{ paddingRight: 150 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 36,
            lineHeight: '42px',
            fontWeight: 800,
            letterSpacing: '-1.2px',
          }}
        >
          Choose what to search
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: 16, lineHeight: '23px', color: 'var(--muted-text)' }}>
          Momentiko only reads the folders you pick. It never moves or changes your files.
        </p>
      </div>

      {totalCloudSkipped > 0 && (
        <div className="status-banner info" role="status">
          <AlertIcon size={18} color="#1233C4" />
          <span>
            {totalCloudSkipped} cloud-only {totalCloudSkipped === 1 ? 'file was' : 'files were'} skipped so Momentiko never triggers cloud downloads.
          </span>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: 16,
        }}
      >
        {folders.map((folder) => {
          const thumbSrc = resolveLocalFileSrc(folder.thumbnailPath);
          const countParts: string[] = [];
          if (folder.videoCount > 0) countParts.push(`${folder.videoCount} ${folder.videoCount === 1 ? 'video' : 'videos'}`);
          if (folder.imageCount > 0) countParts.push(`${folder.imageCount} ${folder.imageCount === 1 ? 'image' : 'images'}`);
          const countText = countParts.length > 0 ? countParts.join(', ') : 'Empty';
          const isProblem = folder.status === 'MISSING' || folder.status === 'ACCESS_REFUSED';

          return (
            <div
              key={folder.id}
              style={{
                position: 'relative',
                background: 'var(--white)',
                border: `4px solid ${isProblem ? 'var(--coral)' : folder.enabled ? 'var(--cobalt)' : 'transparent'}`,
                borderRadius: 30,
                padding: '8px 8px 12px',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 170,
                  borderRadius: 20,
                  overflow: 'hidden',
                  background: 'var(--pale-blue)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: folder.enabled ? 1 : 0.45,
                }}
              >
                {thumbSrc ? (
                  <img
                    src={thumbSrc}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <FolderIcon size={48} color="#1233C4" strokeWidth={1.8} />
                )}
                {isProblem && (
                  <span
                    className="kind-pill screen"
                    style={{ position: 'absolute', left: 10, top: 10 }}
                  >
                    <AlertIcon size={13} color="#A02E10" />
                    {folder.status === 'MISSING' ? 'Folder missing' : 'Access refused'}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 8px 0' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 18, lineHeight: '23px', fontWeight: 800 }}>
                    {folder.name}{' '}
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--deep-cobalt)' }}>
                      {countText}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      lineHeight: '18px',
                      color: 'var(--muted-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={folder.path}
                  >
                    {folder.path}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={folder.enabled}
                  aria-label={`Include ${folder.name}`}
                  onChange={(e) => onToggleFolder(folder.id, e.target.checked)}
                  style={{ width: 26, height: 26, margin: 0, accentColor: '#1F4BFF', cursor: 'pointer' }}
                />
              </div>

              {(isProblem || !folder.isSuggested) && (
                <div style={{ display: 'flex', gap: 8, padding: '8px 8px 0' }}>
                  {isProblem && (
                    <span style={{ fontSize: 13, color: 'var(--coral-ink)', fontWeight: 600, flex: 1 }}>
                      {folder.status === 'MISSING'
                        ? 'Reconnect the drive or remove this folder. Your index is kept.'
                        : 'Allow access to this folder in system settings and retry.'}
                    </span>
                  )}
                  {!folder.isSuggested && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 32, padding: '0 12px', fontSize: 13 }}
                      onClick={() => onRemoveFolder(folder.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onBrowseFolder}
          style={{
            minHeight: 240,
            border: `3px dashed ${isDraggingOver ? 'var(--cobalt)' : 'var(--blue-mid)'}`,
            borderRadius: 30,
            background: isDraggingOver ? '#CBD6FA' : 'var(--pale-blue)',
            color: 'var(--ink)',
            fontSize: 18,
            lineHeight: '24px',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 60,
              height: 60,
              borderRadius: 30,
              background: 'var(--cobalt)',
            }}
          >
            <PlusIcon size={28} color="#FFFFFF" />
          </span>
          Drop a folder here
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--deep-cobalt)' }}>
            or browse your computer
          </span>
        </button>
      </div>

      {/* Optional direct folder path entry for keyboard-first power users */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = manualPath.trim();
          if (trimmed) {
            onAddFolder(trimmed);
            setManualPath('');
          }
        }}
        style={{ display: 'flex', gap: 10, alignItems: 'center', maxWidth: 640 }}
      >
        <label htmlFor="manual-folder-path" className="sr-only">
          Add folder by path
        </label>
        <input
          id="manual-folder-path"
          type="text"
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
          placeholder="Or paste a folder path..."
          style={{
            flex: 1,
            height: 44,
            padding: '0 16px',
            borderRadius: 22,
            border: '2px solid var(--blue-line)',
            background: 'var(--white)',
            color: 'var(--ink)',
            fontSize: 14,
            fontWeight: 600,
          }}
        />
        <button type="submit" className="btn-secondary" disabled={!manualPath.trim()}>
          Add path
        </button>
      </form>

      {/* Bottom toggles — hide battery option on computers without a battery */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        {power.hasBattery && (
          <div
            style={{
              flex: '1 1 280px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              background: 'var(--yellow)',
              borderRadius: 28,
              padding: '14px 18px',
            }}
          >
            <PlugIcon size={26} color="#0C1B4D" />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, lineHeight: '21px', fontWeight: 800 }}>
                Process videos only when plugged in
              </div>
              <div style={{ fontSize: 14, lineHeight: '19px', color: '#3D4670' }}>
                Images are ready sooner.
              </div>
            </div>
            <Switch
              checked={settings.processOnlyWhenPluggedIn}
              label="Process videos only when plugged in"
              onChange={(next) => onUpdateSettings({ processOnlyWhenPluggedIn: next })}
            />
          </div>
        )}

        <div
          style={{
            flex: '1 1 280px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            background: 'var(--mint)',
            borderRadius: 28,
            padding: '14px 18px',
          }}
        >
          <RefreshIcon size={26} color="#0C1B4D" />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, lineHeight: '21px', fontWeight: 800 }}>
              Add new files automatically
            </div>
            <div style={{ fontSize: 14, lineHeight: '19px', color: '#1C4D3A' }}>
              Watches the folders you picked.
            </div>
          </div>
          <Switch
            checked={settings.watchFoldersAutomatically}
            label="Add new files automatically"
            onChange={(next) => onUpdateSettings({ watchFoldersAutomatically: next })}
          />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 'auto', paddingTop: 4 }}>
        <button
          type="button"
          className="btn-primary"
          style={{ height: 56, padding: '0 30px', fontSize: 17 }}
          onClick={onContinue}
        >
          {selectedCount > 0
            ? `Search ${selectedCount} ${selectedCount === 1 ? 'folder' : 'folders'}`
            : isFirstRunFlow
              ? 'Skip for now'
              : 'Done'}
        </button>
        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted-text)' }}>
          Free: all your images and your {freeVideoLimit} latest videos
        </span>
      </div>
    </main>
  );
};
