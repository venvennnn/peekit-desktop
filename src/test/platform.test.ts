import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatEta,
  formatTimeMs,
  humanizeErrorCode,
  splitHighlight,
} from '../lib/platform';

describe('platform formatters', () => {
  it('formats milliseconds as MM:SS and H:MM:SS', () => {
    expect(formatTimeMs(0)).toBe('00:00');
    expect(formatTimeMs(138_000)).toBe('02:18');
    expect(formatTimeMs(756_000)).toBe('12:36');
    expect(formatTimeMs(3_665_000)).toBe('1:01:05');
  });

  it('clamps negative timestamps to 00:00', () => {
    expect(formatTimeMs(-5000)).toBe('00:00');
  });

  it('formats storage sizes in MB and GB', () => {
    expect(formatBytes(0)).toBe('0 MB');
    expect(formatBytes(148 * 1024 * 1024)).toBe('148 MB');
    expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.50 GB');
  });

  it('formats ETA honestly or returns null when unmeasured', () => {
    expect(formatEta(null)).toBeNull();
    expect(formatEta(0)).toBeNull();
    expect(formatEta(30)).toBe('Less than a minute left');
    expect(formatEta(60)).toBe('About 1 minute left');
    expect(formatEta(3900)).toBe('About 1 hr 5 min left');
  });

  it('humanizes backend error codes cleanly', () => {
    expect(humanizeErrorCode('UNSUPPORTED_FORMAT')).toBe("Can't read this format");
    expect(humanizeErrorCode('WORKER_CRASHED')).toBe('Helper stopped');
    expect(humanizeErrorCode('DISK_FULL')).toBe('Disk is full');
    expect(humanizeErrorCode('ACCESS_REFUSED')).toBe('Permission refused');
  });
});

describe('splitHighlight', () => {
  it('highlights matching token ignoring case', () => {
    const parts = splitHighlight('You get the Deposit back within 30 days.', 'deposit');
    expect(parts).toEqual({
      pre: 'You get the ',
      hit: 'Deposit',
      post: ' back within 30 days.',
    });
  });

  it('ignores accents when highlighting', () => {
    const parts = splitHighlight('Meeting at the café tomorrow', 'cafe');
    expect(parts.hit.toLowerCase()).toBe('café');
  });

  it('handles quoted phrases and empty queries safely', () => {
    expect(splitHighlight('Hello world', '')).toEqual({ pre: 'Hello world', hit: '', post: '' });
    expect(splitHighlight('Security deposit payable', '"deposit"')).toEqual({
      pre: 'Security ',
      hit: 'deposit',
      post: ' payable',
    });
  });

  it('never crashes on regex special characters', () => {
    const parts = splitHighlight('Error [403] (forbidden)', '[403]');
    expect(parts.hit).toBe('[403]');
  });
});
