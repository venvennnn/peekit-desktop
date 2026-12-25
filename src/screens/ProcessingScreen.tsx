import React from 'react';
import { AlertIcon, PauseIcon, PlayIcon, VideoIcon } from '../components/Icons';
import { ProgressRing } from '../components/ProgressRing';
import { resolveLocalFileSrc } from '../lib/ipc';
import { formatEta, formatTimeMs, humanizeErrorCode } from '../lib/platform';
import type { IndexJobRow, QueueSummary } from '../lib/types';

interface ProcessingScreenProps {
  queue: QueueSummary;
  onStart: () => void;
  onPause: () => void;
  onSkip: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onOpen: (mediaId: string) => void;
}

function heroCopy(queue: QueueSummary): { title: string; note: string } {
  if (queue.workerStatus === 'STOPPED') {
    return {
      title: 'Helper process stopped',
      note: 'Momentiko stayed open safely. Tap Process now to restart indexing from where it left off.',
    };
  }
  if (queue.pauseReason === 'DISK_FULL') {
    return {
      title: 'Paused — disk is full',
      note: 'Free up space on your drive, then tap Process now to continue safely.',
    };
  }
  if (queue.pauseReason === 'LOW_BATTERY') {
    return {
      title: 'Paused on low battery',
      note: 'Your battery is under 20%. Plug in your computer to keep your finished work safe.',
    };
  }
  if (queue.isRunning) {
    const eta = formatEta(queue.etaSeconds);
    return {
      title: 'Processing now',
      note: eta
        ? `${eta}. You can keep working — Momentiko slows down when your computer is busy.`
        : 'You can keep working. Momentiko leaves CPU cores free and slows down when your computer is busy.',
    };
  }
  if (queue.pauseReason === 'BATTERY') {
    return {
      title: 'Paused until you plug in',
      note: 'Plug in to continue, or start now on battery.',
    };
  }
  if (queue.totalActiveVideos === 0) {
    return {
      title: 'Nothing queued yet',
      note: 'Pick folders containing videos or images to start building your private search index.',
    };
  }
  if (queue.doneVideos >= queue.totalActiveVideos) {
    return {
      title: 'All caught up',
      note: 'Every video in your active window is ready to search.',
    };
  }
  return {
    title: 'Paused',
    note: 'Tap Process now to continue right where each video left off.',
  };
}

const StatusBadge: React.FC<{ job: IndexJobRow }> = ({ job }) => {
  if (job.status === 'RUNNING' || job.status === 'PAUSED') {
    const pct = Math.min(100, Math.max(0, Math.round(job.progressPercent)));
    const label =
      job.status === 'PAUSED'
        ? 'Paused'
        : job.stage === 'SPEECH'
          ? 'Listening'
          : job.stage === 'OCR'
            ? 'Reading text'
            : 'Checking';
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 14, fontWeight: 700 }}>
          <span>{label}</span>
          <span className="tabular">{pct}%</span>
        </div>
        <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: 'var(--blue-line)' }}>
          <div style={{ width: `${pct}%`, height: 8, borderRadius: 4, background: 'var(--cobalt)' }} />
        </div>
      </div>
    );
  }
  if (job.status === 'WAITING' && job.isNext) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 13px', borderRadius: 15, background: 'var(--yellow-soft)', color: 'var(--ink)', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
        Next
      </span>
    );
  }
  if (job.status === 'WAITING') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 13px', borderRadius: 15, background: 'var(--ground)', color: 'var(--muted-text)', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
        Waiting
      </span>
    );
  }
  if (job.status === 'DONE') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 13px', borderRadius: 15, background: 'var(--mint-soft)', color: 'var(--mint-ink)', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
        Ready to search
      </span>
    );
  }
  if (job.status === 'SKIPPED') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 13px', borderRadius: 15, background: 'var(--ground)', color: 'var(--muted-text)', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
        Skipped
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 13px', borderRadius: 15, background: 'var(--pale-coral)', color: 'var(--coral-ink)', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {job.errorMessage || humanizeErrorCode(job.errorCode)}
    </span>
  );
};

