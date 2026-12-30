import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { PolarisSettings as Settings } from '../api/settings';
import { headlamp, request } from '../testing/headlamp';
import { audit, resetPolaris } from '../testing/render';
import PolarisSettings from './PolarisSettings';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

beforeEach(resetPolaris);

/** Holds the unsaved values, like Headlamp's settings page. */
function SettingsPage({
  initial,
  onChange,
}: {
  initial?: Settings;
  onChange?: (s: Settings) => void;
}) {
  const [data, setData] = React.useState(initial);
  return (
    <PolarisSettings
      data={data}
      onDataChange={values => {
        setData(values);
        onChange?.(values);
      }}
    />
  );
}
const urlField = () => screen.getByRole('textbox', { name: 'Dashboard URL' });

it('hands changes to Headlamp and stores nothing itself', async () => {
  const onChange = vi.fn();
  render(<SettingsPage initial={{ refreshInterval: 600 }} onChange={onChange} />);
  await userEvent.clear(urlField());
  await userEvent.type(urlField(), '/x');
  expect(onChange).toHaveBeenLastCalledWith({ refreshInterval: 600, dashboardUrl: '/x' });
  await userEvent.click(screen.getByRole('combobox'));
  await userEvent.click(screen.getByRole('option', { name: '1 minute' }));
  expect(onChange).toHaveBeenLastCalledWith({ refreshInterval: 60, dashboardUrl: '/x' });
  expect(localStorage.length).toBe(0);
});

it('flags a URL that cannot be used', async () => {
  render(<SettingsPage initial={{ dashboardUrl: 'javascript:alert(1)' }} />);
  expect(urlField().getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByRole('button', { name: 'Test Connection' })).toHaveProperty('disabled', true);
  await userEvent.clear(urlField());
  expect(urlField().getAttribute('aria-invalid')).toBe('false');
});

it('tests the URL on the form, before it is saved, in a chosen cluster', async () => {
  headlamp.clusters = ['main', 'other'];
  render(<SettingsPage initial={{ dashboardUrl: '/unsaved' }} />);
  await userEvent.click(screen.getByRole('combobox', { name: 'Cluster to test' }));
  await userEvent.click(screen.getByRole('option', { name: 'other' }));
  await userEvent.click(screen.getByRole('button', { name: 'Test Connection' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Connected to other');
  expect(request).toHaveBeenCalledWith('/unsaved/results.json', {
    method: 'GET',
    cluster: 'other',
  });
});

it('shows why a test failed', async () => {
  request.mockRejectedValue(Object.assign(new Error('x'), { status: 403 }));
  render(<SettingsPage />);
  await userEvent.click(screen.getByRole('button', { name: 'Test Connection' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Access denied (403)');
});

it('requires an explicit binding and describes a direct test by origin', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => request() });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const onChange = vi.fn();
    render(
      <SettingsPage
        initial={{ dashboardUrl: 'https://polaris.example.com/report' }}
        onChange={onChange}
      />
    );
    const test = screen.getByRole('button', { name: 'Test Connection' });
    expect(test).toBeDisabled();
    await userEvent.click(screen.getByRole('combobox', { name: 'Dashboard cluster' }));
    await userEvent.click(screen.getByRole('option', { name: 'main' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ dashboardCluster: 'main' })
    );
    await userEvent.click(test);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Connected to https://polaris.example.com'
    );
    await userEvent.clear(urlField());
    expect(onChange.mock.lastCall?.[0].dashboardCluster).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('discards a pending test after editing the URL and clears feedback on cluster changes', async () => {
  headlamp.clusters = ['main', 'other'];
  let finish!: (value: unknown) => void;
  request.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
  render(<SettingsPage initial={{ dashboardUrl: '/first' }} />);
  const button = screen.getByRole('button', { name: 'Test Connection' });
  await userEvent.click(button);
  await userEvent.type(urlField(), '-edited');
  finish(await request());
  await userEvent.click(screen.getByRole('combobox', { name: 'Cluster to test' }));
  expect(screen.queryByRole('alert')).toBeNull();
  await userEvent.click(screen.getByRole('option', { name: 'other' }));
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connected to other');
  await userEvent.click(screen.getByRole('combobox', { name: 'Cluster to test' }));
  await userEvent.click(screen.getByRole('option', { name: 'main' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('rejects an incomplete response in settings and accepts a later valid audit', async () => {
  request.mockResolvedValueOnce({ ...audit, ClusterInfo: null });
  render(<SettingsPage />);
  const button = screen.getByRole('button', { name: 'Test Connection' });
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('not with Polaris results');
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connected to main');
});

it('allows a fresh test after timeout and ignores the late response', async () => {
  vi.useFakeTimers();
  try {
    let resolveFirst!: (value: unknown) => void;
    const first = new Promise(resolve => {
      resolveFirst = resolve;
    });
    const get = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValue({ ok: true, json: async () => audit });
    vi.stubGlobal('fetch', get);
    render(
      <SettingsPage
        initial={{ dashboardUrl: 'https://polaris.example.com', dashboardCluster: 'main' }}
      />
    );
    const button = screen.getByRole('button', { name: 'Test Connection' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(120000));
    expect(screen.getByRole('alert')).toHaveTextContent('timed out');
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('alert')).toHaveTextContent('Connected to');
    await act(async () => {
      resolveFirst({ ok: false, status: 404 });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Connected to');
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
