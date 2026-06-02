import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { WizardConfig } from '../reducer';
import type { WizardGuards, WizardStepDescriptor } from '../types';
import { useWizardMachine } from '../useWizardMachine';

const STEPS: WizardStepDescriptor[] = [
  { id: 'verify-domain', guard: 'domainVerified' },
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
};

const guardsFor = (flags: Flags): WizardGuards => ({
  domainVerified: () => Boolean(flags.domainVerified),
  configured: () => Boolean(flags.configured),
  tested: () => Boolean(flags.tested),
  noConnection: () => !flags.hasConnection,
});

const config = (flags: Flags = {}): WizardConfig => ({
  descriptors: STEPS,
  guards: guardsFor(flags),
  resetStepId: 'select-provider',
});

const renderMachine = (flags: Flags = {}, extra: Partial<Parameters<typeof useWizardMachine>[0]> = {}) =>
  renderHook(({ f }: { f: Flags }) => useWizardMachine({ config: config(f), parentWizard: null, ...extra }), {
    initialProps: { f: flags },
  });

describe('useWizardMachine', () => {
  it('seeds the current step from the guard-derived initial step', () => {
    const { result } = renderMachine({ domainVerified: true });
    expect(result.current.current).toBe('select-provider');
    expect(result.current.direction).toBe(0);
  });

  it('seeds on the first step when nothing is satisfied', () => {
    const { result } = renderMachine();
    expect(result.current.current).toBe('verify-domain');
  });

  it('mounts on an explicit initialStepId when provided', () => {
    const { result } = renderMachine({}, { initialStepId: 'configure' });
    expect(result.current.current).toBe('configure');
  });

  it('advances on goNext against the latest config', () => {
    const { result } = renderMachine({ domainVerified: true });
    expect(result.current.current).toBe('select-provider');

    act(() => result.current.goNext());

    expect(result.current.current).toBe('configure');
    expect(result.current.direction).toBe(1);
  });

  it('reduces against fresh config after a rerender (no stale closure)', () => {
    const { result, rerender } = renderMachine();
    expect(result.current.current).toBe('verify-domain');

    // Flags change underneath: domain verified (verify-domain satisfied),
    // a connection exists (select-provider disabled), configured. goNext from
    // verify-domain must skip to `test` — only correct if it reads NEW config.
    rerender({ f: { domainVerified: true, hasConnection: true, configured: true } });

    act(() => result.current.goNext());

    expect(result.current.current).toBe('test');
  });

  it('keeps the nav surface stable across config changes', () => {
    const { result, rerender } = renderMachine({ domainVerified: true });
    const firstGoNext = result.current.goNext;
    const firstGoToStep = result.current.goToStep;
    const firstReset = result.current.reset;

    rerender({ f: { domainVerified: true, hasConnection: true } });

    expect(result.current.goNext).toBe(firstGoNext);
    expect(result.current.goToStep).toBe(firstGoToStep);
    expect(result.current.reset).toBe(firstReset);
  });

  it('goToStep jumps and reset returns to the reset step', () => {
    const { result } = renderMachine({ domainVerified: true });

    act(() => result.current.goToStep('configure'));
    expect(result.current.current).toBe('configure');

    act(() => result.current.reset());
    expect(result.current.current).toBe('select-provider');
  });

  it('bubbles a terminal goNext to the parent wizard', () => {
    let parentAdvanced = 0;
    const parentWizard = { goNext: () => (parentAdvanced += 1) } as unknown as Parameters<
      typeof useWizardMachine
    >[0]['parentWizard'];
    const { result } = renderHook(() =>
      useWizardMachine({
        config: config({ domainVerified: true, configured: true, tested: true, hasConnection: true }),
        parentWizard,
        initialStepId: 'confirmation',
      }),
    );
    expect(result.current.current).toBe('confirmation');

    act(() => result.current.goNext());

    // Nowhere to advance inside this wizard → falls through to the parent.
    expect(parentAdvanced).toBe(1);
    expect(result.current.current).toBe('confirmation');
  });

  it('treats a terminal goNext as a no-op when there is no parent', () => {
    const { result } = renderMachine(
      { domainVerified: true, configured: true, tested: true, hasConnection: true },
      { initialStepId: 'confirmation' },
    );
    expect(result.current.current).toBe('confirmation');

    act(() => result.current.goNext());

    // Top-level wizard, no parent to bubble to → stays put, no throw.
    expect(result.current.current).toBe('confirmation');
  });

  it('marks isInitialStep true on mount and clears it after any navigation', () => {
    const { result } = renderMachine({ domainVerified: true });
    // Fresh mount: history holds only the initial step → initial load.
    expect(result.current.isInitialStep).toBe(true);

    act(() => result.current.goNext());
    expect(result.current.current).toBe('configure');
    expect(result.current.isInitialStep).toBe(false);

    // Going back does not restore the initial flag — we have navigated.
    act(() => result.current.goPrev());
    expect(result.current.current).toBe('select-provider');
    expect(result.current.isInitialStep).toBe(false);
  });

  it('clears isInitialStep on a goToStep jump (breadcrumb navigation)', () => {
    const { result } = renderMachine({ domainVerified: true });
    expect(result.current.isInitialStep).toBe(true);

    act(() => result.current.goToStep('test'));

    expect(result.current.current).toBe('test');
    // A breadcrumb jump is navigation, not an initial landing — even though its
    // direction is 0, history has grown so isInitialStep is false.
    expect(result.current.isInitialStep).toBe(false);
  });

  it('exposes the breadcrumb active steps minus hidden ones', () => {
    const { result } = renderMachine({ domainVerified: true });
    expect(result.current.activeSteps.map(s => s.id)).toEqual(['verify-domain', 'configure', 'test', 'confirmation']);
    // select-provider is the active step but hidden → no breadcrumb index.
    expect(result.current.currentIndex).toBe(-1);
  });
});
