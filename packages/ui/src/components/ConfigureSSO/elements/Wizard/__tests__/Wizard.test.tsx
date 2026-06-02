import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';

import type { WizardGuards } from '../types';
import { Wizard } from '../Wizard';
import { useWizard } from '../WizardContext';

/**
 * A tiny probe that surfaces the wizard's derived state + nav buttons so the
 * tests can assert on synchronous derivation, guard-driven traversal, the
 * breadcrumb (active steps), and parent fall-through — all without the
 * ConfigureSSO domain.
 */
const Probe = (): JSX.Element => {
  const { current, activeSteps, currentIndex, isFirstStep, isLastStep, isTerminal, goNext, goPrev, goToStep, reset } =
    useWizard();
  return (
    <div>
      <span data-testid='current'>{current}</span>
      <span data-testid='active'>{activeSteps.map(s => s.id).join(',')}</span>
      <span data-testid='index'>{currentIndex}</span>
      <span data-testid='first'>{String(isFirstStep)}</span>
      <span data-testid='last'>{String(isLastStep)}</span>
      <span data-testid='terminal'>{String(isTerminal)}</span>
      <button
        type='button'
        onClick={goNext}
      >
        next
      </button>
      <button
        type='button'
        onClick={goPrev}
      >
        prev
      </button>
      <button
        type='button'
        onClick={() => goToStep('c')}
      >
        goto-c
      </button>
      <button
        type='button'
        onClick={reset}
      >
        reset
      </button>
    </div>
  );
};

const text = (id: string) => screen.getByTestId(id).textContent;
const click = (name: string) => fireEvent.click(screen.getByText(name));

describe('Wizard — synchronous children derivation', () => {
  it('derives directly-declared steps and mounts on the first', () => {
    render(
      <Wizard>
        <Probe />
        <Wizard.Step id='a'>
          <div>body-a</div>
        </Wizard.Step>
        <Wizard.Step id='b'>
          <div>body-b</div>
        </Wizard.Step>
      </Wizard>,
    );

    expect(text('current')).toBe('a');
    expect(text('active')).toBe('a,b');
    expect(screen.getByText('body-a')).toBeInTheDocument();
    expect(screen.queryByText('body-b')).not.toBeInTheDocument();
  });

  it('derives steps grouped under a fragment', () => {
    render(
      <Wizard>
        <Probe />
        <>
          <Wizard.Step id='a'>
            <div>body-a</div>
          </Wizard.Step>
          <Wizard.Step id='b'>
            <div>body-b</div>
          </Wizard.Step>
        </>
      </Wizard>,
    );
    expect(text('active')).toBe('a,b');
  });

  it('derives steps nested under an intermediate element (e.g. a layout wrapper)', () => {
    // Mirrors the verify-domain nested wizard, whose <Wizard.Step>s live inside
    // a shared body wrapper rather than as direct children.
    const Body = ({ children }: React.PropsWithChildren): JSX.Element => <section>{children}</section>;
    render(
      <Wizard>
        <Probe />
        <Body>
          <Wizard.Step id='a'>
            <div>body-a</div>
          </Wizard.Step>
          <Wizard.Step id='b'>
            <div>body-b</div>
          </Wizard.Step>
        </Body>
      </Wizard>,
    );
    expect(text('active')).toBe('a,b');
    expect(screen.getByText('body-a')).toBeInTheDocument();
  });

  it('navigates forward and backward via the facade', () => {
    render(
      <Wizard>
        <Probe />
        <Wizard.Step id='a'>
          <div>body-a</div>
        </Wizard.Step>
        <Wizard.Step id='b'>
          <div>body-b</div>
        </Wizard.Step>
      </Wizard>,
    );

    expect(text('first')).toBe('true');
    click('next');
    expect(text('current')).toBe('b');
    expect(text('last')).toBe('true');
    click('prev');
    expect(text('current')).toBe('a');
  });
});

