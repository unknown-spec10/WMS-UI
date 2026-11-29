import { expect, test } from '@playwright/test';
import {
  apiCall,
  credentials,
  getAccessToken,
  loginViaUI,
  type UserPayload,
} from './helpers';

test('shuttle telemetry renders and admin can revoke a new user', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('ADMIN'));

  await page.getByTestId('nav-shuttle').click();
  await expect(page).toHaveURL(/\/shuttle$/);
  await expect(page.getByTestId('shuttle-identifier')).toHaveText('SH-001');
  await expect(page.getByTestId('shuttle-status')).toHaveText('Available');
  const batteryText = await page.getByTestId('shuttle-battery').textContent();
  expect(batteryText).toContain('%');
  expect(Number.parseInt(batteryText ?? '', 10)).toBeGreaterThan(0);
  await expect(page.getByTestId('shuttle-battery-bar')).toBeVisible();

  await page.getByTestId('nav-users').click();
  await expect(page).toHaveURL(/\/users$/);

  const username = `e2e_user_${Date.now()}`;
  const password = `E2e!${Date.now()}aA`;
  await page.getByTestId('create-user-button').click();
  await page.getByTestId('new-username').fill(username);
  await page.getByTestId('new-password').fill(password);
  await page.getByTestId('new-role').selectOption('TECHNICIAN');
  await page.getByTestId('submit-create-user').click();
  await expect(page.getByTestId('create-user-modal')).toBeHidden();

  const row = page.getByTestId(`user-row-${username}`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`user-status-${username}`)).toHaveText('Active');

  const token = await getAccessToken(page);
  const users = await apiCall<UserPayload[]>(request, 'GET', '/api/users/', {
    token,
  });
  expect(users.status).toBe(200);
  const created = users.payload.find((item) => item.username === username);
  expect(created).toBeTruthy();
  expect(created!.role).toBe('TECHNICIAN');

  await page.getByTestId(`remove-user-${created!.id}`).click();
  await expect(page.getByTestId(`user-status-${username}`)).toHaveText(
    'Inactive',
  );
  await expect(page.getByTestId(`reactivate-user-${created!.id}`)).toBeVisible();
});
