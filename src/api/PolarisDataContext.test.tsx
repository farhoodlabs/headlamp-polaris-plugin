import { act, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request, saveConfig, setCluster } from '../testing/headlamp';
import { audit, resetPolaris } from '../testing/render';
import { PolarisDataProvider, usePolarisDataContext } from './PolarisDataContext';
import { DEFAULT_DASHBOARD_URL, PLUGIN_NAME } from './settings';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);

function Probe({ id = 'probe' }: { id?: string }) {
  const { cluster, data, loading, error } = usePolarisDataContext();
  return (
    <div data-testid={id}>
      {[cluster, data?.DisplayName ?? 'no data', loading ? 'loading' : 'idle', error].join('|')}
    </div>
  );
}

const renderProbe = (id?: string) =>
  render(
    <PolarisDataProvider>
      <Probe id={id} />
    </PolarisDataProvider>
  );
const text = (id = 'probe') => screen.getByTestId(id).textContent;
const named = (DisplayName: string) => ({ ...audit, DisplayName });

beforeEach(resetPolaris);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sharing', () => {
  it('downloads the audit once for separate React trees', async () => {
    renderProbe('details');
    renderProbe('page');
    await waitFor(() => expect(text('page')).toBe('main|example|idle|'));
    expect(text('details')).toBe('main|example|idle|');
    renderProbe('later');
    expect(text('later')).toBe('main|example|idle|');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(`${DEFAULT_DASHBOARD_URL}results.json`, {
      method: 'GET',
      cluster: 'main',
    });
  });

  it('refreshes once per interval, however many components are mounted', async () => {
    vi.useFakeTimers();
    renderProbe('a');
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    renderProbe('b');
    await act(() => vi.advanceTimersByTimeAsync(299_000));
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe('clusters', () => {
  it('drops the previous cluster at once and loads the new one', async () => {
    renderProbe();
    await waitFor(() => expect(text()).toContain('example'));
    request.mockResolvedValue(named('second'));
    act(() => setCluster('other'));
    expect(text()).toBe('other|no data|loading|');
    await waitFor(() => expect(text()).toBe('other|second|idle|'));
  });

  it('ignores a late answer from the previous cluster', async () => {
    let answerFirst: (value: unknown) => void = () => {};
    request.mockReturnValueOnce(new Promise(resolve => (answerFirst = resolve)));
    renderProbe();
    request.mockResolvedValue(named('second'));
    act(() => setCluster('other'));
    await waitFor(() => expect(text()).toContain('second'));
    await act(async () => answerFirst(audit));
    expect(text()).toBe('other|second|idle|');
  });

  it('requests nothing outside a cluster', () => {
    setCluster(null);
    renderProbe();
    expect(text()).toBe('|no data|idle|');
    expect(request).not.toHaveBeenCalled();
  });
});

describe('settings', () => {
  it('loads from a new URL as soon as it is saved', async () => {
    renderProbe();
    await waitFor(() => expect(text()).toContain('example'));
    act(() => saveConfig(PLUGIN_NAME, { dashboardUrl: '/custom' }));
    await waitFor(() =>
      expect(request).toHaveBeenLastCalledWith('/custom/results.json', expect.anything())
    );
    await waitFor(() => expect(text()).toContain('idle'));
  });
});

describe('errors', () => {
  it('keeps the last audit when a refresh fails', async () => {
    vi.useFakeTimers();
    renderProbe();
    await act(() => vi.advanceTimersByTimeAsync(0));
    request.mockRejectedValue(Object.assign(new Error('x'), { status: 503 }));
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(text()).toMatch(/^main\|example\|idle\|Polaris dashboard not reachable \(503\)/);
  });

  it.each([
    [403, /Access denied \(403\).*services\/proxy/],
    [404, /not reachable \(404\)/],
    [undefined, /Could not load Polaris results: boom/],
  ])('explains status %s from the service proxy', async (status, message) => {
    request.mockRejectedValue(Object.assign(new Error('boom'), { status }));
    renderProbe();
    await waitFor(() => expect(text()).toMatch(message));
  });

  it.each([
    [401, /Access denied \(401\).*CORS/],
    [403, /Access denied \(403\).*CORS/],
    [404, /not found \(404\)/],
    [500, /HTTP 500/],
  ])('explains status %s from a full URL', async (status, message) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status });
    vi.stubGlobal('fetch', fetchMock);
    saveConfig(PLUGIN_NAME, {
      dashboardCluster: 'main',
      dashboardUrl: 'https://polaris.example.com/',
    });
    renderProbe();
    await waitFor(() => expect(text()).toMatch(message));
    expect(fetchMock).toHaveBeenCalledWith('https://polaris.example.com/results.json', {
      signal: expect.anything(),
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects an answer that is not an audit', async () => {
    request.mockResolvedValue({ kind: 'Status' });
    renderProbe();
    await waitFor(() => expect(text()).toContain('not with Polaris results'));
  });
});

it('throws outside a provider', () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<Probe />)).toThrow('within a PolarisDataProvider');
  consoleError.mockRestore();
});

it('limits a direct URL to the bound cluster and uses the service proxy elsewhere', async () => {
  const direct = vi.fn().mockResolvedValue({ ok: true, json: async () => named('direct') });
  vi.stubGlobal('fetch', direct);
  const dashboardUrl = 'https://polaris.example.com';
  saveConfig(PLUGIN_NAME, { dashboardUrl });
  renderProbe();
  await waitFor(() => expect(text()).toContain('main|example'));
  expect(direct).not.toHaveBeenCalled();
  act(() => saveConfig(PLUGIN_NAME, { dashboardUrl, dashboardCluster: 'main' }));
  await waitFor(() => expect(text()).toContain('main|direct'));
  request.mockResolvedValue(named('second'));
  act(() => setCluster('other'));
  await waitFor(() => expect(text()).toContain('other|second'));
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('/proxy/results.json'), {
    method: 'GET',
    cluster: 'other',
  });
  act(() => setCluster('main'));
  await waitFor(() => expect(text()).toContain('main|direct'));
  expect(direct).toHaveBeenCalledTimes(1);
});

it('shares failed polls across staggered mounts and expires idle entries', async () => {
  vi.useFakeTimers();
  request.mockRejectedValue(new Error('offline'));
  const first = renderProbe('a');
  await act(() => vi.advanceTimersByTimeAsync(20000));
  const second = renderProbe('b');
  await act(() => vi.advanceTimersByTimeAsync(279000));
  expect(request).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(request).toHaveBeenCalledTimes(2);
  first.unmount();
  second.unmount();
  await act(() => vi.advanceTimersByTimeAsync(300000));
  expect(request).toHaveBeenCalledTimes(2);
  renderProbe();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(request).toHaveBeenCalledTimes(3);
});

it('aborts a stalled direct response body and allows immediate recovery', async () => {
  vi.useFakeTimers();
  const { refreshAudit } = await import('./auditStore');
  const source = { cluster: 'main', dashboardUrl: 'https://polaris.example.com' };
  const get = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: () => new Promise(() => {}) })
    .mockResolvedValue({ ok: true, json: async () => audit });
  vi.stubGlobal('fetch', get);
  saveConfig(PLUGIN_NAME, { dashboardUrl: source.dashboardUrl, dashboardCluster: 'main' });
  renderProbe();
  await act(() => vi.advanceTimersByTimeAsync(120000));
  expect(text()).toContain('timed out');
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => {
    await refreshAudit(source);
  });
  expect(text()).toBe('main|example|idle|');
});
