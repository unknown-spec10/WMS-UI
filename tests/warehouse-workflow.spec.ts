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

const timestamp = () => Date.now();

test('technician loads and unloads a pallet through the UI', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('TECHNICIAN'));
  await waitForGrid(page);

  const freeCell = firstFreeCell(page);
  await expect(freeCell).toBeVisible();
  const code = await cellCode(freeCell);
  const palletNumber = `PAL-E2E-${timestamp()}`;
  const barcode = `BC-E2E-${timestamp()}`;
  let token: string | null = null;

  try {
    token = await getAccessToken(page);

    await page.getByTestId('load-pallet-button').click();
    await expect(page.getByTestId('load-pallet-modal')).toBeVisible();
    await page.getByTestId('pallet-number').fill(palletNumber);
    await page.getByTestId('barcode').fill(barcode);
    await page.getByTestId('product-name').fill('E2E Test Widgets');
    await page.getByTestId('quantity').fill('7');
    await page.getByTestId('destination').selectOption(code);
    await page.getByTestId('submit-load').click();

    await expect(page.getByTestId('load-pallet-modal')).toBeHidden();
    const cell = cellByCode(page, code);
    await expect(cell).toHaveAttribute('data-status', 'OCCUPIED');
    await expect(cell).toContainText('Occupied');

    await cell.click();
    await expect(page.getByTestId('pallet-detail-modal')).toBeVisible();
    await expect(page.getByTestId('detail-pallet-number')).toHaveText(palletNumber);
    await expect(page.getByTestId('detail-barcode')).toHaveText(barcode);
    await expect(page.getByTestId('detail-product-name')).toHaveText(
      'E2E Test Widgets',
    );
    await expect(page.getByTestId('detail-quantity')).toHaveText('7');
    await expect(page.getByTestId('detail-location')).toHaveText(code);
    await expect(page.getByTestId('detail-loaded-at')).not.toHaveText('—');

    await page.getByTestId('unload-button').click();
    await expect(page.getByTestId('pallet-detail-modal')).toBeHidden();
    await expect(cell).toHaveAttribute('data-status', 'FREE');
    await expect(cell).toContainText('Free');
    await expect(page.getByTestId('action-banner')).toContainText(
      `unloaded from ${code}`,
    );
  } finally {
    // Keep reruns clean even when an assertion fails mid-flight.
    if (token) {
      await apiCall(request, 'POST', '/api/pallets/unload/', {
        token,
        body: { location_code: code },
      });
    }
  }
});
