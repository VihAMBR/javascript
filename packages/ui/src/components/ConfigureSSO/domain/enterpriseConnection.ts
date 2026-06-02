import type { EnterpriseConnectionResource } from '@clerk/shared/types';

import type { ProviderType } from '../types';

/**
 * Pure, tech-agnostic predicates over a single {@link EnterpriseConnectionResource}.
 *
 * This is the domain layer for enterprise connections: it knows what a
 * connection *is* and what states it can be in, but nothing about React, the
 * wizard, the current user, or how the data was fetched. Every function is a
 * pure function of its arguments and is safe to unit test in isolation.
 *
 * User/session facts (e.g. whether the primary email is verified) and test-run
 * facts are deliberately NOT modelled here — they are not properties of a
 * connection. They are composed alongside these predicates in the
 * `useOrganizationEnterpriseConnection` hook.
 */

/**
 * Whether the connection is active (enabled). A `null`/`undefined` connection
 * is never active.
 */
export const isActive = (connection: EnterpriseConnectionResource | undefined | null): boolean =>
  Boolean(connection?.active);

/**
 * Whether the connection carries the minimum identity-provider configuration
 * required to advance past the configure step (currently a SAML IdP SSO URL +
 * entity ID).
 */
// TODO - Update to support OpenID Connect
export const hasMinimumConfiguration = (connection: EnterpriseConnectionResource | undefined | null): boolean =>
  Boolean(connection?.samlConnection?.idpSsoUrl && connection?.samlConnection?.idpEntityId);

/**
 * The connection's provider, narrowed to {@link ProviderType}, or `undefined`
 * when there is no connection.
 */
export const getProvider = (connection: EnterpriseConnectionResource | undefined | null): ProviderType | undefined =>
  connection?.provider as ProviderType | undefined;

/**
 * Whether the connection is owned by an organization other than the one passed
 * in — i.e. the domain is already claimed elsewhere.
 *
 * Pure relationship between a connection and an organization id; the caller
 * decides whether this matters (e.g. only once the user's email is verified).
 * A `null`/`undefined` connection is never "taken".
 */
export const isOwnedByOtherOrganization = (
  connection: EnterpriseConnectionResource | undefined | null,
  organizationId: string | null | undefined,
): boolean => Boolean(connection && connection.organizationId !== (organizationId ?? null));

/**
 * Whether the user's domain is already taken by another org's connection.
 *
 * Only meaningful once the email backing the domain is verified — an unverified
 * email can never have its domain "taken", so the verified flag gates the
 * ownership check. A pure function of its inputs.
 */
export const isDomainTakenByOtherOrganization = (
  connection: EnterpriseConnectionResource | undefined | null,
  organizationId: string | null | undefined,
  isEmailVerified: boolean,
): boolean => isEmailVerified && isOwnedByOtherOrganization(connection, organizationId);
