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
    await technician.getByTestId('barcode').fill('BC-SYNC-E2E');
    await technician.getByTestId('product-name').fill('Cross Session Pallet');
    await technician.getByTestId('quantity').fill('4');
    await technician.getByTestId('destination').selectOption(code);
    await technician.getByTestId('submit-load').click();
    await expect(technician.getByTestId('load-pallet-modal')).toBeHidden();

    await expect(cellByCode(auditor, code)).toHaveAttribute(
      'data-status',
      'OCCUPIED',
      { timeout: 5000 },
    );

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
