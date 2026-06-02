import type React from 'react';

import type { LocalizationKey } from '@/customizables';

/**
 * A named-guards record. Keys are referenced by `<Wizard.Step>` props
 * (`guard` / `enabled` / `terminal`); each value is a pure `() => boolean`
 * the engine evaluates during navigation. The Wizard primitive is
 * domain-agnostic: it never knows what the guards mean, only their boolean
 * result.
 */
export type WizardGuards = Record<string, () => boolean>;

/**
 * Props for `<Wizard.Step>`. Each rendered Step is one navigable position in
 * its parent `<Wizard>`. Inner sub-steps are declared by nesting another
 * `<Wizard>` inside the Step's body.
 *
 * The step graph is derived synchronously from these props at render time
 * (via `React.Children`), so `id`/`guard`/`enabled`/`terminal`/`hidden`/`label`
 * are all known before the active step is ever resolved — there is no
 * effect-timed registration window.
 */
export interface WizardStepProps {
  /**
   * Stable identifier for the step. Used as a React key, for
   * `goToStep(id)`, and as the step's position in the derived graph.
   */
  id: string;
  /**
   * Label shown in the breadcrumb at the top of the wizard. Only
   * outermost steps need a label — inner steps reuse their parent's
   * breadcrumb entry.
   */
  label?: LocalizationKey | string;
  /**
   * Name of a guard (key into the `<Wizard guards>` record) that answers
   * "is this step already satisfied?". Forward navigation (`goNext`) skips a
   * satisfied step; `goToStep` ignores it and jumps regardless. Omit for steps
   * that are never auto-skipped (e.g. a terminal confirmation).
   */
  guard?: string;
  /**
   * Name of a guard that answers "does this step participate in the flow at
   * all?". A disabled step is filtered out of the graph entirely (navigation
   * never lands on it, `goNext`/`goPrev` skip past it, `goToStep` is a no-op).
   * Omit for steps that are always in the flow.
   */
  enabled?: string;
  /**
   * Name of a guard that answers "is this step a terminal/dead-end state?" for
   * the current inputs. The engine exposes this on the active step so the host
   * can suppress forward affordances; it does not change traversal.
   */
  terminal?: string;
  /**
   * Hide this step from the breadcrumb while keeping it in the navigable graph.
   * Used for steps that are real positions but should not surface as a
   * breadcrumb entry (e.g. provider selection).
   */
  hidden?: boolean;
  /**
   * The step body. Anything React, including a nested `<Wizard>` for inner
   * sub-steps.
   */
  children: React.ReactNode;
}

/**
 * A step descriptor derived synchronously from a `<Wizard.Step>`'s props. The
 * engine resolves guard *names* against the `guards` record at navigation time;
 * the descriptor itself only carries the names so it stays a pure value.
 */
export interface WizardStepDescriptor {
  id: string;
  label?: LocalizationKey | string;
  guard?: string;
  enabled?: string;
  terminal?: string;
  hidden?: boolean;
}

/**
 * A breadcrumb-facing view of an in-flow step: the enabled steps minus the
 * hidden ones, in declaration order, with their resolved completion state.
 */
export interface WizardActiveStep {
  id: string;
  label?: LocalizationKey | string;
  /**
   * Whether the step sits before the current step in the active order.
   */
  isCompleted: boolean;
}

export interface WizardContextValue {
  /**
   * The id of the currently active step.
   */
  current: string;
  /**
   * The breadcrumb-facing steps: enabled, non-hidden, in declaration order.
   * Always known synchronously — derived from children before `current` is
   * resolved.
   */
  activeSteps: WizardActiveStep[];
  /**
   * The currently active step's breadcrumb descriptor, or `undefined` when the
   * active step is hidden / out of the breadcrumb set.
   */
  currentStep: WizardActiveStep | undefined;
  /**
   * Index of `current` within `activeSteps`. `-1` if the active step is hidden
   * or not in the breadcrumb set.
   */
  currentIndex: number;
  /**
   * Direction of the last transition (`1` forward, `-1` back, `0` jump/reset).
   * Drives enter/exit animation only.
   */
  direction: 1 | -1 | 0;
  /**
   * Convenience: `activeSteps.length`.
   */
  totalSteps: number;
  /**
   * Whether the active step is a terminal/dead-end state (its `terminal` guard
   * resolves true). `false` when no `terminal` guard is declared.
   */
  isTerminal: boolean;
  /**
   * `true` while the wizard still sits on the step it first mounted on and no
   * navigation has happened yet (`NEXT`/`PREV`/`GOTO` all clear it). Lets a step
   * tell "we landed here on the initial load" apart from "we navigated in
   * later", without inspecting the navigation history itself. Used to drive
   * load-once-then-refetch-on-entry data semantics.
   */
  isInitialStep: boolean;
  /**
   * `true` when this wizard is rendered inside another wizard. The outermost
   * wizard owns the breadcrumb / footer chrome; nested wizards just contribute
   * their own active step bodies.
   */
  isNested: boolean;
  /**
   * `true` when the user is at the very first position inside *this* wizard
   * scope and there is no parent wizard to fall back on.
   */
  isFirstStep: boolean;
  /**
   * `true` when the user is at the very last position inside *this* wizard
   * scope and there is no parent wizard to fall back on.
   */
  isLastStep: boolean;
  /**
   * Navigate forward. Walks to the next enabled, non-satisfied step. On the
   * last step, falls through to the parent wizard's `goNext` (so a nested
   * sub-flow's terminal step advances the parent); a no-op when there is no
   * parent.
   */
  goNext: () => void;
  /**
   * Navigate backward via history. Falls through to the parent wizard on
   * overflow.
   */
  goPrev: () => void;
  /**
   * Jump to a specific enabled step by `id`, ignoring its satisfied state.
   * No-op if the id is not an enabled step.
   */
  goToStep: (id: string) => void;
  /**
   * Reset the wizard to its configured reset step (`resetStepId`), or the first
   * declared step when none is configured. The reset target is force-enabled so
   * stale inputs cannot gate it out.
   */
  reset: () => void;
}
