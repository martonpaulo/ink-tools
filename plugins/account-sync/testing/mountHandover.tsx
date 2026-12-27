/** Mounts Account Sync's sign-in view for a test and lets its page start (#791). */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import type {SignInProvider, TabletPorts} from '../src/handover/handover';
import {HandoverView} from '../src/handover/HandoverView';

export async function mountHandover(
  ports: TabletPorts & {save: (signIn: string) => Promise<void>},
  provider: SignInProvider,
): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<HandoverView ports={ports} save={ports.save} provider={provider} />);
  });
  return tree;
}
