import { describe, expect, it } from 'vitest';

import { enabledSteps, initialState, reduce, type WizardConfig, type WizardState } from '../reducer';
import type { WizardGuards, WizardStepDescriptor } from '../types';

/**
 * A small generic graph mirroring the ConfigureSSO shape but with no domain
 * coupling — the reducer is domain-agnostic, so the tests are too. Guard names
 * are resolved against a plain record of `() => boolean`.
 */
const STEPS: WizardStepDescriptor[] = [
  { id: 'verify-domain', guard: 'domainVerified', terminal: 'domainTaken' },
  { id: 'select-provider', enabled: 'noConnection', hidden: true },
  { id: 'configure', guard: 'configured' },
  { id: 'test', guard: 'tested' },
  { id: 'confirmation' },
];

type Flags = {
  domainVerified?: boolean;
  configured?: boolean;
  tested?: boolean;
  hasConnection?: boolean;
  domainTaken?: boolean;
};

const guardsFor = (flags: Flags): WizardGuards => ({
  domainVerified: () => Boolean(flags.domainVerified),
  configured: () => Boolean(flags.configured),
  tested: () => Boolean(flags.tested),
  noConnection: () => !flags.hasConnection,
  domainTaken: () => Boolean(flags.domainTaken),
});

const config = (flags: Flags = {}, resetStepId = 'select-provider'): WizardConfig => ({
  descriptors: STEPS,
  guards: guardsFor(flags),
  resetStepId,
});

const stateAt = (current: string, history: string[] = [current]): WizardState => ({
  current,
  direction: 0,
  history,
  hasNavigated: false,
});

