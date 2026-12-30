import { defineConfig } from '@playwright/test';

// Runs the built plugin in a Headlamp container, connected to a fake Kubernetes API.
// Build the plugin first. HEADLAMP_VERSION selects the version of Headlamp.
const version = process.env.HEADLAMP_VERSION ?? 'v0.47.0';
const mounts = [
  `${__dirname}/dist/locales:/headlamp/plugins/headlamp-polaris/locales:ro`,
  `${__dirname}/dist/main.js:/headlamp/plugins/headlamp-polaris/main.js:ro`,
  `${__dirname}/package.json:/headlamp/plugins/headlamp-polaris/package.json:ro`,
  `${__dirname}/e2e/kubeconfig.yaml:/kubeconfig.yaml:ro`,
];

const baseURL = 'http://localhost:4466';

// Chrome drops its connections (ERR_NETWORK_CHANGED) when a network interface appears, and
// Docker adds one for a container with its own network. Only Linux can share the host's.
const network =
  process.platform === 'linux'
    ? '--network host --add-host host.docker.internal:127.0.0.1'
    : '-p 4466:4466 --add-host host.docker.internal:host-gateway';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  // The tests share one fake cluster.
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL,
    // Newer versions of Headlamp cover the page with a welcome dialog on the first visit.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: baseURL,
          localStorage: [{ name: 'headlamp.welcome.dismissed', value: 'true' }],
        },
      ],
    },
    viewport: { width: 1280, height: 800 },
    trace: process.env.CI ? 'off' : 'retain-on-failure',
    screenshot: process.env.CI ? 'off' : 'only-on-failure',
  },
  webServer: [
    {
      command: 'node e2e/fake-kubernetes.mjs',
      url: 'http://localhost:8765/version',
    },
    {
      command: [
        'docker run --rm --name headlamp-polaris-e2e',
        network,
        ...mounts.map(mount => `-v "${mount}"`),
        `ghcr.io/headlamp-k8s/headlamp:${version} -kubeconfig /kubeconfig.yaml`,
      ].join(' '),
      url: `${baseURL}/plugins`,
      timeout: 120_000,
      stdout: 'pipe',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
  ],
});
