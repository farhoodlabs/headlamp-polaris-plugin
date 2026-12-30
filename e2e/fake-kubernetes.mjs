// A Kubernetes API with just enough for Headlamp to show the pages that the plugin uses.
// It serves src/testing/audit.json as the Polaris results, and a resource for each entry
// in it. GET /requests lists what it was asked, so that tests can check it.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const audit = JSON.parse(
  readFileSync(new URL('../src/testing/audit.json', import.meta.url), 'utf8')
);
/** @type {{method:string, path:string, body:unknown}[]} */
const requests = [];
/** @type {Record<string, unknown>} */
let objects = {};

/** @param {string} name
 * @param {string} [namespace] */
function makeMetadata(name, namespace) {
  return {
    name,
    ...(namespace && { namespace }),
    uid: `${namespace}-${name}`,
    resourceVersion: '1',
    creationTimestamp: '2025-01-01T00:00:00Z',
    annotations: /** @type {Record<string,string>} */ ({}),
  };
}

function reset() {
  const deployment = (/** @type {string} */ name) => ({
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: makeMetadata(name, 'shop'),
    spec: {
      replicas: 1,
      selector: { matchLabels: { app: name } },
      strategy: { type: 'RollingUpdate' },
      template: {
        metadata: { labels: { app: name } },
        spec: { containers: [{ name: 'app', image: 'registry.example/app:1' }] },
      },
    },
    status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, conditions: [] },
  });
  const web = deployment('web');
  web.metadata.annotations['polaris.fairwinds.com/hostIPCSet-exempt'] = 'true';

  const rbac = 'rbac.authorization.k8s.io';
  const admin = { apiGroup: rbac, kind: 'ClusterRole', name: 'cluster-admin' };
  const group = [{ apiGroup: rbac, kind: 'Group', name: 'ops' }];
  objects = {
    '/api/v1/namespaces/shop': {
      kind: 'Namespace',
      metadata: makeMetadata('shop'),
      status: { phase: 'Active' },
    },
    '/api/v1/namespaces/billing': {
      kind: 'Namespace',
      metadata: makeMetadata('billing'),
      status: { phase: 'Active' },
    },
    '/apis/apps/v1/namespaces/shop/deployments/web': web,
    '/apis/apps/v1/namespaces/shop/deployments/worker': deployment('worker'),
    [`/apis/${rbac}/v1/namespaces/billing/rolebindings/exec`]: {
      kind: 'RoleBinding',
      metadata: makeMetadata('exec', 'billing'),
      roleRef: { ...admin, name: 'view' },
      subjects: group,
    },
    [`/apis/${rbac}/v1/clusterrolebindings/ops-admin`]: {
      kind: 'ClusterRoleBinding',
      metadata: makeMetadata('ops-admin'),
      roleRef: admin,
      subjects: group,
    },
  };
}

/** Splits an API path into its collection and, if there is one, the object name. */
function parse(/** @type {string} */ path) {
  const match = path.match(
    /^(\/api\/v1|\/apis\/[^/]+\/[^/]+)(?:\/namespaces\/([^/]+)(?=\/))?\/([^/]+)(?:\/([^/]+))?$/
  );
  return match && { base: match[1], namespace: match[2], resource: match[3], name: match[4] };
}

/** @param {NonNullable<ReturnType<typeof parse>>} collection */
function list({ base, namespace, resource }) {
  const items = Object.entries(objects).filter(([path]) => {
    const object = parse(path);
    return (
      object?.base === base &&
      object.resource === resource &&
      (!namespace || object.namespace === namespace)
    );
  });
  return {
    kind: 'List',
    apiVersion: 'v1',
    metadata: { resourceVersion: '1' },
    items: items.map(([, object]) => object),
  };
}

/** JSON merge patch (RFC 7396), where null deletes a key. */
/** @param {unknown} target
 * @param {unknown} patch
 * @returns {unknown} */
function merge(target, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  /** @type {Record<string, unknown>} */
  const result =
    target && typeof target === 'object' && !Array.isArray(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = merge(result[key], value);
  }
  return result;
}

/** @param {string} method
 * @param {string} path
 * @param {unknown} body
 * @returns {[number, unknown]} */
function respond(method, path, body) {
  if (path === '/requests') return [200, requests];
  if (path === '/reset') {
    reset();
    requests.length = 0;
    return [200, {}];
  }
  const payload = body && typeof body === 'object' ? body : {};
  requests.push({ method, path, body });

  if (path.startsWith('/api/v1/namespaces/polaris/services/')) {
    const isPolaris = path.endsWith('/http:polaris-dashboard:80/proxy/results.json');
    return isPolaris
      ? [200, audit]
      : [404, { kind: 'Status', code: 404, message: 'no such service' }];
  }
  if (path === '/version') return [200, { major: '1', minor: '34', gitVersion: 'v1.34.0' }];
  if (path === '/healthz' || path === '/readyz' || path === '/livez') return [200, 'ok'];
  if (path === '/api') return [200, { kind: 'APIVersions', versions: ['v1'] }];
  if (path === '/apis') return [200, { kind: 'APIGroupList', groups: [] }];
  if (path.endsWith('/selfsubjectaccessreviews'))
    return [201, { ...payload, status: { allowed: true } }];
  if (path.endsWith('/selfsubjectrulesreviews')) {
    const status = { resourceRules: [], nonResourceRules: [], incomplete: false };
    return [201, { ...payload, status }];
  }
  if (/^\/(api\/v1|apis\/[^/]+\/[^/]+)$/.test(path))
    return [200, { kind: 'APIResourceList', resources: [] }];

  const target = parse(path);
  if (target && !target.name && method === 'GET') return [200, list(target)];
  if (objects[path] && method === 'GET') return [200, objects[path]];
  if (objects[path] && method === 'PATCH') {
    objects[path] = merge(objects[path], body);
    return [200, objects[path]];
  }
  return [
    404,
    { kind: 'Status', apiVersion: 'v1', status: 'Failure', code: 404, message: 'not found' },
  ];
}

reset();
createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  let body;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  const [status, content] = respond(request.method ?? 'GET', path, body);
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(content));
})
  // Headlamp watches with WebSockets and falls back to what it already has.
  .on('upgrade', (_request, socket) => socket.destroy())
  .listen(8765, () => console.log('Fake Kubernetes API on port 8765'));
