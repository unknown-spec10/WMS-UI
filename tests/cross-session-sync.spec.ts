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

test('warehouse changes reach another session within five seconds', async ({
  browser,
  request,
}) => {
  const technicianContext = await browser.newContext();
  const auditorContext = await browser.newContext();
  const technician = await technicianContext.newPage();
  const auditor = await auditorContext.newPage();
  const palletNumber = `PAL-SYNC-${Date.now()}`;
  const barcode = `BC-SYNC-${Date.now()}`;
  const productName = 'Cross Session Pallet';
  const quantity = '4';
  let token: string | null = null;
  let code = '';

  try {
    await loginViaUI(technician, credentials('TECHNICIAN'));
    await waitForGrid(technician);
    await loginViaUI(auditor, credentials('AUDITOR'));
    await waitForGrid(auditor);

    // Keep the auditor tab in the foreground so its polling loop is active.
    await auditor.bringToFront();

    code = await cellCode(firstFreeCell(technician));
    await expect(cellByCode(auditor, code)).toHaveAttribute(
      'data-status',
      'FREE',
    );
    token = await getAccessToken(technician);

    await technician.getByTestId('load-pallet-button').click();
    await technician.getByTestId('pallet-number').fill(palletNumber);
    await technician.getByTestId('barcode').fill(barcode);
    await technician.getByTestId('product-name').fill(productName);
    await technician.getByTestId('quantity').fill(quantity);
    await technician.getByTestId('destination').selectOption(code);
    await technician.getByTestId('submit-load').click();
    await expect(technician.getByTestId('load-pallet-modal')).toBeHidden();

    await expect(cellByCode(auditor, code)).toHaveAttribute(
      'data-status',
      'OCCUPIED',
      { timeout: 5000 },
    );

    // Auditor reads the exact pallet details straight from /api/warehouse/
    // without ever visiting /dashboard.
    await cellByCode(auditor, code).click();
    await expect(auditor.getByTestId('pallet-detail-modal')).toBeVisible();
    await expect(auditor.getByTestId('detail-pallet-number')).toHaveText(
      palletNumber,
    );
    await expect(auditor.getByTestId('detail-barcode')).toHaveText(barcode);
    await expect(auditor.getByTestId('detail-product-name')).toHaveText(
      productName,
    );
    await expect(auditor.getByTestId('detail-quantity')).toHaveText(quantity);
    await expect(auditor.getByTestId('detail-location')).toHaveText(code);
    await expect(auditor.getByTestId('unload-button')).toHaveCount(0);
    await auditor.getByTestId('close-modal').click();
    await expect(auditor.getByTestId('pallet-detail-modal')).toBeHidden();

    await cellByCode(technician, code).click();
    await technician.getByTestId('unload-button').click();
    await expect(technician.getByTestId('pallet-detail-modal')).toBeHidden();

    await expect(cellByCode(auditor, code)).toHaveAttribute(
      'data-status',
      'FREE',
      { timeout: 5000 },
    );
  } finally {
    await technicianContext.close();
    await auditorContext.close();
    if (token && code) {
      await apiCall(request, 'POST', '/api/pallets/unload/', {
        token,
        body: { location_code: code },
      });
    }
  }
});
