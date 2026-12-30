import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DASHBOARD_URL, isValidDashboardUrl, resolveSettings } from './settings';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);

beforeEach(() => localStorage.clear());

describe('isValidDashboardUrl', () => {
  it.each(['/api/v1/x/proxy/', 'https://polaris.example.com', 'HTTP://localhost:8080/base'])(
    'accepts %s',
    url => expect(isValidDashboardUrl(url)).toBe(true)
  );

  it.each(['', 'polaris', '//evil.example', 'javascript:alert(1)', 'https://', 'ftp://x'])(
    'rejects "%s"',
    url => expect(isValidDashboardUrl(url)).toBe(false)
  );
});

describe('resolveSettings', () => {
  it('uses defaults', () => {
    expect(resolveSettings(undefined)).toEqual({
      refreshInterval: 300,
      dashboardUrl: DEFAULT_DASHBOARD_URL,
    });
  });

  it('prefers saved settings, then values from versions up to 1.0.x', () => {
    localStorage.setItem('polaris-plugin-refresh-interval', '600');
    localStorage.setItem('polaris-plugin-dashboard-url', '/old');
    expect(resolveSettings(undefined)).toEqual({ refreshInterval: 600, dashboardUrl: '/old' });
    expect(resolveSettings({ dashboardUrl: '/new' })).toEqual({
      refreshInterval: 600,
      dashboardUrl: '/new',
    });
  });

  it('falls back to the default for an empty or unusable URL', () => {
    localStorage.setItem('polaris-plugin-dashboard-url', '/old');
    expect(resolveSettings({ dashboardUrl: '' }).dashboardUrl).toBe(DEFAULT_DASHBOARD_URL);
    expect(resolveSettings({ dashboardUrl: 'https:/' }).dashboardUrl).toBe(DEFAULT_DASHBOARD_URL);
  });
});

it.each([
  'https://polaris.example.com/base?view=all',
  'https://polaris.example.com/base#details',
  '/proxy/?q=1',
  '/proxy/#frag',
  '/path with spaces',
])('rejects unsupported dashboard form %s', url => expect(isValidDashboardUrl(url)).toBe(false));
