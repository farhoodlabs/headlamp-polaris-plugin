import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshAudit } from '../api/auditStore';
import { DEFAULT_DASHBOARD_URL } from '../api/settings';
import { headlamp, request } from '../testing/headlamp';
import { audit, renderWithPolaris, resetPolaris, rowsOf } from '../testing/render';
import { KubeObject } from './common';
import InlineAuditSection from './InlineAuditSection';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

beforeEach(resetPolaris);

function makeResource(name: string, metadata = {}, kind = 'Deployment') {
  const patch = vi.fn().mockResolvedValue({});
  const resource = { kind, metadata: { name, namespace: 'shop', ...metadata }, patch };
  return { patch, resource: resource as unknown as KubeObject };
}

describe('results', () => {
  it('lists the same failures that the summary counts, with their containers', async () => {
    renderWithPolaris(<InlineAuditSection resource={makeResource('web').resource} />);
    const failing = await screen.findByRole('region', { name: 'Failing Checks' });
    expect(rowsOf(failing).map(row => row.slice(0, 3))).toEqual([
      ['Run as Root', 'danger', 'app, proxy'],
      ['Deployment Replicas', 'warning', '—'],
      ['Topology Spread Constraint', 'warning', '—'],
    ]);
    expect(screen.getByTestId('row-Score').textContent).toContain('50%');
  });

  it('lists a failure of the Deployment itself when nothing else fails', async () => {
    renderWithPolaris(<InlineAuditSection resource={makeResource('worker').resource} />);
    const failing = await screen.findByRole('region', { name: 'Failing Checks' });
    expect(rowsOf(failing).map(row => row[0])).toEqual(['Deployment Replicas']);
    expect(screen.getByRole('button', { name: 'Add Exemption' })).toBeTruthy();
  });

  it('links to the namespace report in the current cluster', async () => {
    renderWithPolaris(<InlineAuditSection resource={makeResource('web').resource} />);
    const link = await screen.findByRole('link', { name: 'All results in shop' });
    expect(link.getAttribute('href')).toBe('/c/main/polaris/namespaces?namespace=shop');
  });
});

