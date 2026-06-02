import { __internal_useUserEnterpriseConnections, useOrganization, useSession, useUser } from '@clerk/shared/react';
import type {
  EmailAddressResource,
  EnterpriseConnectionResource,
  EnterpriseConnectionTestRunResource,
  OrganizationResource,
  SignedInSessionResource,
  UserResource,
} from '@clerk/shared/types';
import { useMemo } from 'react';

import {
  getProvider,
  hasMinimumConfiguration,
  isActive,
  isDomainTakenByOtherOrganization,
} from '../domain/enterpriseConnection';
import type { ProviderType } from '../types';
import {
  type EnterpriseConnectionMutations,
  useEnterpriseConnectionMutations,
} from './useEnterpriseConnectionMutations';
import { useEnterpriseConnectionTestRuns } from './useEnterpriseConnectionTestRuns';

/**
 * The derived state the consumer makes decisions from, computed once here from
 * the connection (via the {@link ../domain/enterpriseConnection domain predicates})
 * plus the user/session/test-run facts that aren't connection properties.
 *
 * These are named booleans, not an opaque "facts" bag — each is documented and
 * stands on its own as part of the hook's public contract.
 */
export interface OrganizationEnterpriseConnectionState {
  /**
   * Whether an enterprise connection exists for the user's domain.
   */
  hasConnection: boolean;
  /**
   * The provider of the existing connection, if any.
   */
  provider: ProviderType | undefined;
  /**
   * Whether the email address used to derive the connection is verified.
   */
  isPrimaryEmailVerified: boolean;
  /**
   * Whether the user's verified domain is already wired to a connection owned
   * by an organization other than the active one. Only meaningful once the
   * email is verified — an unverified email never counts the domain as taken.
   */
  isDomainTakenByOtherOrg: boolean;
  /**
   * Whether the connection carries the minimum identity-provider configuration
   * (currently SAML IdP SSO URL + entity ID).
   */
  hasMinimumConfiguration: boolean;
  /**
   * Whether the connection has at least one successful test run.
   */
  hasSuccessfulTestRun: boolean;
  /**
   * Whether the connection is active (enabled).
   */
  isActive: boolean;
}

export interface OrganizationEnterpriseConnection {
  /**
   * Whether the upstream data is still loading. Consumers gate the skeleton on
   * this one level above the provider so the context never observes loading.
   */
  isLoading: boolean;
  user: UserResource | null | undefined;
  session: SignedInSessionResource | null | undefined;
  organization: OrganizationResource | null | undefined;
  /**
   * The enterprise connection from the user's primary email address domain.
   * FAPI currently supports a single enterprise connection per user.
   */
  enterpriseConnection: EnterpriseConnectionResource | undefined;
  /**
   * The user's primary email address, used to derive the connection name on
   * create. Surfaced here so consumers don't each reach for `useUser`.
   */
  primaryEmailAddress: EmailAddressResource | undefined;
  /**
   * The named derived state the consumer makes flow decisions from.
   */
  state: OrganizationEnterpriseConnectionState;
  /**
   * Every connection-domain mutation, pre-wrapped in `useReverification`.
   */
  mutations: EnterpriseConnectionMutations;
  /**
   * The single source of test-run state — the paginated list the Test step
   * renders plus the page cursor and table-level loading. Fetched as part of
   * the initial load, so a cold landing on the test step is covered by the full
   * skeleton; re-entering the step later refetches via {@link TestRunsView.refresh}.
   */
  testRuns: TestRunsView;
  /**
   * Re-runs the successful-test-run probe (and visible list page) so
   * `state.hasSuccessfulTestRun` and the table pick up a run that just
   * completed.
   */
  refreshTestRuns: () => Promise<unknown>;
}

/**
 * The Test step's view onto the single test-run source: the visible page of
 * rows, pagination cursor, and table-level loading signals. Lives on the
 * umbrella hook so the step reads it from context instead of issuing its own
 * fetch.
 */
export interface TestRunsView {
  /**
   * The current page of test runs the table renders.
   */
  rows: EnterpriseConnectionTestRunResource[];
  /**
   * Total number of test runs across all pages, for pagination.
   */
  totalCount: number;
  /**
   * `true` only on the cold first load (drives the full skeleton upstream).
   */
  isLoading: boolean;
  /**
   * `true` while a background list refetch is in flight with previous rows kept
   * visible — drives the table spinner on re-entry, never the full skeleton.
   */
  isFetching: boolean;
  /**
   * `true` while polling for a freshly created run to appear.
   */
  isPolling: boolean;
  /**
   * The current (1-based) page.
   */
  page: number;
  /**
   * Move the list to a specific page (drives the single source's fetch).
   */
  setPage: (page: number) => void;
  /**
   * Force a refetch of the visible page (and the success probe), keeping
   * previous rows visible while in flight.
   */
  refresh: () => Promise<unknown>;
}

