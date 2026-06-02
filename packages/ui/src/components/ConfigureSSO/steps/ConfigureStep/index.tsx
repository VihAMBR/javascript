import { type JSX } from 'react';

import { descriptors, Flow } from '@/customizables';

import { useConfigureSSO } from '../../ConfigureSSOContext';
import { Step } from '../../elements/Step';
import { useWizard } from '../../elements/Wizard';
import type { ProviderType } from '../../types';
import {
  SamlCustomConfigureSteps,
  SamlGoogleConfigureSteps,
  SamlMicrosoftConfigureSteps,
  SamlOktaConfigureSteps,
} from './saml';

/**
 * Props every provider sub-flow accepts. Each provider hosts its OWN nested
 * `<Wizard>` with statically-declared `<Wizard.Step>` children, so the generic
 * engine can derive its step graph at that boundary. `onComplete` bubbles the
 * inner terminal step into the top-level wizard (kept for now; a later sub-item
 * drops it for plain parent fall-through).
 */
export type ProviderConfigureStepsProps = {
  onComplete: () => void;
};

const STEPS_BY_PROVIDER: Record<ProviderType, (props: ProviderConfigureStepsProps) => JSX.Element> = {
  saml_custom: SamlCustomConfigureSteps,
  saml_okta: SamlOktaConfigureSteps,
  saml_google: SamlGoogleConfigureSteps,
  saml_microsoft: SamlMicrosoftConfigureSteps,
};

export const ConfigureStep = (): JSX.Element | null => {
  const { provider } = useConfigureSSO();
  // Switching provider unmounts/mounts a whole nested wizard as a unit. The
  // top-level wizard advances when the inner flow completes, via `onComplete`.
  const { goNext } = useWizard();

  // Type guard, at this point the provider should have been defined
  if (!provider) {
    return null;
  }

  // Type guard to ensure steps are provided
  // If a new provider is added to the select step, then build will fail ahead of runtime
  const StepsByProvider = STEPS_BY_PROVIDER[provider];
  if (!StepsByProvider) {
    throw new Error(`No steps found for provider: ${provider}`);
  }

  return (
    <Flow.Part part='configureCreateApp'>
      <Step
        elementDescriptor={descriptors.configureSSOStep}
        elementId={descriptors.configureSSOStep.setId('configure')}
      >
        <StepsByProvider onComplete={goNext} />
      </Step>
    </Flow.Part>
  );
};
