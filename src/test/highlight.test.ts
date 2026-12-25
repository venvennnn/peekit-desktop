import { describe, expect, it } from 'vitest';
import { highlightHtml } from '../lib/highlight';

describe('highlightHtml', () => {
  it('wraps the matched word once and escapes HTML', () => {
    expect(highlightHtml('the deposit is due', 'deposit')).toContain('<mark>deposit</mark>');
    expect(highlightHtml('the deposit is due', 'deposit')).toContain('class="still"');
    expect(highlightHtml('<script>', 'x')).toBe('&#60;script&#62;');
  });
});