/**
 * Umbrella hook for the active organization's enterprise connection.
 *
 * It composes the moving parts of the self-serve SSO flow into one SDK-grade
 * surface:
 * - the **source query** (`__internal_useUserEnterpriseConnections`) — the
 *   single swappable seam; an endpoints migration (or a non-org context later)
 *   only swaps this source, and everything below stays put;
 * - the **domain predicates** over the connection (`domain/enterpriseConnection`);
 * - the **mutations** (`useEnterpriseConnectionMutations`);
 * - the **test-run** state (`useEnterpriseConnectionTestRuns`).
 *
 * It returns the raw connection data, the named derived `state`, the
 * `mutations`, and a `refreshTestRuns` handle — never an opaque facts bag.
 * Loading is surfaced as a single `isLoading` flag so the caller can gate the
 * skeleton above the provider.
 *
 * Named for the current org-gated OrgProfile use case; the connection is scoped
 * to the active organization.
 */
export const useOrganizationEnterpriseConnection = (): OrganizationEnterpriseConnection => {
  const {
    data: enterpriseConnections,
    isLoading: isLoadingEnterpriseConnections,
    createEnterpriseConnection,
    updateEnterpriseConnection,
    deleteEnterpriseConnection,
  } = __internal_useUserEnterpriseConnections({ enabled: true });

  // FAPI currently supports a single enterprise connection per user.
  const enterpriseConnection = enterpriseConnections?.[0];

  const {
    hasSuccessfulTestRun,
    isLoading: isLoadingTestRuns,
    isFetching: isFetchingTestRuns,
    rows: testRunRows,
    totalCount: testRunTotalCount,
    isPolling: isPollingTestRuns,
    page: testRunPage,
    setPage: setTestRunPage,
    refresh: refreshTestRuns,
  } = useEnterpriseConnectionTestRuns(enterpriseConnection);

  const { user } = useUser();
  const { session } = useSession();
  const { organization } = useOrganization();

  const primaryEmailAddress = user?.primaryEmailAddress ?? undefined;

  const mutations = useEnterpriseConnectionMutations({
    user,
    session,
    createEnterpriseConnection,
    updateEnterpriseConnection,
    deleteEnterpriseConnection,
  });

  const testRuns = useMemo<TestRunsView>(
    () => ({
      rows: testRunRows,
      totalCount: testRunTotalCount,
      isLoading: isLoadingTestRuns,
      isFetching: isFetchingTestRuns,
      isPolling: isPollingTestRuns,
      page: testRunPage,
      setPage: setTestRunPage,
      refresh: refreshTestRuns,
    }),
    [
      testRunRows,
      testRunTotalCount,
      isLoadingTestRuns,
      isFetchingTestRuns,
      isPollingTestRuns,
      testRunPage,
      setTestRunPage,
      refreshTestRuns,
    ],
  );

  const state = useMemo<OrganizationEnterpriseConnectionState>(() => {
    // The email whose domain backs the connection: the primary if present,
    // otherwise the first not-yet-verified address the user is working through.
    const emailToVerify =
      user?.primaryEmailAddress ?? user?.emailAddresses?.find(e => e.verification.status !== 'verified');
    const isPrimaryEmailVerified = emailToVerify?.verification.status === 'verified';
    const activeOrganizationId = session?.lastActiveOrganizationId ?? null;

    return {
      hasConnection: Boolean(enterpriseConnection),
      provider: getProvider(enterpriseConnection),
      isPrimaryEmailVerified,
      isDomainTakenByOtherOrg: isDomainTakenByOtherOrganization(
        enterpriseConnection,
        activeOrganizationId,
        isPrimaryEmailVerified,
      ),
      hasMinimumConfiguration: hasMinimumConfiguration(enterpriseConnection),
      hasSuccessfulTestRun,
      isActive: isActive(enterpriseConnection),
    };
  }, [enterpriseConnection, hasSuccessfulTestRun, user, session]);

  return {
    isLoading: isLoadingEnterpriseConnections || isLoadingTestRuns,
    user,
    session,
    organization,
    enterpriseConnection,
    primaryEmailAddress,
    state,
    mutations,
    testRuns,
    refreshTestRuns,
  };
};