describe('without results', () => {
  it('explains that a new workload is not in the audit yet', async () => {
    renderWithPolaris(<InlineAuditSection resource={makeResource('new').resource} />);
    expect(await screen.findByText(/isn't in the latest Polaris audit/)).toBeTruthy();
    expect(screen.queryByText(/install Polaris/)).toBeNull();
  });

  it('points to the owner of a Job', async () => {
    const ownerReferences = [{ kind: 'CronJob', name: 'nightly', controller: true }];
    const { resource } = makeResource('nightly-1', { ownerReferences }, 'Job');
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    expect((await screen.findByRole('link', { name: 'nightly' })).getAttribute('href')).toBe(
      '/c/main/cronjob/shop/nightly'
    );
  });

  it('shows why Polaris could not be reached', async () => {
    request.mockRejectedValue(Object.assign(new Error('x'), { status: 503 }));
    renderWithPolaris(<InlineAuditSection resource={makeResource('web').resource} />);
    expect((await screen.findByRole('alert')).textContent).toContain('not reachable (503)');
  });
});

describe('exemptions', () => {
  const annotations = {
    'polaris.fairwinds.com/hostIPCSet-exempt': 'true',
    'polaris.fairwinds.com/exempt': 'true',
  };

  it('lists the exemptions that are set', async () => {
    renderWithPolaris(
      <InlineAuditSection resource={makeResource('web', { annotations }).resource} />
    );
    const section = await screen.findByRole('region', { name: 'Exemptions' });
    expect(rowsOf(section).map(row => row.slice(0, 2))).toEqual([
      ['All checks', 'polaris.fairwinds.com/exempt'],
      ['Host IPC', 'polaris.fairwinds.com/hostIPCSet-exempt'],
    ]);
    await screen.findByText('Failing Checks');
    expect(screen.queryByText('Add Exemption')).toBeNull();
  });

  it('adds the selected checks', async () => {
    const { resource, patch } = makeResource('web');
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add Exemption' }));
    const dialog = screen.getByRole('dialog', { name: 'Add Exemptions' });
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toHaveProperty('disabled', true);
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Deployment Replicas' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Run as Root' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Run as Root' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(patch).toHaveBeenCalledWith({
      metadata: {
        annotations: { 'polaris.fairwinds.com/deploymentMissingReplicas-exempt': 'true' },
      },
    });
    expect((await screen.findByText(/Exemption added/)).textContent).toContain(
      'next Polaris audit'
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('hides already covered failures while waiting for the next audit', async () => {
    const { resource } = makeResource('web', {
      annotations: { 'polaris.fairwinds.com/deploymentMissingReplicas-exempt': 'true' },
    });
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(await screen.findByText('Add Exemption'));
    expect(screen.queryByRole('checkbox', { name: 'Deployment Replicas' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Run as Root' })).toBeTruthy();
  });

  it('rechecks watched annotations before a pending selection can be applied', async () => {
    const { resource, patch } = makeResource('web');
    let update!: (value: Record<string, string>) => void;
    function Watch() {
      const [current, setCurrent] = React.useState<Record<string, string>>({});
      update = setCurrent;
      resource.metadata.annotations = current;
      return <InlineAuditSection resource={resource} />;
    }
    renderWithPolaris(<Watch />);
    await userEvent.click(await screen.findByText('Add Exemption'));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Run as Root' }));
    act(() => update({ 'polaris.fairwinds.com/runAsRootAllowed-exempt': 'true' }));
    expect(screen.queryByRole('checkbox', { name: 'Run as Root' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    act(() => update(annotations));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Add Exemption')).toBeNull();
    expect(patch).not.toHaveBeenCalled();
  });

  it('can exempt from all checks', async () => {
    const { resource, patch } = makeResource('web');
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add Exemption' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exempt from all checks' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(patch).toHaveBeenCalledWith({
      metadata: { annotations: { 'polaris.fairwinds.com/exempt': 'true' } },
    });
  });

  it('changes nothing on Cancel', async () => {
    const { resource, patch } = makeResource('web');
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add Exemption' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Run as Root' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(patch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add Exemption' }));
    expect(screen.getByRole('checkbox', { name: 'Run as Root' })).toHaveProperty('checked', false);
  });

  it('removes an exemption by deleting the annotation', async () => {
    const { resource, patch } = makeResource('web', { annotations });
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Remove exemption: Host IPC' })
    );
    expect(patch).toHaveBeenCalledWith({
      metadata: { annotations: { 'polaris.fairwinds.com/hostIPCSet-exempt': null } },
    });
    expect(await screen.findByText(/Exemption removed/)).toBeTruthy();
  });

  it('reports a failed change', async () => {
    const { resource, patch } = makeResource('web', { annotations });
    patch.mockRejectedValue(new Error('Forbidden'));
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Remove exemption: All checks' })
    );
    expect((await screen.findByRole('alert')).textContent).toContain('Forbidden');
  });

  it('is read-only without permission to patch the workload', async () => {
    headlamp.canPatch = false;
    renderWithPolaris(
      <InlineAuditSection resource={makeResource('web', { annotations }).resource} />
    );
    await screen.findByRole('region', { name: 'Exemptions' });
    await waitFor(() => expect(screen.queryAllByRole('button')).toEqual([]));
  });
});

it('uses the drawer resource cluster for requests and navigation', async () => {
  const { resource } = makeResource('web');
  resource.cluster = 'other';
  renderWithPolaris(<InlineAuditSection resource={resource} />, '/c/main/pods', resource.cluster);
  expect(await screen.findByRole('link', { name: 'All results in shop' })).toHaveAttribute(
    'href',
    '/c/other/polaris/namespaces?namespace=shop'
  );
  expect(request).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ cluster: 'other' })
  );
});

it.each(['2026-01-02T00:00:00Z', '2025-06-01T00:00:00Z'])(
  'withholds old failures from a new incarnation created %s',
  async creationTimestamp => {
    const { resource } = makeResource('web', {
      creationTimestamp,
      annotations: { 'polaris.fairwinds.com/exempt': 'true' },
    });
    renderWithPolaris(<InlineAuditSection resource={resource} />);
    await screen.findByText(/isn't in the latest Polaris audit/);
    expect(screen.queryByText('Run as Root')).toBeNull();
    expect(screen.queryByText('Add Exemption')).toBeNull();
    expect(screen.getByText('All checks')).toBeTruthy();
  }
);

it('shows no score on a workload without evaluated checks', async () => {
  request.mockResolvedValue({
    ...audit,
    Results: [{ ...audit.Results[0], Results: {}, PodResult: null }],
  });
  renderWithPolaris(<InlineAuditSection resource={makeResource('web').resource} />);
  await screen.findByText('No checks were evaluated here.');
  expect(screen.queryByTestId('row-Score')).toBeNull();
});

it('keeps live exemptions available independently of audit access', async () => {
  request.mockRejectedValue(new Error('offline'));
  const { resource } = makeResource('web', {
    annotations: { 'polaris.fairwinds.com/exempt': 'true' },
  });
  renderWithPolaris(<InlineAuditSection resource={resource} />);
  await screen.findByRole('alert');
  expect(screen.getByText('All checks')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove exemption: All checks' })).toBeTruthy();
  expect(screen.queryByText('Add Exemption')).toBeNull();
});

it('labels a retained audit, offers Retry and disables additions until recovery', async () => {
  renderWithPolaris(<InlineAuditSection resource={makeResource('web').resource} />);
  await screen.findByText('Add Exemption');
  request.mockRejectedValueOnce(new Error('offline'));
  await act(async () => {
    await refreshAudit({ cluster: 'main', dashboardUrl: DEFAULT_DASHBOARD_URL });
  });
  expect(screen.getByText(/Audited/)).toHaveTextContent(audit.AuditTime);
  expect(screen.queryByText('Add Exemption')).toBeNull();
  await userEvent.click(screen.getByText('Retry'));
  await screen.findByText('Add Exemption');
  expect(screen.queryByRole('alert')).toBeNull();
});
