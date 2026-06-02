import type { EnterpriseConnectionResource, SamlAccountConnectionResource } from '@clerk/shared/types';
import { describe, expect, it } from 'vitest';

import {
  getProvider,
  hasMinimumConfiguration,
  isActive,
  isDomainTakenByOtherOrganization,
  isOwnedByOtherOrganization,
} from '../enterpriseConnection';

const makeSamlConnection = (overrides: Partial<SamlAccountConnectionResource> = {}): SamlAccountConnectionResource =>
  ({
    id: 'saml_1',
    idpEntityId: '',
    idpSsoUrl: '',
    idpCertificate: '',
    idpMetadataUrl: '',
    ...overrides,
  }) as SamlAccountConnectionResource;

const makeConnection = (overrides: Partial<EnterpriseConnectionResource> = {}): EnterpriseConnectionResource =>
  ({
    id: 'enc_1',
    name: 'acme.com',
    active: false,
    provider: 'saml_okta',
    organizationId: 'org_1',
    samlConnection: null,
    ...overrides,
  }) as EnterpriseConnectionResource;

const fullyConfiguredSaml = makeSamlConnection({
  idpEntityId: 'https://idp.example.com/entity',
  idpSsoUrl: 'https://idp.example.com/sso',
  idpCertificate: 'CERT',
  idpMetadataUrl: 'https://idp.example.com/metadata',
});

describe('enterpriseConnection domain predicates', () => {
  describe('isActive', () => {
    it('undefined connection → false', () => {
      expect(isActive(undefined)).toBe(false);
    });
    it('null connection → false', () => {
      expect(isActive(null)).toBe(false);
    });
    it('inactive connection → false', () => {
      expect(isActive(makeConnection({ active: false }))).toBe(false);
    });
    it('active connection → true', () => {
      expect(isActive(makeConnection({ active: true }))).toBe(true);
    });
  });

  describe('hasMinimumConfiguration', () => {
    it('undefined connection → false', () => {
      expect(hasMinimumConfiguration(undefined)).toBe(false);
    });
    it('no saml config → false', () => {
      expect(hasMinimumConfiguration(makeConnection({ samlConnection: null }))).toBe(false);
    });
    it('empty saml config → false', () => {
      expect(hasMinimumConfiguration(makeConnection({ samlConnection: makeSamlConnection() }))).toBe(false);
    });
    it('saml idpSsoUrl + idpEntityId present → true', () => {
      expect(hasMinimumConfiguration(makeConnection({ samlConnection: fullyConfiguredSaml }))).toBe(true);
    });
    it('saml idpSsoUrl only → false', () => {
      expect(
        hasMinimumConfiguration(
          makeConnection({ samlConnection: makeSamlConnection({ idpSsoUrl: 'https://idp.example.com/sso' }) }),
        ),
      ).toBe(false);
    });
  });

  describe('getProvider', () => {
    it('undefined connection → undefined', () => {
      expect(getProvider(undefined)).toBeUndefined();
    });
    it('connection → its provider', () => {
      expect(getProvider(makeConnection({ provider: 'saml_custom' }))).toBe('saml_custom');
    });
  });

  describe('isOwnedByOtherOrganization', () => {
    it('undefined connection → false', () => {
      expect(isOwnedByOtherOrganization(undefined, 'org_1')).toBe(false);
    });
    it('connection owned by the same org → false', () => {
      expect(isOwnedByOtherOrganization(makeConnection({ organizationId: 'org_1' }), 'org_1')).toBe(false);
    });
    it('connection owned by another org → true', () => {
      expect(isOwnedByOtherOrganization(makeConnection({ organizationId: 'org_other' }), 'org_1')).toBe(true);
    });
    it('connection with null org + no active org → false', () => {
      expect(isOwnedByOtherOrganization(makeConnection({ organizationId: null }), null)).toBe(false);
    });
    it('connection with null org + an active org → true', () => {
      expect(isOwnedByOtherOrganization(makeConnection({ organizationId: null }), 'org_1')).toBe(true);
    });
  });

  describe('isDomainTakenByOtherOrganization', () => {
    it('verified email + connection owned by another org → taken', () => {
      expect(isDomainTakenByOtherOrganization(makeConnection({ organizationId: 'org_other' }), 'org_1', true)).toBe(
        true,
      );
    });
    it('verified email + connection owned by the active org → not taken', () => {
      expect(isDomainTakenByOtherOrganization(makeConnection({ organizationId: 'org_1' }), 'org_1', true)).toBe(false);
    });
    it('unverified email → never taken, even when owned by another org', () => {
      expect(isDomainTakenByOtherOrganization(makeConnection({ organizationId: 'org_other' }), 'org_1', false)).toBe(
        false,
      );
    });
    it('verified email + no connection → not taken', () => {
      expect(isDomainTakenByOtherOrganization(undefined, 'org_1', true)).toBe(false);
    });
    it('verified email + null org connection + no active org → not taken', () => {
      expect(isDomainTakenByOtherOrganization(makeConnection({ organizationId: null }), null, true)).toBe(false);
    });
  });
});