describe('generic wizard reducer', () => {
  describe('enabledSteps', () => {
    it('filters out steps whose enabled guard fails', () => {
      expect(enabledSteps(config({ hasConnection: true })).map(s => s.id)).toEqual([
        'verify-domain',
        'configure',
        'test',
        'confirmation',
      ]);
    });

    it('includes a step with no enabled guard', () => {
      expect(enabledSteps(config()).map(s => s.id)).toContain('confirmation');
    });
  });

  describe('NEXT', () => {
    it('advances to the next non-satisfied enabled step', () => {
      const next = reduce(stateAt('verify-domain'), { type: 'NEXT' }, config());
      expect(next.current).toBe('select-provider');
      expect(next.direction).toBe(1);
      expect(next.history).toEqual(['verify-domain', 'select-provider']);
    });

    it('skips a satisfied step when walking forward', () => {
      // domainVerified satisfies verify-domain → NEXT from it lands on select-provider.
      const next = reduce(stateAt('verify-domain'), { type: 'NEXT' }, config({ domainVerified: true }));
      expect(next.current).toBe('select-provider');
    });

    it('skips multiple satisfied steps in a row', () => {
      // verify-domain + configure satisfied, no connection → select-provider is
      // still enabled and non-satisfied, so NEXT lands there.
      const next = reduce(
        stateAt('verify-domain'),
        { type: 'NEXT' },
        config({ domainVerified: true, configured: true }),
      );
      expect(next.current).toBe('select-provider');
    });

    it('walks past a disabled step', () => {
      // select-provider disabled (has connection); from verify-domain NEXT lands
      // on the next enabled, non-satisfied step: configure.
      const next = reduce(
        stateAt('verify-domain'),
        { type: 'NEXT' },
        config({ domainVerified: true, hasConnection: true }),
      );
      expect(next.current).toBe('configure');
    });

    it('is a no-op once the current step has been disabled by new flags', () => {
      // A connection now exists → select-provider is filtered out, so the machine
      // can no longer be "at" it. NEXT returns the same state (referential).
      const start = stateAt('select-provider');
      expect(reduce(start, { type: 'NEXT' }, config({ hasConnection: true }))).toBe(start);
    });

    it('is a no-op at the last step (referential equality signals fall-through)', () => {
      const start = stateAt('confirmation');
      expect(reduce(start, { type: 'NEXT' }, config({ domainVerified: true, configured: true, tested: true }))).toBe(
        start,
      );
    });
  });

  describe('PREV', () => {
    it('pops history to the previous step', () => {
      const start = stateAt('configure', ['verify-domain', 'select-provider', 'configure']);
      const prev = reduce(start, { type: 'PREV' }, config());
      expect(prev.current).toBe('select-provider');
      expect(prev.direction).toBe(-1);
      expect(prev.history).toEqual(['verify-domain', 'select-provider']);
    });

    it('is a no-op with no history to pop', () => {
      const start = stateAt('verify-domain');
      expect(reduce(start, { type: 'PREV' }, config())).toBe(start);
    });
  });

  describe('GOTO', () => {
    it('jumps to an enabled step, ignoring its satisfied state', () => {
      // configure is satisfied, but GOTO jumps regardless.
      const next = reduce(stateAt('confirmation'), { type: 'GOTO', step: 'configure' }, config({ configured: true }));
      expect(next.current).toBe('configure');
      expect(next.direction).toBe(0);
    });

    it('is a no-op for a disabled target', () => {
      const start = stateAt('configure', ['configure']);
      expect(reduce(start, { type: 'GOTO', step: 'select-provider' }, config({ hasConnection: true }))).toBe(start);
    });

    it('is a no-op when the target is already current', () => {
      const start = stateAt('configure');
      expect(reduce(start, { type: 'GOTO', step: 'configure' }, config())).toBe(start);
    });
  });

  describe('RESET', () => {
    it('returns to the configured reset step, force-enabled', () => {
      // hasConnection would gate select-provider out of the enabled set, but
      // RESET force-enables the reset target regardless.
      const next = reduce(stateAt('confirmation'), { type: 'RESET' }, config({ hasConnection: true }));
      expect(next.current).toBe('select-provider');
      expect(next.history).toEqual(['select-provider']);
    });

    it('falls back to the first declared step when no resetStepId is configured', () => {
      const noResetConfig: WizardConfig = { descriptors: STEPS, guards: guardsFor({}) };
      const next = reduce(stateAt('confirmation'), { type: 'RESET' }, noResetConfig);
      expect(next.current).toBe('verify-domain');
    });
  });

  describe('hasNavigated', () => {
    it('starts false on the initial state', () => {
      expect(initialState(config()).hasNavigated).toBe(false);
    });

    it('latches true on NEXT, PREV, and GOTO', () => {
      const afterNext = reduce(stateAt('verify-domain'), { type: 'NEXT' }, config({ domainVerified: false }));
      expect(afterNext.hasNavigated).toBe(true);

      const afterPrev = reduce(
        stateAt('select-provider', ['verify-domain', 'select-provider']),
        { type: 'PREV' },
        config(),
      );
      expect(afterPrev.hasNavigated).toBe(true);

      const afterGoto = reduce(stateAt('verify-domain'), { type: 'GOTO', step: 'configure' }, config());
      expect(afterGoto.hasNavigated).toBe(true);
    });

    it('clears back to false on RESET (a fresh start)', () => {
      const navigated = reduce(stateAt('verify-domain'), { type: 'GOTO', step: 'configure' }, config());
      expect(navigated.hasNavigated).toBe(true);
      const afterReset = reduce(navigated, { type: 'RESET' }, config({ hasConnection: true }));
      expect(afterReset.hasNavigated).toBe(false);
    });
  });

  describe('initialState', () => {
    it('mounts on the first enabled, non-satisfied step', () => {
      expect(initialState(config()).current).toBe('verify-domain');
    });

    it('skips satisfied leading steps', () => {
      // domainVerified satisfies verify-domain → mounts on select-provider.
      expect(initialState(config({ domainVerified: true })).current).toBe('select-provider');
    });

    it('mounts on the last enabled step when everything is satisfied', () => {
      expect(
        initialState(config({ domainVerified: true, configured: true, tested: true, hasConnection: true })).current,
      ).toBe('confirmation');
    });
  });
});
