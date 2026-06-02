import React from 'react';

import { useConfigureSSO } from './ConfigureSSOContext';
import { ConfigureSSOHeader } from './ConfigureSSOHeader';
import type { WizardGuards } from './elements/Wizard';
import { Wizard } from './elements/Wizard';
import { ConfigureStep, ConfirmationStep, SelectProviderStep, TestConfigurationStep, VerifyDomainStep } from './steps';

/**
 * The ConfigureSSO step graph, declared in JSX — the single source of truth the
 * generic `<Wizard>` derives its machine from. Replaces the old `stepBodies`
 * map + `transitions` table: order is JSX order, and each step's conditional
 * behaviour is expressed via the named `guards` record below.
 *
 * Order: `verify-domain` first (prove domain ownership), then provider
 * selection (hidden from the breadcrumb), configure, test, confirmation.
 *
 * Guard semantics (engine reads "is this step already satisfied?" → skip on
 * forward nav, jumpable via breadcrumb):
 * - `verify-domain` is satisfied once the domain is verified (`domainVerified`)
 *   — a verified admin skips straight to provider selection.
 * - `select-provider` only exists while there is no connection (`enabled:
 *   noConnection`) and never appears in the breadcrumb (`hidden`). Creating a
 *   connection removes it from the flow.
 * - `configure` is satisfied once the IdP minimum config is present
 *   (`configured`); an active connection also counts it satisfied so an
 *   already-live connection short-circuits to confirmation.
 * - `test` is satisfied once there is a successful test run (`tested`); an
 *   active connection likewise counts it satisfied.
 * - `confirmation` is the terminal step.
 *
 * `verify-domain` is terminal when the domain is taken by another org
 * (`domainTaken`) — the host suppresses its footer in that state.
 *
 * RESET lands on `select-provider`, force-enabled (a just-deleted connection's
 * stale `hasConnection` must not gate it out).
 */
const ConfigureSSOStepsGraph = (): JSX.Element => {
  const { facts } = useConfigureSSO();

  // Named guards the graph references by name, sourced directly from the
  // umbrella hook's derived state (via context). Each is a trivial boolean read
  // — the wizard engine only ever sees the resolved value, never the meaning.
  // An active connection counts configure + test satisfied so a live connection
  // short-circuits to confirmation (matching the legacy active → confirmation
  // initial step).
  const guards = React.useMemo<WizardGuards>(
    () => ({
      domainVerified: () => facts.isPrimaryEmailVerified && !facts.isDomainTakenByOtherOrg,
      configured: () => facts.hasMinimumIdPConfig || facts.isConnectionActive,
      tested: () => facts.hasSuccessfulTestRun || facts.isConnectionActive,
      noConnection: () => !facts.hasConnection,
      domainTaken: () => facts.isDomainTakenByOtherOrg,
    }),
    [facts],
  );

  return (
    <Wizard
      guards={guards}
      resetStepId='select-provider'
    >
      <ConfigureSSOHeader />

      <Wizard.Step
        id='verify-domain'
        label='Verify domain'
        guard='domainVerified'
        terminal='domainTaken'
      >
        <VerifyDomainStep />
      </Wizard.Step>

      <Wizard.Step
        id='select-provider'
        enabled='noConnection'
        hidden
      >
        <SelectProviderStep />
      </Wizard.Step>

      <Wizard.Step
        id='configure'
        label='Configure'
        guard='configured'
      >
        <ConfigureStep />
      </Wizard.Step>

      <Wizard.Step
        id='test'
        label='Test'
        guard='tested'
      >
        <TestConfigurationStep />
      </Wizard.Step>

      <Wizard.Step
        id='confirmation'
        label='Confirmation'
      >
        <ConfirmationStep />
      </Wizard.Step>
    </Wizard>
  );
};

export { ConfigureSSOStepsGraph as ConfigureSSOSteps };
