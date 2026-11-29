import { expect, test } from '@playwright/test';
import {
  apiCall,
  credentials,
  getAccessToken,
  loginViaUI,
  waitForGrid,
  type WarehouseResponse,
} from './helpers';

test('API and UI surface validation and conflict errors', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('TECHNICIAN'));
  await waitForGrid(page);
  const token = await getAccessToken(page);
  const unique = Date.now();

  const transferAttempt = await apiCall(request, 'POST', '/api/pallets/load/', {
    token,
    body: {
      pallet_number: `PAL-BAD-${unique}`,
      barcode: `BC-BAD-${unique}`,
      product_name: 'Invalid destination',
      quantity: 1,
      destination: 'A1',
    },
  });
  expect(transferAttempt.status).toBe(400);
  expect(JSON.stringify(transferAttempt.payload)).toContain('A1');

  const warehouse = await apiCall<WarehouseResponse>(
    request,
    'GET',
    '/api/warehouse/',
    { token },
  );
  expect(warehouse.status).toBe(200);
  const occupied = warehouse.payload.locations.find(
    (location) =>
      location.status === 'OCCUPIED' && location.location_type === 'STORAGE',
  );
  expect(occupied).toBeTruthy();

  const conflictAttempt = await apiCall(request, 'POST', '/api/pallets/load/', {
    token,
    body: {
      pallet_number: `PAL-CONFLICT-${unique}`,
      barcode: `BC-CONFLICT-${unique}`,
      product_name: 'Race condition',
      quantity: 1,
      destination: occupied!.code,
    },
  });
  expect(conflictAttempt.status).toBe(409);
  expect(JSON.stringify(conflictAttempt.payload)).toContain('already occupied');

  await page.getByTestId('load-pallet-button').click();
  await page.getByTestId('pallet-number').fill(`PAL-UI-${unique}`);
  await page.getByTestId('barcode').fill(`BC-UI-${unique}`);
  await page.getByTestId('product-name').fill('UI conflict check');
  await page.getByTestId('quantity').fill('2');
  await page.getByTestId('destination').selectOption(occupied!.code);
  await page.getByTestId('submit-load').click();

  const errorBox = page.getByTestId('load-error');
  await expect(errorBox).toBeVisible();
  await expect(errorBox).toContainText('occupied');
  await expect(page.getByTestId('load-pallet-modal')).toBeVisible();
});
