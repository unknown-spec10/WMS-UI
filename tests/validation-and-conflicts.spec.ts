import { expect, test } from '@playwright/test';
import {
  apiCall,
  cellByCode,
  cellCode,
  credentials,
  firstFreeCell,
  getAccessToken,
  loginViaUI,
  waitForGrid,
} from './helpers';

test('API and UI surface validation and conflict errors', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('TECHNICIAN'));
  await waitForGrid(page);
  const token = await getAccessToken(page);
  const unique = Date.now();

  // Transfer point A1 is never a valid storage destination.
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

  // Self-contained 409: pick a free cell, create the occupancy ourselves, then
  // confirm both the API and the already-open UI form report the conflict.
  const freeCell = firstFreeCell(page);
  await expect(freeCell).toBeVisible();
  const code = await cellCode(freeCell);

  await freeCell.click();
  await expect(page.getByTestId('load-pallet-modal')).toBeVisible();
  await expect(page.getByTestId('destination')).toHaveValue(code);
  await page.getByTestId('pallet-number').fill(`PAL-UI-CONF-${unique}`);
  await page.getByTestId('barcode').fill(`BC-UI-CONF-${unique}`);
  await page.getByTestId('product-name').fill('UI conflict check');
  await page.getByTestId('quantity').fill('2');

  let loaded = false;
  try {
    const setupLoad = await apiCall(request, 'POST', '/api/pallets/load/', {
      token,
      body: {
        pallet_number: `PAL-CONF-${unique}`,
        barcode: `BC-CONF-${unique}`,
        product_name: 'Self-contained conflict setup',
        quantity: 1,
        destination: code,
      },
    });
    expect(setupLoad.status).toBe(201);
    loaded = true;
    await expect(cellByCode(page, code)).toHaveAttribute(
      'data-status',
      'OCCUPIED',
    );

    const conflictAttempt = await apiCall(request, 'POST', '/api/pallets/load/', {
      token,
      body: {
        pallet_number: `PAL-CONF2-${unique}`,
        barcode: `BC-CONF2-${unique}`,
        product_name: 'Race condition',
        quantity: 1,
        destination: code,
      },
    });
    expect(conflictAttempt.status).toBe(409);
    expect(JSON.stringify(conflictAttempt.payload)).toContain('already occupied');

    await page.getByTestId('submit-load').click();
    const errorBox = page.getByTestId('load-error');
    await expect(errorBox).toBeVisible();
    await expect(errorBox).toContainText('occupied');
    await expect(page.getByTestId('load-pallet-modal')).toBeVisible();
  } finally {
    if (loaded) {
      await apiCall(request, 'POST', '/api/pallets/unload/', {
        token,
        body: { location_code: code },
      });
    }
  }
});
