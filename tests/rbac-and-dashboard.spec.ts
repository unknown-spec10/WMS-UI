import { expect, test } from '@playwright/test';
import {
  apiCall,
  credentials,
  getAccessToken,
  loginViaUI,
  type DashboardResponse,
} from './helpers';

test('role guards, dashboard rendering and API RBAC are enforced', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('AUDITOR'));

  await expect(page.getByTestId('load-pallet-button')).toHaveCount(0);

  await page.getByTestId('nav-dashboard').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const auditorToken = await getAccessToken(page);
  const dashboard = await apiCall<DashboardResponse>(
    request,
    'GET',
    '/api/dashboard/',
    { token: auditorToken },
  );
  expect(dashboard.status).toBe(200);
  expect(dashboard.payload.history).toHaveLength(7);

  await expect(page.getByTestId('kpi-occupied')).toHaveText(
    String(dashboard.payload.current.occupied),
  );
  await expect(page.getByTestId('kpi-free')).toHaveText(
    String(dashboard.payload.current.free),
  );
  await expect(page.getByTestId('kpi-total')).toHaveText('24');
  await expect(
    page.getByTestId('occupancy-chart').locator('svg.recharts-surface').first(),
  ).toBeVisible();
  await expect(page.getByTestId('active-pallets-table')).toBeVisible();
  await expect(page.getByTestId('recent-movements-table')).toBeVisible();

  const auditorLoad = await apiCall(request, 'POST', '/api/pallets/load/', {
    token: auditorToken,
    body: {
      pallet_number: `PAL-RBAC-${Date.now()}`,
      barcode: 'BC-RBAC',
      product_name: 'Forbidden',
      quantity: 1,
      destination: 'A2',
    },
  });
  expect(auditorLoad.status).toBe(403);

  await page.getByTestId('logout-button').click();
  await loginViaUI(page, credentials('TECHNICIAN'));
  const technicianToken = await getAccessToken(page);

  const technicianDashboard = await apiCall(
    request,
    'GET',
    '/api/dashboard/',
    { token: technicianToken },
  );
  expect(technicianDashboard.status).toBe(403);

  await page.goto('/dashboard');
  await expect(page.getByTestId('access-denied')).toBeVisible();
});
