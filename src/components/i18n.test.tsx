import { screen } from '@testing-library/react';
import React from 'react';
import { expect, it, vi } from 'vitest';
import { request } from '../testing/headlamp';
import { renderWithPolaris, resetPolaris } from '../testing/render';
import NamespacesListView from './NamespacesListView';

vi.mock('@kinvolk/headlamp-plugin/lib', async () => {
  const { lib } = await import('../testing/headlamp');
  const { default: es } = await import('../../locales/es/translation.json');
  const messages: Record<string, string> = es;
  return {
    ...lib,
    useTranslation: (name: string) => ({
      ready: name === 'headlamp-polaris',
      i18n: {},
      t: (key: string, values: Record<string, string>) =>
        messages[key]?.replace(/{{(\w+)}}/g, (_, k) => values[k]),
    }),
  };
});
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);

it('translates the panel, interpolates names and preserves raw messages', async () => {
  resetPolaris();
  renderWithPolaris(<NamespacesListView />, '/c/main/polaris/namespaces?namespace=shop');
  await screen.findByRole('dialog', { name: 'Polaris — shop' });
  expect(screen.getByRole('button', { name: 'Cerrar panel' })).toBeTruthy();
  expect(screen.getByText('Ejecución como root')).toBeTruthy();
  expect(screen.getAllByText('Only one replica is scheduled')).toHaveLength(2);
});
it('translates errors without treating the API response as a translation key', async () => {
  resetPolaris();
  request.mockRejectedValue(new Error('Score'));
  renderWithPolaris(<NamespacesListView />);
  expect(
    await screen.findByText('No se pudieron cargar los resultados de Polaris: Score')
  ).toBeTruthy();
});
