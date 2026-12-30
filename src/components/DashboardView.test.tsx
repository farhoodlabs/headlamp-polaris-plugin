import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { request } from '../testing/headlamp';
import { audit, renderWithPolaris, resetPolaris, rowsOf } from '../testing/render';
import DashboardView from './DashboardView';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

beforeEach(resetPolaris);

const now = (data = audit) => ({ ...data, AuditTime: new Date().toISOString() });

it('shows the score that Polaris reports', async () => {
  request.mockResolvedValue({ ...audit, Score: 82 });
  renderWithPolaris(<DashboardView />);
  expect(screen.getByRole('progressbar').textContent).toContain('Loading');
  expect((await screen.findByTestId('score')).textContent).toBe('82%');
});

it('draws a segment for every outcome', async () => {
  renderWithPolaris(<DashboardView />);
  const bar = await screen.findByRole('img', { name: 'Pass: 6, Warning: 3, Danger: 3' });
  expect(Array.from(bar.children, segment => segment.getAttribute('title'))).toEqual([
    'Pass: 6',
    'Warning: 3',
    'Danger: 3',
  ]);
});

it('lists top issues by affected resource with readable names', async () => {
  renderWithPolaris(<DashboardView />);
  expect(rowsOf(await screen.findByRole('region', { name: 'Top Issues' }))).toEqual([
    ['Run as Root', 'Security', 'danger', '1'],
    ['ClusterRoleBinding to Cluster Admin', 'Security', 'danger', '1'],
    ['Deployment Replicas', 'Reliability', 'warning', '2'],
    ['Topology Spread Constraint', 'Reliability', 'warning', '1'],
  ]);
});

it('warns that an old audit is not refreshed by Polaris', async () => {
  renderWithPolaris(<DashboardView />);
  expect((await screen.findByRole('alert')).textContent).toContain('dashboard pod restarts');
});

it('says so when a refresh returns the same audit', async () => {
  request.mockResolvedValue(now());
  renderWithPolaris(<DashboardView />);
  const button = await screen.findByRole('button', { name: 'Refresh results' });
  expect(screen.queryByRole('alert')).toBeNull();
  await userEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toContain('keeps serving it');
  expect(request).toHaveBeenCalledTimes(2);
});

it('shows progress during a refresh', async () => {
  renderWithPolaris(<DashboardView />);
  const button = await screen.findByRole('button', { name: 'Refresh results' });
  request.mockReturnValue(new Promise(() => {}));
  await userEvent.click(button);
  expect(screen.getByRole('progressbar', { name: 'Loading results' })).toBeTruthy();
  expect(screen.getByTestId('score')).toBeTruthy();
});

it.each([
  [401, 'Unauthorized (401). Reopen the cluster in Headlamp and sign in if prompted, then retry.'],
  [403, 'Access denied (403)'],
] as const)('offers a retry after a %i on first load', async (status, message) => {
  const reason = status === 401 ? 'Unauthorized' : 'Forbidden';
  request.mockRejectedValueOnce(Object.assign(new Error(reason), { status }));
  renderWithPolaris(<DashboardView />);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(message);
  await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByTestId('score').textContent).toBe('57%'));
  expect(screen.queryByText(message, { exact: false })).toBeNull();
});