export const ProcessingScreen: React.FC<ProcessingScreenProps> = ({
  queue,
  onStart,
  onPause,
  onSkip,
  onRetry,
  onOpen,
}) => {
  const { title, note } = heroCopy(queue);
  const canToggle = queue.totalActiveVideos > 0 && queue.doneVideos < queue.totalActiveVideos;

  return (
    <main
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        padding: '22px 28px 24px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <h1 style={{ margin: 0, fontSize: 36, lineHeight: '42px', fontWeight: 800, letterSpacing: '-1.2px', paddingRight: 150 }}>
        Processing
      </h1>

      <section
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 24,
          margin: '14px 0 18px',
          padding: '24px 32px',
          borderRadius: 38,
          background: 'var(--ink)',
          color: 'var(--white)',
          overflow: 'hidden',
          flexShrink: 0,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: '-80px',
            top: '-130px',
            width: 420,
            height: 420,
            borderRadius: '50%',
            background: 'var(--cobalt)',
            pointerEvents: 'none',
          }}
        />
        <ProgressRing
          done={queue.doneVideos}
          total={Math.max(queue.totalActiveVideos, 1)}
          size={156}
          trackColor="#22357A"
          fillColor="#FFD23F"
          showText
          label={`${queue.doneVideos} of ${queue.totalActiveVideos} videos processed`}
        />
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <p style={{ margin: '0 0 6px', fontSize: 28, lineHeight: '34px', fontWeight: 800, letterSpacing: '-0.6px' }}>
            {title}
          </p>
          <p style={{ margin: '0 0 16px', fontSize: 16, lineHeight: '23px', color: 'var(--ink-muted)', maxWidth: 480 }}>
            {note}
          </p>
          {queue.searchableImages > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 34,
                padding: '0 14px',
                borderRadius: 17,
                background: 'var(--ink-panel)',
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              All {queue.searchableImages} {queue.searchableImages === 1 ? 'image is' : 'images are'} searchable
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn-yellow"
          disabled={!canToggle}
          style={{ position: 'relative', width: 204, height: 64, fontSize: 19 }}
          onClick={queue.isRunning ? onPause : onStart}
        >
          {queue.isRunning ? <PauseIcon size={22} color="#0C1B4D" /> : <PlayIcon size={22} color="#0C1B4D" />}
          {queue.isRunning ? 'Pause' : 'Process now'}
        </button>
      </section>

      <div
        className="scroll-area"
        style={{
          flex: 1,
          minHeight: 0,
          background: 'var(--white)',
          borderRadius: 32,
          padding: '4px 16px 12px',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '38%', padding: '14px 12px 12px', fontSize: 14, fontWeight: 700, color: 'var(--muted-text)', textAlign: 'left' }}>File</th>
              <th scope="col" style={{ width: '16%', padding: '14px 12px 12px', fontSize: 14, fontWeight: 700, color: 'var(--muted-text)', textAlign: 'left' }}>Folder</th>
              <th scope="col" style={{ width: '10%', padding: '14px 12px 12px', fontSize: 14, fontWeight: 700, color: 'var(--muted-text)', textAlign: 'left' }}>Length</th>
              <th scope="col" style={{ width: '24%', padding: '14px 12px 12px', fontSize: 14, fontWeight: 700, color: 'var(--muted-text)', textAlign: 'left' }}>Status</th>
              <th scope="col" style={{ width: '12%', padding: '14px 12px 12px', fontSize: 14, fontWeight: 700, color: 'var(--muted-text)', textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {queue.jobs.map((job) => {
              const thumb = resolveLocalFileSrc(job.thumbnailPath);
              const isFailed = job.status === 'FAILED';
              return (
                <tr key={job.id}>
                  <th
                    scope="row"
                    style={{
                      padding: '14px 12px',
                      borderTop: '1px solid var(--pale-blue)',
                      fontSize: 15,
                      textAlign: 'left',
                      verticalAlign: 'middle',
                      fontWeight: 700,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                      {isFailed ? (
                        <span
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 74,
                            height: 50,
                            borderRadius: 14,
                            background: '#FFC9BA',
                            flexShrink: 0,
                          }}
                        >
                          <AlertIcon size={22} color="#A02E10" />
                        </span>
                      ) : thumb ? (
                        <img src={thumb} alt="" style={{ width: 74, height: 50, objectFit: 'cover', borderRadius: 14, flexShrink: 0 }} />
                      ) : (
                        <span
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 74,
                            height: 50,
                            borderRadius: 14,
                            background: 'var(--pale-blue)',
                            flexShrink: 0,
                          }}
                        >
                          <VideoIcon size={22} color="#1233C4" />
                        </span>
                      )}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.name}</span>
                    </div>
                  </th>
                  <td style={{ padding: '14px 12px', borderTop: '1px solid var(--pale-blue)', fontSize: 15, color: 'var(--muted-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {job.folderName}
                  </td>
                  <td className="tabular" style={{ padding: '14px 12px', borderTop: '1px solid var(--pale-blue)', fontSize: 15, color: 'var(--muted-text)' }}>
                    {job.type === 'video' && job.durationMs > 0 ? formatTimeMs(job.durationMs) : ''}
                  </td>
                  <td style={{ padding: '14px 12px', borderTop: '1px solid var(--pale-blue)' }}>
                    <StatusBadge job={job} />
                  </td>
                  <td style={{ padding: '14px 12px', borderTop: '1px solid var(--pale-blue)', textAlign: 'right' }}>
                    {job.status === 'DONE' ? (
                      <button type="button" className="btn-secondary" style={{ height: 38, padding: '0 16px' }} onClick={() => onOpen(job.mediaId)}>
                        Open
                      </button>
                    ) : job.status === 'FAILED' || job.status === 'SKIPPED' ? (
                      <button type="button" className="btn-secondary" style={{ height: 38, padding: '0 16px' }} onClick={() => onRetry(job.id)}>
                        Retry
                      </button>
                    ) : (
                      <button type="button" className="btn-secondary" style={{ height: 38, padding: '0 16px' }} onClick={() => onSkip(job.id)}>
                        Skip
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {queue.jobs.length === 0 && (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--muted-text)' }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ink)' }}>
              The processing queue is empty
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 15 }}>
              Add folders with videos or images to see them here with real progress.
            </p>
          </div>
        )}
      </div>
    </main>
  );
};
