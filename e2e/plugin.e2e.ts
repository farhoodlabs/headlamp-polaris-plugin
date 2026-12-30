import { expect, Page, test } from '@playwright/test';

const API = 'http://localhost:8765';
const WEB = '/c/main/deployments/shop/web';

interface ApiRequest {
  method: string;
  path: string;
  body?: { metadata?: { annotations?: Record<string, string | null> } };
}

async function getRequests(page: Page, method: string, path: string): Promise<ApiRequest[]> {
  const requests: ApiRequest[] = await (await page.request.get(`${API}/requests`)).json();
  return requests.filter(r => r.method === method && r.path.includes(path));
}

const getPanel = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Polaris — ${name}`, exact: true });
const getBadge = (page: Page) => page.getByRole('button', { name: /^Polaris: \d+%$/ });

test.beforeEach(async ({ page }) => {
  await page.request.get(`${API}/reset`);
});

test('overview shows the score and every segment, with one download', async ({ page }) => {
  await page.goto('/c/main/polaris');
  await expect(page.getByRole('heading', { name: 'Polaris — Overview' })).toBeVisible();
  await expect(getBadge(page)).toHaveText('Polaris: 57%');
  await expect(page.getByText('57%', { exact: true })).toBeVisible();

  const segments = page.getByRole('img', { name: 'Pass: 6, Warning: 3, Danger: 3' }).locator('> *');
  await expect(segments).toHaveCount(3);
  const colors = await segments.evaluateAll(elements =>
    elements.map(e => (e.clientWidth > 20 ? getComputedStyle(e).backgroundColor : 'too small'))
  );
  expect(new Set(colors).size).toBe(3);
  expect(colors).not.toContain('too small');

  expect(await getRequests(page, 'GET', 'results.json')).toHaveLength(1);
});

test('badge opens the overview, and is hidden outside a cluster', async ({ page }) => {
  await page.goto('/c/main/namespaces');
  await getBadge(page).click();
  await expect(page).toHaveURL(/\/c\/main\/polaris$/);
  await page.goto('/settings/general');
  await expect(page.getByText('Theme').first()).toBeVisible();
  await expect(getBadge(page)).toHaveCount(0);
});

test('namespace panel has a visible title and buttons that can be clicked', async ({ page }) => {
  await page.goto('/c/main/polaris/namespaces');
  await page.getByRole('button', { name: 'shop', exact: true }).click();
  const panel = getPanel(page, 'shop');
  await expect(
    panel.getByRole('cell', { name: 'Topology Spread Constraint', exact: true })
  ).toBeVisible();
  // A click fails if something else, such as the app bar, covers the button.
  await panel.getByRole('button', { name: 'Maximize panel' }).click();
  await panel.getByRole('button', { name: 'Close panel' }).click();
  await expect(panel).toHaveCount(0);
});

test('every link on the Polaris pages leads to a page', async ({ page }) => {
  const links = new Set<string>();
  for (const path of [
    '/polaris',
    '/polaris/namespaces?namespace=shop',
    '/polaris/namespaces?namespace=_cluster',
  ]) {
    await page.goto(`/c/main${path}`);
    await expect(page.getByRole('heading', { name: /^Polaris — / }).first()).toBeVisible();
    await expect(page.locator('table').first()).toBeVisible();
    const found = page.locator('main a[href], [role="dialog"] a[href]');
    for (const href of await found.evaluateAll(all => all.map(a => a.getAttribute('href') ?? '')))
      links.add(href);
  }
  expect([...links]).toEqual(
    expect.arrayContaining([
      '/c/main/polaris/namespaces',
      WEB,
      expect.stringMatching(/clusterrolebinding.*\/ops-admin$/),
    ])
  );

  for (const link of links) {
    await page.goto(link);
    const name = link.split('/').pop() ?? '';
    await expect(
      page
        .locator('main')
        .getByText(name === 'namespaces' ? 'Namespaces' : name)
        .first()
    ).toBeVisible();
    await expect(page.getByText("This page doesn't exist")).toHaveCount(0);
  }
});

test('workload page lists failures and links to the namespace', async ({ page }) => {
  await page.goto(WEB);
  for (const check of ['Run as Root', 'Deployment Replicas', 'Topology Spread Constraint'])
    await expect(page.getByRole('cell', { name: check, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'app, proxy' })).toBeVisible();
  await page.getByRole('link', { name: 'All results in shop' }).click();
  await expect(getPanel(page, 'shop')).toBeVisible();
});

test('exemptions can be added and removed', async ({ page }) => {
  await page.goto(WEB);
  await page.getByRole('button', { name: 'Add Exemption' }).click();
  await page.getByRole('checkbox', { name: 'Deployment Replicas' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Exemption added.')).toBeVisible();
  await page.reload();
  await expect(
    page.getByText('polaris.fairwinds.com/deploymentMissingReplicas-exempt').last()
  ).toBeVisible();

  await page.getByRole('button', { name: 'Remove exemption: Host IPC' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /yes|confirm/i })
    .click();
  await expect(page.getByText('Exemption removed.')).toBeVisible();

  const patches = await getRequests(page, 'PATCH', '/deployments/web');
  expect(patches.map(patch => patch.body?.metadata?.annotations)).toEqual([
    { 'polaris.fairwinds.com/deploymentMissingReplicas-exempt': 'true' },
    { 'polaris.fairwinds.com/hostIPCSet-exempt': null },
  ]);
});

test('settings apply on Save, not while typing', async ({ page }) => {
  const custom = '/api/v1/namespaces/polaris/services/http:other:80/proxy/';
  const field = page.getByRole('textbox', { name: 'Dashboard URL' });
  // Headlamp writes saved settings to localStorage after half a second.
  const getStored = () => page.evaluate(() => localStorage.getItem('pluginConfigs') ?? '');

  await page.goto('/settings/plugins');
  if (process.env.HEADLAMP_VERSION !== 'v0.28.0') {
    await expect(page.getByRole('link', { name: 'Farhood Labs' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'headlamp-polaris' }).click();
  await page.getByRole('button', { name: 'Test Connection' }).click();
  await expect(page.getByText(/^Connected to main/)).toBeVisible();

  await field.fill(custom);
  await page.waitForTimeout(1000);
  expect(await getStored()).not.toContain(custom);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('link', { name: 'headlamp-polaris' }).click();
  await expect(field).not.toHaveValue(custom);

  await field.fill(custom);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(getStored).toContain(custom);
  await page.goto('/c/main/polaris');
  await expect(page.getByText(/not reachable \(404\)/)).toBeVisible();
});

test('uses Spanish from Headlamp while keeping Kubernetes names intact', async ({ page }) => {
  test.skip(process.env.HEADLAMP_VERSION === 'v0.28.0', 'No plugin translation hook');
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'es'));
  await page.goto('/c/main/polaris/namespaces?namespace=shop');
  const panel = getPanel(page, 'shop');
  await expect(panel.getByText('Comprobaciones fallidas', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Cerrar panel' })).toBeVisible();
  await expect(panel.getByText('Ejecución como root').first()).toBeVisible();
});
