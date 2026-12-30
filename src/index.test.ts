import { expect, it, vi } from 'vitest';

const { registerAppBarAction, registerRoute } = vi.hoisted(() => ({
  registerAppBarAction: vi.fn(),
  registerRoute: vi.fn(),
}));

vi.mock('@kinvolk/headlamp-plugin/lib', async () => ({
  ...(await import('./testing/headlamp')).lib,
  getPluginTranslation: undefined,
  registerAppBarAction,
  registerDetailsViewSection: vi.fn(),
  registerPluginSettings: vi.fn(),
  registerRoute,
  registerSidebarEntry: vi.fn(),
  registerSidebarEntryFilter: vi.fn(),
}));
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('./testing/headlamp')).commonComponents
);

it('registers the Polaris overview without adding a global app bar action', async () => {
  await import('./index');
  expect(registerRoute).toHaveBeenCalledWith(expect.objectContaining({ path: '/polaris' }));
  expect(registerAppBarAction).not.toHaveBeenCalled();
});
