import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshAudit } from '../api/auditStore';
import { DEFAULT_DASHBOARD_URL, PLUGIN_NAME } from '../api/settings';
import { headlamp, request, saveConfig } from '../testing/headlamp';
import { audit, renderWithPolaris, resetPolaris, rowsOf } from '../testing/render';
import NamespacesListView from './NamespacesListView';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

beforeEach(resetPolaris);

const PAGE = '/c/main/polaris/namespaces';

it('lists every namespace and the cluster-scoped resources', async () => {
  renderWithPolaris(<NamespacesListView />, PAGE);
  await screen.findByRole('button', { name: 'shop' });
  expect(rowsOf(document.body)).toEqual([
    ['billing', '100%', '1', '0', '0'],
    ['shop', '53%', '4', '3', '2'],
    ['Cluster-scoped resources', '50%', '1', '0', '1'],
  ]);
});

describe('panel', () => {
  it('keeps unrelated route state when opening and dismissing with Escape', async () => {
    function CurrentRoute() {
      const location = useLocation();
      return <output data-testid="route">{location.search + location.hash}</output>;
    }
    renderWithPolaris(
      <>
        <CurrentRoute />
        <NamespacesListView />
      </>,
      PAGE + '?filter=x&filter=y#results'
    );
    await userEvent.click(await screen.findByRole('button', { name: 'shop' }));
    const panel = await screen.findByRole('dialog', { name: 'Polaris — shop' });
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByTestId('route').textContent).toBe(
      '?filter=x&filter=y&namespace=shop#results'
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('route').textContent).toBe('?filter=x&filter=y#results');
  });
  it('opens above the app bar with a readable title and working buttons', async () => {
    renderWithPolaris(<NamespacesListView />, PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'shop' }));
    const panel = await screen.findByLabelText('Polaris — shop');
    expect(within(panel).getByRole('heading', { name: 'Polaris — shop' })).toBeTruthy();
    // 1300 is MUI's modal level. Headlamp's app bar is at 1201.
    expect(getComputedStyle(panel.closest('.MuiDrawer-root') as Element).zIndex).toBe('1300');

    await userEvent.click(within(panel).getByRole('button', { name: 'Maximize panel' }));
    expect(within(panel).getByRole('button', { name: 'Restore panel size' })).toBeTruthy();
    await userEvent.click(within(panel).getByRole('button', { name: 'Close panel' }));
    await waitFor(() => expect(screen.queryByLabelText('Polaris — shop')).toBeNull());
  });

  it('says which checks fail on which resource, dangers first', async () => {
    renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=shop`);
    const failing = await screen.findByRole('region', { name: 'Failing Checks' });
    expect(rowsOf(failing).map(row => row.slice(0, 4))).toEqual([
      ['web', 'Deployment', 'Run as Root', 'danger'],
      ['web', 'Deployment', 'Deployment Replicas', 'warning'],
      ['web', 'Deployment', 'Topology Spread Constraint', 'warning'],
      ['worker', 'Deployment', 'Deployment Replicas', 'warning'],
    ]);
    const [link] = within(failing).getAllByRole('link', { name: 'web' });
    expect(link.getAttribute('href')).toBe('/c/main/deployment/shop/web');
  });

  it('closes when a link opens the details drawer of Headlamp, which is below it', async () => {
    headlamp.detailsDrawer = true;
    renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=shop`);
    const failing = await screen.findByRole('region', { name: 'Failing Checks' });
    const [link] = within(failing).getAllByRole('link', { name: 'web' });
    await userEvent.click(within(failing).getByRole('columnheader', { name: 'Kind' }));
    expect(screen.getByLabelText('Polaris — shop')).toBeTruthy();
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByLabelText('Polaris — shop')).toBeNull());
  });

  it('exposes refresh failure and recovery inside the open modal', async () => {
    renderWithPolaris(<NamespacesListView />, PAGE + '?namespace=shop');
    const panel = within(await screen.findByRole('dialog'));
    request.mockRejectedValueOnce(new Error('unavailable'));
    await act(async () => {
      await refreshAudit({ cluster: 'main', dashboardUrl: DEFAULT_DASHBOARD_URL });
    });
    expect(panel.getByRole('alert')).toHaveTextContent('unavailable');
    expect(panel.getByText(/^Audited /)).toBeTruthy();
    await userEvent.click(panel.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(panel.queryByRole('alert')).toBeNull());
  });

  it('leaves out resources without checks', async () => {
    renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=shop`);
    const resources = await screen.findByRole('region', { name: 'Resources' });
    expect(rowsOf(resources).map(row => row[0])).toEqual(['web', 'worker']);
  });

  it('shows cluster-scoped findings', async () => {
    renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=_cluster`);
    const failing = await screen.findByRole('region', { name: 'Failing Checks' });
    expect(rowsOf(failing)[0][2]).toBe('ClusterRoleBinding to Cluster Admin');
    const link = within(failing).getByRole('link');
    expect(link.getAttribute('href')).toBe('/c/main/clusterrolebinding/ops-admin');
  });

  it('links to the Polaris dashboard only when it has its own address', async () => {
    const first = renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=shop`);
    await screen.findByRole('region', { name: 'Score' });
    expect(screen.queryByTestId('row-Polaris Dashboard')).toBeNull();
    first.unmount();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => audit }));
    saveConfig(PLUGIN_NAME, {
      dashboardCluster: 'main',
      dashboardUrl: 'https://polaris.example.com',
    });
    renderWithPolaris(<NamespacesListView />, `${PAGE}?namespace=shop`);
    const row = await screen.findByTestId('row-Polaris Dashboard');
    const link = within(row).getByRole('link');
    expect(link.getAttribute('href')).toBe('https://polaris.example.com');
    vi.unstubAllGlobals();
  });
});

it('shows an error with a retry', async () => {
  request.mockRejectedValue(new Error('boom'));
  renderWithPolaris(<NamespacesListView />, PAGE);
  expect((await screen.findByRole('alert')).textContent).toContain('boom');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
});

it.each(['gone', 'empty', 'ignored'])('never reports a clean audit for %s', async name => {
  const empty = { ...audit.Results[2], Namespace: 'empty' };
  const ignored = {
    ...empty,
    Namespace: 'ignored',
    Results: {
      custom: { Severity: 'ignore', Message: 'skip', Category: 'Custom', Success: false },
    },
  };
  request.mockResolvedValue({ ...audit, Results: [empty, ignored] });
  renderWithPolaris(<NamespacesListView />, PAGE + '?namespace=' + name);
  const panel = await screen.findByLabelText('Polaris — ' + name);
  expect(panel).toHaveTextContent(name === 'gone' ? /missing from/ : /No checks were evaluated/);
  expect(panel).not.toHaveTextContent(/100%|All checks pass/);
});
it('still reports a real passing namespace', async () => {
  renderWithPolaris(<NamespacesListView />, PAGE + '?namespace=billing');
  expect(await screen.findByText('All checks pass.')).toBeTruthy();
});
