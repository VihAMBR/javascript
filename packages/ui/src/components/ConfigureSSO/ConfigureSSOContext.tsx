import type { EmailAddressResource, EnterpriseConnectionResource } from '@clerk/shared/types';
import React, { type PropsWithChildren } from 'react';

import type { EnterpriseConnectionMutations } from './hooks/useEnterpriseConnectionMutations';
import type { TestRunsView } from './hooks/useOrganizationEnterpriseConnection';
import type { ProviderType } from './types';

/**
 * The derived booleans the wizard makes step-graph decisions from, computed
 * once upstream by `useOrganizationEnterpriseConnection` and passed straight
 * into the provider. Kept as the context's own contract (the wizard guards in
 * `ConfigureSSOSteps` read these by name).
 */
export interface WizardFacts {
  /**
   * Whether an enterprise connection already exists for the user's domain.
   */
  hasConnection: boolean;
  /**
   * Whether the email address used to derive the connection is verified.
   */
  isPrimaryEmailVerified: boolean;
  /**
   * Whether the user's verified domain is already wired to a connection owned
   * by a different org than the one currently being configured.
   */
  isDomainTakenByOtherOrg: boolean;
  /**
   * Whether the connection has the minimum IdP configuration required to move
   * past the configure step (currently SAML IdP SSO URL + entity ID).
   */
  hasMinimumIdPConfig: boolean;
  /**
   * Whether the connection has at least one successful test run.
   */
  hasSuccessfulTestRun: boolean;
  /**
   * Whether the connection is active (enabled).
   */
  isConnectionActive: boolean;
  /**
   * The provider of the existing connection, if any.
   */
  provider: ProviderType | undefined;
}

/**
 * Shared form state for the ConfigureSSO wizard, persisted across steps
 */
export interface ConfigureSSOData {
  /**
   * The enterprise connection from the user's primary email address domain
   */
  enterpriseConnection: EnterpriseConnectionResource | undefined;
  /**
   * The provider selected for this configuration. Reads from the existing
   * enterprise connection when present, falling back to the local selection
   * made on the Select Provider step.
   */
  provider: ProviderType | undefined;
  setProvider: (provider: ProviderType | undefined) => void;
  /**
   * Ref to the scrollable content container of the wizard.
   */
  contentRef: React.RefObject<HTMLDivElement>;
  /**
   * Every connection-domain mutation the wizard performs, pre-wrapped in
   * `useReverification`. Steps read these from context instead of wrapping
   * inline or prop-drilling raw mutation handles.
   */
  mutations: EnterpriseConnectionMutations;
  /**
   * Determines if the user's domain is already wired to an enterprise connection that
   * doesn't belong to the org they're currently configuring
   */
  isDomainTakenByOtherOrg: boolean;
  /**
   * The single set of derived booleans the wizard makes decisions from,
   * computed once upstream by `useOrganizationEnterpriseConnection`. Steps read display gates
   * from here instead of re-deriving from `useUser`/`useSession`.
   */
  facts: WizardFacts;
  /**
   * The single source of test-run state — the paginated list, page cursor, and
   * table-level loading — owned by `useOrganizationEnterpriseConnection`. The
   * Test step reads its table off this instead of issuing its own fetch.
   */
  testRuns: TestRunsView;
  /**
   * Re-runs the successful-test-run probe so `facts.hasSuccessfulTestRun`
   * reflects a run that just completed.
   */
  refreshTestRuns: () => Promise<unknown>;
  /**
   * The user's primary email address, fetched once upstream by
   * `useOrganizationEnterpriseConnection`. Threaded through so the central submit runner (and
   * the steps) can derive the connection name without each calling `useUser`
   * itself.
   */
  primaryEmailAddress: EmailAddressResource | undefined;
}

interface ConfigureSSOProviderProps {
  enterpriseConnection: EnterpriseConnectionResource | undefined;
  /**
   * Derived booleans the wizard makes decisions from, computed upstream by
   * `useOrganizationEnterpriseConnection`. The provider never derives state itself.
   */
  facts: WizardFacts;
  /**
   * The single test-run source (list + page + table loading) owned by
   * `useOrganizationEnterpriseConnection`.
   */
  testRuns: TestRunsView;
  /**
   * Re-runs the successful-test-run probe owned by `useOrganizationEnterpriseConnection`.
   */
  refreshTestRuns: () => Promise<unknown>;
  contentRef: React.RefObject<HTMLDivElement>;
  /**
   * The bundle of reverification-wrapped connection mutations, built upstream by
   * `useOrganizationEnterpriseConnection`. Replaces the three raw mutation handles the provider
   * used to take individually.
   */
  mutations: EnterpriseConnectionMutations;
  /**
   * The user's primary email address, fetched once upstream by
   * `useOrganizationEnterpriseConnection`.
   */
  primaryEmailAddress: EmailAddressResource | undefined;
}

const ConfigureSSOContext = React.createContext<ConfigureSSOData | null>(null);
ConfigureSSOContext.displayName = 'ConfigureSSOContext';

export const ConfigureSSOProvider = ({
  enterpriseConnection,
  facts,
  testRuns,
  refreshTestRuns,
  contentRef,
  mutations,
  primaryEmailAddress,
  children,
}: PropsWithChildren<ConfigureSSOProviderProps>): JSX.Element => {
  const [provider, setProvider] = React.useState<ProviderType | undefined>(
    enterpriseConnection?.provider as ProviderType,
  );

  const { isDomainTakenByOtherOrg } = facts;

  const value = React.useMemo<ConfigureSSOData>(
    () => ({
      provider,
      contentRef,
      setProvider,
      enterpriseConnection,
      isDomainTakenByOtherOrg,
      facts,
      testRuns,
      refreshTestRuns,
      mutations,
      primaryEmailAddress,
    }),
    [
      provider,
      contentRef,
      enterpriseConnection,
      mutations,
      isDomainTakenByOtherOrg,
      facts,
      testRuns,
      refreshTestRuns,
      primaryEmailAddress,
    ],
  );

  return <ConfigureSSOContext.Provider value={value}>{children}</ConfigureSSOContext.Provider>;
};

export const useConfigureSSO = (): ConfigureSSOData => {
  const ctx = React.useContext(ConfigureSSOContext);
  if (!ctx) {
    throw new Error('useConfigureSSO called outside <ConfigureSSOProvider>.');
  }
  return ctx;
};
