import React from 'react';

import type { WizardConfig } from './reducer';
import type { WizardGuards, WizardStepDescriptor, WizardStepProps } from './types';
import { useWizardMachine } from './useWizardMachine';
import { useWizard, WizardContext } from './WizardContext';

interface RootProps {
  children: React.ReactNode;
  /**
   * Named guards the step graph references by name (`<Wizard.Step guard>`,
   * `enabled`, `terminal`). Domain-agnostic to the engine — it only evaluates
   * the booleans. Omit for linear flows with no conditional traversal.
   */
  guards?: WizardGuards;
  /**
   * Mount on this step instead of the guard-derived initial step. Used by
   * linear nested flows that resume from an externally-decided position.
   */
  initialStepId?: string;
  /**
   * Where `reset()` lands, force-enabled (defaults to the first declared step).
   */
  resetStepId?: string;
  /**
   * Terminal completion hook for the wizard's forward boundary. When the last
   * step's `goNext` has nowhere to advance, `onComplete` is invoked instead of
   * falling through to a parent wizard. Used by nested ConfigureSSO sub-flows
   * to bubble their inner terminal step into the top-level wizard.
   *
   * NOTE: this is a transitional escape hatch; once nested flows rely purely on
   * the parent-wizard fall-through it can be removed.
   */
  onComplete?: () => void;
}

const EMPTY_GUARDS: WizardGuards = {};

/**
 * Walk the `<Wizard.Step>` descendants and derive their descriptors
 * synchronously from props. This runs during render, so the step graph is known
 * before the active step is ever resolved — there is no effect-timed
 * registration window (the chicken-and-egg bug Alex Carpenter flagged).
 *
 * Traversal descends through intermediate JSX (fragments, layout/host elements
 * like `Step.Body`) so steps grouped under a wrapper are still found. It stops
 * at two boundaries:
 *  - a nested `<Wizard>` (its steps belong to *that* wizard, not this one), and
 *  - a component element (e.g. `<SamlOktaConfigureSteps/>`) whose render output
 *    isn't available without invoking it — such a component must host its OWN
 *    `<Wizard>` so its steps are statically derivable at that boundary.
 *
 * Constraint (per the design): a wizard's `<Wizard.Step>` set must be
 * statically analyzable from JSX — it cannot depend on a fetch or live behind
 * an un-rendered component boundary.
 */
const deriveDescriptors = (children: React.ReactNode): WizardStepDescriptor[] => {
  const descriptors: WizardStepDescriptor[] = [];

  const visit = (nodes: React.ReactNode): void => {
    React.Children.forEach(nodes, child => {
      if (!React.isValidElement(child)) {
        return;
      }
      if (child.type === Step) {
        const { id, label, guard, enabled, terminal, hidden } = child.props as WizardStepProps;
        descriptors.push({ id, label, guard, enabled, terminal, hidden });
        return;
      }
      // Don't descend into a nested wizard — its steps are its own.
      if (child.type === Root) {
        return;
      }
      // Descend through fragments and intermediate host/styled elements
      // (e.g. Step.Body) so grouped steps are still found. Component elements
      // expose no children to walk; they must host their own <Wizard>.
      const grandchildren = (child.props as { children?: React.ReactNode }).children;
      if (grandchildren != null) {
        visit(grandchildren);
      }
    });
  };

  visit(children);
  return descriptors;
};

const Root = ({ children, guards, initialStepId, resetStepId, onComplete }: RootProps): JSX.Element => {
  const parentWizard = React.useContext(WizardContext);

  // Synchronous, render-time derivation of the step graph from JSX children.
  const descriptors = React.useMemo(() => deriveDescriptors(children), [children]);

  // The config the pure reducer reads. Memoized on the derived graph + guards so
  // the machine's render-time ref always mirrors the latest inputs.
  const config = React.useMemo<WizardConfig>(
    () => ({ descriptors, guards: guards ?? EMPTY_GUARDS, resetStepId }),
    [descriptors, guards, resetStepId],
  );

  const value = useWizardMachine({ config, parentWizard, onComplete, initialStepId });

  return <WizardContext.Provider value={value}>{children}</WizardContext.Provider>;
};

/**
 * One navigable position in the parent `<Wizard>`. Renders its children only
 * when it is the active step. Descriptor props (`id`/`guard`/`enabled`/
 * `terminal`/`hidden`/`label`) are read synchronously by the parent during
 * derivation — the Step itself does no registration.
 */
const Step = ({ id, children }: WizardStepProps): JSX.Element | null => {
  const { current } = useWizard();
  if (current !== id) {
    return null;
  }
  return <>{children}</>;
};
Step.displayName = 'Wizard.Step';

/**
 * Generic, declarative wizard primitive — UI-less, state-driven.
 *
 * Steps are written as JSX children: render a `<Wizard.Step id …>` for each
 * step. The step graph is derived synchronously from those children at render
 * (id / guard / enabled / terminal / hidden / label from props), then fed to a
 * domain-agnostic state machine in the same render pass. There is no
 * effect-timed registration and no inconsistency window.
 *
 * The machine is hidden: consumers read navigation via `useWizard()` only
 * (`goNext` / `goPrev` / `goToStep` / `reset` + the derived `current` /
 * `activeSteps` / `isFirstStep` / `isLastStep`). Conditional flow (skip a
 * satisfied step, gate out a step) is expressed declaratively via the named
 * `guards` record + the step's `guard` / `enabled` props — never by
 * adding/removing children. Inner sub-flows nest another `<Wizard>` inside a
 * step body; their forward boundary falls through to the parent wizard (or an
 * injected `onComplete`).
 */
export const Wizard = Object.assign(Root, {
  Step,
});