describe('Wizard — guard-driven traversal', () => {
  const guards = (flags: { aDone?: boolean; bEnabled?: boolean; cTerminal?: boolean }): WizardGuards => ({
    aDone: () => Boolean(flags.aDone),
    bEnabled: () => Boolean(flags.bEnabled),
    cTerminal: () => Boolean(flags.cTerminal),
  });

  const Graph = ({ flags }: { flags: Parameters<typeof guards>[0] }): JSX.Element => (
    <Wizard
      guards={guards(flags)}
      resetStepId='a'
    >
      <Probe />
      <Wizard.Step
        id='a'
        guard='aDone'
      >
        <div>body-a</div>
      </Wizard.Step>
      <Wizard.Step
        id='b'
        enabled='bEnabled'
        hidden
      >
        <div>body-b</div>
      </Wizard.Step>
      <Wizard.Step
        id='c'
        terminal='cTerminal'
      >
        <div>body-c</div>
      </Wizard.Step>
    </Wizard>
  );

  it('mounts past a satisfied leading step', () => {
    render(<Graph flags={{ aDone: true, bEnabled: true }} />);
    // a satisfied → first non-satisfied enabled step is b.
    expect(text('current')).toBe('b');
  });

  it('omits hidden + disabled steps from the breadcrumb', () => {
    render(<Graph flags={{ bEnabled: false }} />);
    // b is hidden AND disabled → not in the breadcrumb; a + c remain.
    expect(text('active')).toBe('a,c');
  });

  it('skips a disabled step on forward navigation', () => {
    render(<Graph flags={{ bEnabled: false }} />);
    expect(text('current')).toBe('a');
    click('next');
    expect(text('current')).toBe('c');
  });

  it('surfaces the terminal flag for the active step', () => {
    render(<Graph flags={{ aDone: true, cTerminal: true }} />);
    click('goto-c');
    expect(text('current')).toBe('c');
    expect(text('terminal')).toBe('true');
  });

  it('reset force-enables the reset step even when its enabled guard would gate it', () => {
    render(<Graph flags={{ aDone: true, bEnabled: true }} />);
    click('goto-c');
    expect(text('current')).toBe('c');
    click('reset');
    expect(text('current')).toBe('a');
  });
});

/**
 * A nested wizard whose terminal goNext bubbles into the parent. Mirrors the
 * ConfigureSSO configure/verify sub-flows. Defined at module scope (not during
 * render) so the component identity is stable.
 */
const NestedInner = (): JSX.Element => {
  const { current, goNext } = useWizard();
  return (
    <div>
      <span data-testid='inner-current'>{current}</span>
      <button
        type='button'
        onClick={goNext}
      >
        inner-next
      </button>
    </div>
  );
};

const Nested = ({ onComplete }: { onComplete?: () => void }): JSX.Element => (
  <Wizard onComplete={onComplete}>
    <NestedInner />
    <Wizard.Step id='i1'>
      <div>i1</div>
    </Wizard.Step>
    <Wizard.Step id='i2'>
      <div>i2</div>
    </Wizard.Step>
  </Wizard>
);

const NestedBridge = (): JSX.Element => {
  const { goNext } = useWizard();
  return <Nested onComplete={goNext} />;
};

const ParentWithNested = (): JSX.Element => (
  <Wizard>
    <Probe />
    <Wizard.Step id='outer-1'>
      <NestedBridge />
    </Wizard.Step>
    <Wizard.Step id='outer-2'>
      <div>outer-2</div>
    </Wizard.Step>
  </Wizard>
);

describe('Wizard — nested sub-flows', () => {
  it('isolates a nested wizard from the parent and bubbles its terminal goNext to the parent', () => {
    render(<ParentWithNested />);

    // Parent derives only its own two steps — the nested wizard's steps are
    // isolated behind the Bridge component boundary.
    expect(text('active')).toBe('outer-1,outer-2');
    expect(text('current')).toBe('outer-1');
    expect(screen.getByTestId('inner-current').textContent).toBe('i1');

    // Advance the inner wizard to its last step, then once more → bubbles to the
    // parent's goNext via onComplete.
    click('inner-next');
    expect(screen.getByTestId('inner-current').textContent).toBe('i2');
    click('inner-next');
    expect(text('current')).toBe('outer-2');
  });
});
