import { useLocalizations } from '@/customizables';

import { ProfileCardHeader } from './elements/ProfileCard';
import { Stepper } from './elements/Stepper';
import { useWizard } from './elements/Wizard';

/**
 * The wizard breadcrumb, driven entirely by the generic wizard facade.
 *
 * `useWizard().activeSteps` is the enabled, non-hidden steps in declaration
 * order (provider selection is `hidden`, so it never appears). Completion is
 * positional — `activeSteps[i].isCompleted` is true for items before the
 * current step — matching the legacy header. Clicking a reachable item jumps
 * via `goToStep`.
 */
export const ConfigureSSOHeader = (): JSX.Element => {
  const { activeSteps, currentIndex, goToStep } = useWizard();
  const { t } = useLocalizations();

  return (
    <ProfileCardHeader>
      <Stepper>
        {activeSteps.map((step, index) => {
          const isCurrent = index === currentIndex;
          const isReachable = step.isCompleted || index <= currentIndex;
          const labelText = step.label ? (typeof step.label === 'string' ? step.label : t(step.label)) : '';

          return (
            <Stepper.Item
              key={step.id}
              bullet={index + 1}
              isCurrent={isCurrent}
              isCompleted={step.isCompleted}
              isReachable={isReachable}
              onClick={() => goToStep(step.id)}
            >
              {labelText}
            </Stepper.Item>
          );
        })}
      </Stepper>
    </ProfileCardHeader>
  );
};
