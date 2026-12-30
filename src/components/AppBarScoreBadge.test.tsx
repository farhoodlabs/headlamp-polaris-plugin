import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { request, setCluster } from '../testing/headlamp';
import { audit, renderWithPolaris, resetPolaris } from '../testing/render';
import AppBarScoreBadge from './AppBarScoreBadge';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

beforeEach(resetPolaris);

function Location() {
  return <output>{useLocation().pathname}</output>;
}

it.each([
  [82, 'Success'],
  [74, 'Warning'],
  [10, 'Error'],
])('shows a score of %s%% as %s', async (Score, color) => {
  request.mockResolvedValue({ ...audit, Score });
  renderWithPolaris(<AppBarScoreBadge />);
  const badge = await screen.findByRole('button', { name: `Polaris: ${Score}%` });
  expect(badge.className).toContain(`MuiChip-color${color}`);
});

it('opens the overview of the current cluster', async () => {
  renderWithPolaris(
    <>
      <AppBarScoreBadge />
      <Location />
    </>,
    '/c/main/pods'
  );
  await userEvent.click(await screen.findByRole('button'));
  expect(screen.getByRole('status').textContent).toBe('/c/main/polaris');
});

it('disappears outside a cluster', async () => {
  renderWithPolaris(<AppBarScoreBadge />);
  await screen.findByRole('button');
  act(() => setCluster(null));
  expect(screen.queryByRole('button')).toBeNull();
});

it('stays hidden when Polaris is not available', async () => {
  request.mockRejectedValue(new Error('x'));
  renderWithPolaris(<AppBarScoreBadge />);
  await waitFor(() => expect(request).toHaveBeenCalled());
  expect(screen.queryByRole('button')).toBeNull();
});

it('hides the cached badge on error and restores it on recovery', async () => {
  const { refreshAudit } = await import('../api/auditStore');
  const { DEFAULT_DASHBOARD_URL } = await import('../api/settings');
  const source = { cluster: 'main', dashboardUrl: DEFAULT_DASHBOARD_URL };
  renderWithPolaris(<AppBarScoreBadge />);
  await screen.findByRole('button');
  request.mockRejectedValueOnce(new Error('offline'));
  await act(async () => {
    await refreshAudit(source);
  });
  expect(screen.queryByRole('button')).toBeNull();
  await act(async () => {
    await refreshAudit(source);
  });
  expect(screen.getByRole('button')).toBeTruthy();
});
