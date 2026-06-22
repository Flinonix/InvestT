import { describe, expect, it } from 'vitest';
import { buildDualPercentChangePaths } from './advisorCompareChart';

describe('buildDualPercentChangePaths', () => {
  it('returns aligned paths for two series', () => {
    const a = [100, 102, 101, 105];
    const b = [50, 49, 52, 51];
    const r = buildDualPercentChangePaths(a, b, 220, 90);
    expect(r).not.toBeNull();
    expect(r!.pathA.startsWith('M')).toBe(true);
    expect(r!.pathB.startsWith('M')).toBe(true);
    expect(r!.points).toBe(4);
  });

  it('returns null for invalid input', () => {
    expect(buildDualPercentChangePaths([100], [50, 51], 220, 90)).toBeNull();
    expect(buildDualPercentChangePaths([100, 0], [50, 51], 220, 90)).toBeNull();
  });
});
