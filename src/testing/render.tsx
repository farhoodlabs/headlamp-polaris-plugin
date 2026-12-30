import { render } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { clearAudits } from '../api/auditStore';
import { AuditData } from '../api/polaris';
import { PolarisDataProvider } from '../api/PolarisDataContext';
import auditJson from './audit.json';
import { request, resetHeadlamp } from './headlamp';

/** An invented audit with every shape that real ones contain. */
export const audit = auditJson as AuditData;

/** Resets Headlamp and the shared audit store, and lets Polaris answer with `audit`. */
export function resetPolaris() {
  resetHeadlamp();
  clearAudits();
  request.mockReset().mockResolvedValue(audit);
}

/** Renders a component the way index.tsx registers it. */
export function renderWithPolaris(
  element: React.ReactElement,
  path = '/c/main/polaris',
  resourceCluster?: string
) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PolarisDataProvider resourceCluster={resourceCluster}>{element}</PolarisDataProvider>
    </MemoryRouter>
  );
}

/** Text of the table rows in a section, without the header. */
export function rowsOf(section: HTMLElement): string[][] {
  return Array.from(section.querySelectorAll('tbody tr'), row =>
    Array.from(row.querySelectorAll('td'), cell => cell.textContent ?? '')
  );
}
