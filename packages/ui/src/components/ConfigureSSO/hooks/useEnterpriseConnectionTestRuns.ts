import { __internal_useEnterpriseConnectionTestRuns } from '@clerk/shared/react';
import type { EnterpriseConnectionResource } from '@clerk/shared/types';

export interface EnterpriseConnectionTestRuns {
  /**
   * Whether the connection has at least one successful test run.
   */
  hasSuccessfulTestRun: boolean;
  /**
   * `true` only on the very first load, when there is no data to show yet.
   * Drives the full skeleton: the wizard's global fetch always covers the
   * test-run probe, so a cold load that lands on the test step shows the
   * skeleton rather than refetching.
   */
  isLoading: boolean;
  /**
   * `true` whenever a fetch is in flight, including background refetches that
   * keep the previously-loaded data visible. Re-entering the test step later
   * drives only the table's loading indicator off this, not the full skeleton.
   */
  isFetching: boolean;
  /**
   * Force a refetch of the success probe so derived state (e.g.
   * `hasSuccessfulTestRun`) reflects a run that just completed. Keeps the
   * previously-loaded data visible while the refetch is in flight.
   */
  refresh: () => Promise<unknown>;
}

/**
 * The single source of enterprise-connection test-run state for the flow.
 *
 * It owns the "has this connection ever passed a test run?" probe — a single
 * successful run (`status: ['success'], pageSize: 1`) — and exposes two
 * distinct loading signals so callers can tell a cold first load apart from a
 * background refetch:
 *
 * - `isLoading` — first load only (no data yet) → full skeleton.
 * - `isFetching` — any in-flight fetch, with previously-loaded data kept
 *   visible (`keepPreviousData` semantics) → table-level loading on re-entry.
 *
 * The paginated polling list the Test step renders is a separate concern and
 * stays in that step for now; folding it onto this single source is a
 * follow-up.
 */
export const useEnterpriseConnectionTestRuns = (
  connection: EnterpriseConnectionResource | undefined,
): EnterpriseConnectionTestRuns => {
  const {
    data: successfulTestRuns,
    isLoading,
    isFetching,
    revalidate,
  } = __internal_useEnterpriseConnectionTestRuns({
    enterpriseConnectionId: connection?.id ?? null,
    params: { initialPage: 1, pageSize: 1, status: ['success'] },
  });

  return {
    hasSuccessfulTestRun: (successfulTestRuns?.length ?? 0) > 0,
    isLoading,
    isFetching,
    refresh: revalidate,
  };
};
