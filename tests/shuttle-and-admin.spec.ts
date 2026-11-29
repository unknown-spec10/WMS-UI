import { expect, test } from '@playwright/test';
import {
  apiCall,
  credentials,
  getAccessToken,
  loginViaUI,
  type UserPayload,
} from './helpers';

test('admin password reset enables new login and invalidates old access and refresh tokens', async ({
  page,
  request,
}) => {
  await loginViaUI(page, credentials('ADMIN'));
  const adminToken = await getAccessToken(page);
  const username = `e2e_reset_${Date.now()}`;
  const oldPassword = `Old!${Date.now()}aA`;
  const newPassword = `New!${Date.now()}bB`;
  let createdId: number | null = null;

  try {
    const created = await apiCall<UserPayload>(request, 'POST', '/api/users/', {
      token: adminToken,
      body: { username, password: oldPassword, role: 'TECHNICIAN' },
    });
    expect(created.status).toBe(201);
    createdId = created.payload.id;

    const oldLogin = await apiCall<{ access: string; refresh: string }>(
      request,
      'POST',
      '/api/auth/login/',
      { body: { username, password: oldPassword } },
    );
    expect(oldLogin.status).toBe(200);
    expect(oldLogin.payload.access).toBeTruthy();
    expect(oldLogin.payload.refresh).toBeTruthy();

    await page.goto('/users');
    const row = page.getByTestId(`user-row-${username}`);
    await expect(row).toBeVisible();
    await page.getByTestId(`reset-password-${createdId}`).click();
    await page.getByTestId('reset-password-input').fill(newPassword);
    await page.getByTestId('submit-reset-password').click();
    await expect(page.getByTestId('reset-password-modal')).toBeHidden();
    await expect(page.getByTestId('users-banner')).toContainText(
      `Password reset for ${username}`,
    );

    await page.getByTestId('logout-button').click();
    await loginViaUI(page, { username, password: newPassword });
    await expect(page.locator('header').getByText(username, { exact: true })).toBeVisible();
    const newAccess = await getAccessToken(page);
    const newSession = await apiCall<UserPayload>(request, 'GET', '/api/auth/me/', {
      token: newAccess,
    });
    expect(newSession.status).toBe(200);
    expect(newSession.payload.username).toBe(username);

    const oldAccess = await apiCall(request, 'GET', '/api/auth/me/', {
      token: oldLogin.payload.access,
    });
    expect(oldAccess.status).toBe(401);
    const oldRefresh = await apiCall(request, 'POST', '/api/auth/refresh/', {
      body: { refresh: oldLogin.payload.refresh },
    });
    expect(oldRefresh.status).toBe(401);
  } finally {
    if (createdId !== null) {
      await apiCall(request, 'DELETE', `/api/users/${createdId}/`, {
        token: adminToken,
      });
    }
  }
});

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
