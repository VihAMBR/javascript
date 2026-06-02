import { useReverification } from '@clerk/shared/react';
import type { UseUserEnterpriseConnectionsReturn } from '@clerk/shared/react/index';
import type {
  DeletedObjectResource,
  EmailAddressResource,
  EnterpriseConnectionResource,
  EnterpriseConnectionTestRunInitResource,
  SignedInSessionResource,
  UpdateMeEnterpriseConnectionParams,
  UserResource,
} from '@clerk/shared/types';
import { useMemo } from 'react';

import type { ProviderType } from '../types';

/**
 * The full set of enterprise-connection mutations, each pre-wrapped in
 * {@link useReverification}.
 *
 * Every function here performs a sensitive write against the signed-in user's
 * enterprise connections, so each is wrapped in `useReverification`: a no-op
 * unless the backend rejects the call with `session_reverification_required`,
 * in which case it opens the reverification UI, waits, and retries on success.
 * Callers therefore never wrap inline or reason about reverification
 * themselves — they just await the mutation.
 *
 * This surface is intentionally connection-domain only: it carries no wizard,
 * step, or navigation concepts, so it can be lifted into a reusable hook for
 * custom self-serve SSO flows.
 */
export interface EnterpriseConnectionMutations {
  /**
   * Creates a new enterprise connection for the given provider, named after the
   * primary email address domain and scoped to the active organization.
   * Resolves to `undefined` without creating when no primary email address is
   * available (no domain to derive a name from).
   */
  createConnection: (
    provider: ProviderType,
    primaryEmailAddress?: EmailAddressResource,
  ) => Promise<EnterpriseConnectionResource | undefined>;
  /**
   * Updates an existing enterprise connection (e.g. its SAML IdP metadata).
   */
  updateConnection: (
    id: string,
    params: UpdateMeEnterpriseConnectionParams,
  ) => Promise<EnterpriseConnectionResource | undefined>;
  /**
   * Toggles the `active` flag on an enterprise connection.
   */
  setConnectionActive: (id: string, active: boolean) => Promise<EnterpriseConnectionResource | undefined>;
  /**
   * Permanently deletes an enterprise connection.
   */
  deleteConnection: (id: string) => Promise<DeletedObjectResource | undefined>;
  /**
   * Kicks off a new identity-provider test run for an enterprise connection and
   * resolves with the test-run URL to open.
   */
  createTestRun: (id: string) => Promise<EnterpriseConnectionTestRunInitResource>;
}

export interface UseEnterpriseConnectionMutationsParams {
  user: UserResource | null | undefined;
  session: SignedInSessionResource | null | undefined;
  createEnterpriseConnection: UseUserEnterpriseConnectionsReturn['createEnterpriseConnection'];
  updateEnterpriseConnection: UseUserEnterpriseConnectionsReturn['updateEnterpriseConnection'];
  deleteEnterpriseConnection: UseUserEnterpriseConnectionsReturn['deleteEnterpriseConnection'];
}

/**
 * Returns the {@link EnterpriseConnectionMutations} surface — every
 * enterprise-connection write the flow needs, bundled into one stable, memoized
 * object of reverification-wrapped functions.
 *
 * Takes the raw mutation handles from the source enterprise-connections query
 * plus the `user`/`session` the create/test-run flows need. Each returned
 * function owns only reverification and the connection name/org derivation; the
 * calling UI keeps its own loading/error lifecycle.
 */
export const useEnterpriseConnectionMutations = ({
  user,
  session,
  createEnterpriseConnection,
  updateEnterpriseConnection,
  deleteEnterpriseConnection,
}: UseEnterpriseConnectionMutationsParams): EnterpriseConnectionMutations => {
  const createConnection = useReverification(
    async (provider: ProviderType, primaryEmailAddress?: EmailAddressResource) => {
      const emailDomain = primaryEmailAddress?.emailAddress.split('@')[1];
      const organizationId = session?.lastActiveOrganizationId ?? null;

      if (!emailDomain) {
        return undefined;
      }

      return createEnterpriseConnection({
        provider,
        name: emailDomain,
        organizationId,
      });
    },
  );

  const updateConnection = useReverification((id: string, params: UpdateMeEnterpriseConnectionParams) =>
    updateEnterpriseConnection(id, params),
  );

  const setConnectionActive = useReverification((id: string, active: boolean) =>
    updateEnterpriseConnection(id, { active }),
  );

  const deleteConnection = useReverification((id: string) => deleteEnterpriseConnection(id));

  const createTestRun = useReverification((id: string) => {
    // The flow never reaches the test step without a loaded user; guard so the
    // wrapped fetcher stays well-typed without leaking an `undefined` user.
    if (!user) {
      throw new Error('useEnterpriseConnectionMutations.createTestRun called before the user resource was loaded.');
    }
    return user.createEnterpriseConnectionTestRun(id);
  });

  return useMemo(
    () => ({
      createConnection,
      updateConnection,
      setConnectionActive,
      deleteConnection,
      createTestRun,
    }),
    [createConnection, updateConnection, setConnectionActive, deleteConnection, createTestRun],
  );
};
