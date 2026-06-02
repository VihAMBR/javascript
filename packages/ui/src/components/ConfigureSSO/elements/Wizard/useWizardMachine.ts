import React from 'react';

import {
  enabledSteps,
  initialState,
  isStepTerminal,
  reduce,
  type WizardConfig,
  type WizardEvent,
  type WizardState,
} from './reducer';
import type { WizardActiveStep, WizardContextValue } from './types';

/**
 * Inputs the host wizard wires the machine to. The `config` carries the step
 * descriptors (derived synchronously from `<Wizard.Step>` children) + the
 * named-guards record from `<Wizard guards>`. `parentWizard` and `initialStepId`
 * support nested sub-flows and resume-from-state.
 */
interface UseWizardMachineArgs {
  config: WizardConfig;
  parentWizard: WizardContextValue | null;
  /**
   * Mount on this step instead of the guard-derived initial step. Used by
   * linear nested flows that resume from an externally-decided position.
   */
  initialStepId?: string;
}

/**
 * Domain-agnostic wizard state machine.
 *
 * The reducer (`reducer.ts`) is a pure `(state, event, config) => state`
 * function. `useWizardMachine` is the single React seam that owns the live
 * `WizardState` and feeds the reducer the CURRENT config (descriptors + guards)
 * at dispatch time.
 *
 * ## Forward boundary: parent fall-through
 *
 * When a nested wizard's `goNext` lands on a step with nowhere to advance, the
 * event bubbles to the parent wizard's `goNext` (read from `parentWizard` in
 * context). This is how a nested sub-flow's terminal step advances the
 * top-level wizard — no bespoke completion callback. A top-level wizard (no
 * parent) treats a terminal `goNext` as a no-op.
 *
 * ## Why a ref instead of a `useEffect`
 *
 * The reducer needs the latest descriptors/guards whenever an event is
 * dispatched — not the ones captured when `dispatch` was created. Recreating
 * `dispatch` on every config change would churn its identity on every render.
 * Instead `configRef` is assigned during render (NOT inside a `useEffect` —
 * syncing external values via effects is disallowed here), so by the time any
 * event fires the ref already holds the config from the most recent render.
 * This keeps `dispatch` (and the whole nav surface) stable across renders.
 *
 * Nothing about ConfigureSSO leaks in: the hook only knows descriptors, named
 * guards, and a parent wizard.
 */
export const useWizardMachine = ({ config, parentWizard, initialStepId }: UseWizardMachineArgs): WizardContextValue => {
  const isNested = parentWizard !== null;

  // Seed lazily so the wizard mounts on the right step in a single render pass:
  // an explicit `initialStepId` wins; otherwise the guard-derived initial step.
  const [state, setState] = React.useState<WizardState>(() =>
    initialStepId
      ? { current: initialStepId, direction: 0, history: [initialStepId], hasNavigated: false }
      : initialState(config),
  );

  // Render-updated mirror of the latest config so the stable dispatch below
  // always reduces against the freshest descriptors/guards.
  const configRef = React.useRef(config);
  configRef.current = config;

  // A stable dispatch that reduces against live config and falls through to the
  // parent wizard when a forward step has nowhere to go. We read the parent from
  // a ref so dispatch identity stays stable.
  const parentRef = React.useRef(parentWizard);
  parentRef.current = parentWizard;

  const dispatch = React.useCallback((event: WizardEvent) => {
    setState(prev => {
      const next = reduce(prev, event, configRef.current);
      // Forward fall-through: NEXT produced no transition (already on the last
      // step). Bubble to the parent wizard so a nested sub-flow's terminal step
      // advances the top-level wizard. No parent → terminal NEXT is a no-op.
      if (event.type === 'NEXT' && next === prev) {
        parentRef.current?.goNext();
      }
      return next;
    });
  }, []);

  const goNext = React.useCallback(() => dispatch({ type: 'NEXT' }), [dispatch]);
  const goPrev = React.useCallback(() => {
    setState(prev => {
      const next = reduce(prev, { type: 'PREV' }, configRef.current);
      // Backward fall-through: already at the first position in this scope.
      if (next === prev) {
        parentRef.current?.goPrev();
      }
      return next;
    });
  }, []);
  const goToStep = React.useCallback((id: string) => dispatch({ type: 'GOTO', step: id }), [dispatch]);
  const reset = React.useCallback(() => dispatch({ type: 'RESET' }), [dispatch]);

  const current = state.current;

  // Breadcrumb-facing active steps: enabled, non-hidden, in declaration order.
  // Derived synchronously from the live descriptors — known before `current` is
  // resolved, so there is no inconsistency window. Completion is positional
  // (matches the legacy header): a breadcrumb item is "completed" when it sits
  // before the current step in the enabled order.
  const activeSteps = React.useMemo<WizardActiveStep[]>(() => {
    const enabled = enabledSteps(config);
    const currentEnabledIndex = enabled.findIndex(s => s.id === current);
    return enabled
      .map((s, enabledIndex) => ({ s, enabledIndex }))
      .filter(({ s }) => !s.hidden)
      .map(({ s, enabledIndex }) => ({
        id: s.id,
        label: s.label,
        isCompleted: currentEnabledIndex >= 0 && enabledIndex < currentEnabledIndex,
      }));
  }, [config, current]);

  const currentIndex = activeSteps.findIndex(s => s.id === current);
  const currentStep = currentIndex >= 0 ? activeSteps[currentIndex] : undefined;

  const isTerminal = React.useMemo(() => {
    const active = config.descriptors.find(s => s.id === current);
    return active ? isStepTerminal(active, config.guards) : false;
  }, [config, current]);

  // Position within the *enabled* (navigable) set, including hidden steps — used
  // for first/last detection so a hidden step still bounds the flow correctly.
  const navigable = enabledSteps(config);
  const navIndex = navigable.findIndex(s => s.id === current);

  // Initial iff no navigation has happened since mount/reset. Backed by the
  // reducer's latched `hasNavigated` (not `history.length`, which a back-step to
  // the mount step would wrongly reset to 1).
  const isInitialStep = !state.hasNavigated;

  return React.useMemo<WizardContextValue>(
    () => ({
      current,
      direction: state.direction,
      activeSteps,
      currentStep,
      currentIndex,
      totalSteps: activeSteps.length,
      isTerminal,
      isInitialStep,
      isNested,
      isFirstStep: navIndex <= 0 && (!parentWizard || parentWizard.isFirstStep),
      isLastStep: navIndex === navigable.length - 1 && (!parentWizard || parentWizard.isLastStep),
      goNext,
      goPrev,
      goToStep,
      reset,
    }),
    [
      current,
      state.direction,
      activeSteps,
      currentStep,
      currentIndex,
      isTerminal,
      isInitialStep,
      isNested,
      navIndex,
      navigable.length,
      parentWizard,
      goNext,
      goPrev,
      goToStep,
      reset,
    ],
  );
};
