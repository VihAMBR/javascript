import type { WizardGuards, WizardStepDescriptor } from './types';

/**
 * The pure state a generic wizard tracks: where we are, the direction of the
 * last transition (for animation), and the path taken so PREV can pop it.
 *
 * The engine is domain-agnostic — it knows nothing about ConfigureSSO. The step
 * graph (`descriptors`) and the named guards (`guards`) are passed in; the
 * reducer resolves guard *names* against the record to decide traversal.
 */
export interface WizardState {
  /**
   * The id of the currently active step.
   */
  current: string;
  /**
   * Direction of the last transition: `1` forward, `-1` back, `0` for jumps /
   * resets / initial mount. Drives enter/exit animation only.
   */
  direction: 1 | -1 | 0;
  /**
   * The ordered path of steps visited, oldest first. The last entry is always
   * `current`; PREV pops to the second-to-last.
   */
  history: string[];
  /**
   * Latched `true` the first time any navigation event (`NEXT`/`PREV`/`GOTO`)
   * is reduced, and never flips back to `false` except on `RESET` (a fresh
   * start). Lets the host tell "still on the initial mount step" apart from
   * "navigated back to it", which `history.length` alone cannot.
   */
  hasNavigated: boolean;
}

export type WizardEvent = { type: 'NEXT' } | { type: 'PREV' } | { type: 'GOTO'; step: string } | { type: 'RESET' };

/**
 * Everything the pure reducer needs besides its own state. Passed as an
 * argument (not closed over) so the reducer stays pure and the React seam can
 * always feed it the freshest descriptors/guards.
 */
export interface WizardConfig {
  descriptors: WizardStepDescriptor[];
  guards: WizardGuards;
  /**
   * Where RESET lands, force-enabled. Defaults to the first declared step.
   */
  resetStepId?: string;
}

/**
 * Resolve a guard *name* against the record. A missing name (or missing guard)
 * resolves to a caller-supplied default — `enabled` defaults true (in the flow
 * unless explicitly gated out), `guard` (satisfied) and `terminal` default
 * false.
 */
const resolve = (guards: WizardGuards, name: string | undefined, fallback: boolean): boolean => {
  if (!name) {
    return fallback;
  }
  const fn = guards[name];
  return fn ? fn() : fallback;
};

export const isStepEnabled = (step: WizardStepDescriptor, guards: WizardGuards): boolean =>
  resolve(guards, step.enabled, true);

export const isStepSatisfied = (step: WizardStepDescriptor, guards: WizardGuards): boolean =>
  resolve(guards, step.guard, false);

export const isStepTerminal = (step: WizardStepDescriptor, guards: WizardGuards): boolean =>
  resolve(guards, step.terminal, false);

/**
 * The steps in scope for the current guards: every step whose `enabled` guard
 * passes (steps without an `enabled` guard are always in scope), in declaration
 * order.
 */
export const enabledSteps = (config: WizardConfig): WizardStepDescriptor[] =>
  config.descriptors.filter(s => isStepEnabled(s, config.guards));

/**
 * Where the wizard mounts on (re)load, derived purely from the graph + guards:
 * the first enabled, non-satisfied step. When everything is satisfied, the last
 * enabled step. When nothing is enabled (degenerate), the first declared step.
 */
export const initialState = (config: WizardConfig): WizardState => {
  const steps = enabledSteps(config);
  if (steps.length === 0) {
    const fallback = config.descriptors[0]?.id ?? '';
    return { current: fallback, direction: 0, history: [fallback], hasNavigated: false };
  }
  const firstUnsatisfied = steps.find(s => !isStepSatisfied(s, config.guards));
  const target = (firstUnsatisfied ?? steps[steps.length - 1]).id;
  return { current: target, direction: 0, history: [target], hasNavigated: false };
};

const advance = (state: WizardState, next: string, direction: 1 | 0): WizardState => ({
  current: next,
  direction,
  history: [...state.history, next],
  hasNavigated: true,
});

/**
 * Reduce a single event into the next {@link WizardState}.
 *
 * Pure: identical (state, event, config) always yields the same result. Unknown
 * or impossible transitions (e.g. NEXT past the last step) return the state
 * unchanged so referential equality signals "no transition" to the host.
 */
export const reduce = (state: WizardState, event: WizardEvent, config: WizardConfig): WizardState => {
  const { guards } = config;

  switch (event.type) {
    case 'NEXT': {
      const steps = enabledSteps(config);
      const currentIndex = steps.findIndex(s => s.id === state.current);
      if (currentIndex < 0) {
        return state;
      }
      // Walk forward over the enabled steps, skipping any already satisfied,
      // and land on the first non-satisfied step ahead.
      for (let i = currentIndex + 1; i < steps.length; i++) {
        if (!isStepSatisfied(steps[i], guards)) {
          return advance(state, steps[i].id, 1);
        }
      }
      // Nothing non-satisfied ahead — stay put (the host falls through to a
      // parent wizard / onComplete on referential equality).
      return state;
    }

    case 'PREV': {
      if (state.history.length < 2) {
        return state;
      }
      const history = state.history.slice(0, -1);
      const previous = history[history.length - 1];
      return { current: previous, direction: -1, history, hasNavigated: true };
    }

    case 'GOTO': {
      const steps = enabledSteps(config);
      const target = steps.find(s => s.id === event.step);
      // GOTO jumps to any enabled step, ignoring its satisfied state. No-op if
      // the target isn't enabled or is already current.
      if (!target || target.id === state.current) {
        return state;
      }
      return advance(state, target.id, 0);
    }

    case 'RESET': {
      // Reset to the configured reset step (or the first declared step),
      // force-enabled: an `enabled` guard reading stale inputs (e.g. a
      // not-yet-refetched "has connection") must not gate the reset target out.
      // A reset is a fresh start, so `hasNavigated` clears.
      const target = config.resetStepId ?? config.descriptors[0]?.id ?? state.current;
      return { current: target, direction: 0, history: [target], hasNavigated: false };
    }

    default:
      return state;
  }
};
