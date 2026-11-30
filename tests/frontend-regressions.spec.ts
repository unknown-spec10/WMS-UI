import { expect, test, type Page } from '@playwright/test';
import type {
  DashboardResponse,
  UserPayload,
  WarehouseLocation,
  WarehouseResponse,
} from '../src/api/types';
import { appUrl, installMockApp, seedSession } from './fixtures/mock-app';

const admin: UserPayload = {
  id: 1,
  username: 'admin',
  role: 'ADMIN',
  is_active: true,
};

const auditor: UserPayload = {
  id: 2,
  username: 'auditor',
  role: 'AUDITOR',
  is_active: true,
};

const technician: UserPayload = {
  id: 3,
  username: 'technician',
  role: 'TECHNICIAN',
  is_active: true,
};

const targetUser: UserPayload = {
  id: 4,
  username: 'target',
  role: 'TECHNICIAN',
  is_active: true,
};

async function mockUsersApi(page: Page, me: UserPayload = admin): Promise<void> {
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: me });
    } else if (pathname === '/api/users/') {
      await route.fulfill({ json: [admin, targetUser] });
    } else {
      await route.fallback();
    }
  });
}

function completeLocations(): WarehouseLocation[] {
  return ['A', 'B', 'C', 'D', 'E'].flatMap((col) =>
    [1, 2, 3, 4, 5].map((row) => {
      const code = `${col}${row}`;
      const transfer = code === 'A1';
      return {
        code,
        col,
        row,
        location_type: transfer ? 'TRANSFER' : 'STORAGE',
        status: transfer ? 'TRANSFER' : 'FREE',
        pallet: null,
      } satisfies WarehouseLocation;
    }),
  );
}

function warehousePayload(locations = completeLocations()): WarehouseResponse {
  return {
    summary: {
      total_storage: 24,
      occupied: locations.filter((location) => location.status === 'OCCUPIED').length,
      free: locations.filter((location) => location.status === 'FREE').length,
    },
    locations,
  };
}

const invalidLocationScenarios: { name: string; locations: unknown }[] = [
  {
    name: 'missing',
    locations: completeLocations().filter((location) => location.code !== 'E5'),
  },
  {
    name: 'null',
    locations: completeLocations().map((location) =>
      location.code === 'E5' ? null : location,
    ),
  },
  {
    name: 'duplicate',
    locations: completeLocations().map((location) =>
      location.code === 'E5'
        ? completeLocations().find((item) => item.code === 'B2')
        : location,
    ),
  },
  {
    name: 'invalid',
    locations: completeLocations().map((location) =>
      location.code === 'E5' ? { ...location, status: 'INVALID' } : location,
    ),
  },
];

const historyDates = [
  '2026-11-24',
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-28',
  '2026-11-29',
  '2026-11-30',
];

const dashboardPayload: DashboardResponse = {
  current: { total_storage: 24, occupied: 3, free: 21 },
  history: historyDates.map((date, index) => ({
    date,
    occupied: index + 1,
    free: 24 - (index + 1),
    is_live: index === historyDates.length - 1,
  })),
  active_pallets: [],
  recent_movements: [],
};

test('dialogs contain Tab and Shift+Tab and restore trigger focus', async ({ page }) => {
  await installMockApp(page);
  await mockUsersApi(page);
  await seedSession(page, admin);
  await page.goto(appUrl('/users'));

  const trigger = page.getByTestId('create-user-button');
  await trigger.click();
  const dialog = page.getByTestId('create-user-modal');
  const first = page.getByTestId('new-username');
  const last = page.getByTestId('submit-create-user');
  await expect(dialog).toBeVisible();
  await expect(first).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();

  // Programmatic focus behind the modal must also be pulled back inside.
  await trigger.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('a cached user without either token is discarded before protected rendering', async ({
  page,
}) => {
  await installMockApp(page);
  await page.addInitScript((staleUser) => {
    localStorage.clear();
    localStorage.setItem('wms.user', JSON.stringify(staleUser));
  }, admin);
  await page.goto(appUrl('/users'));

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('username')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wms.user'))).toBeNull();
});

test('a delayed /me response cannot restore a user after tokens disappear', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, { ...admin, username: 'stale-admin' });
  let releaseMe!: () => void;
  const meGate = new Promise<void>((resolve) => {
    releaseMe = resolve;
  });
  await page.route('http://api.test/api/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/api/auth/me/') {
      await meGate;
      await route.fulfill({ json: { ...admin, username: 'fresh-admin' } });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/users'));
  await expect(page.getByText('Loading your workspace…')).toBeVisible();
  await page.evaluate(() => {
    localStorage.removeItem('wms.access');
    localStorage.removeItem('wms.refresh');
  });
  releaseMe();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('username')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wms.user'))).toBeNull();
});

test('a delayed focus revalidation cannot overwrite logout', async ({ page }) => {
  await installMockApp(page);
  await seedSession(page, admin);
  let holdFocusResponse = false;
  let releaseMe!: () => void;
  let markStarted!: () => void;
  const meGate = new Promise<void>((resolve) => {
    releaseMe = resolve;
  });
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      if (holdFocusResponse) {
        markStarted();
        await meGate;
      }
      await route.fulfill({ json: admin });
    } else if (pathname === '/api/users/') {
      await route.fulfill({ json: [admin, targetUser] });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/users'));
  await expect(page.getByTestId('create-user-button')).toBeVisible();
  holdFocusResponse = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await started;
  await page.getByTestId('logout-button').click();
  releaseMe();

  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('wms.access'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('wms.user'))).toBeNull();
});

for (const refreshOutcome of ['success', 'failure'] as const) {
  test(`a stale refresh ${refreshOutcome} cannot mutate a new account session`, async ({
    page,
  }) => {
    await installMockApp(page);
    await seedSession(page, { ...admin, username: 'account-a' });
    const accountB: UserPayload = {
      id: 5,
      username: 'account-b',
      role: 'ADMIN',
      is_active: true,
    };
    let releaseRefresh!: () => void;
    let markRefreshStarted!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    const refreshStarted = new Promise<void>((resolve) => {
      markRefreshStarted = resolve;
    });
    let failFirstUsersRead = true;

    await page.route('http://api.test/api/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/auth/me/') {
        await route.fulfill({ json: { ...admin, username: 'account-a' } });
      } else if (pathname === '/api/auth/login/') {
        await route.fulfill({
          json: {
            access: 'account-b-access',
            refresh: 'account-b-refresh',
            user: accountB,
          },
        });
      } else if (pathname === '/api/auth/refresh/') {
        markRefreshStarted();
        await refreshGate;
        if (refreshOutcome === 'failure') {
          await route.fulfill({
            status: 401,
            json: { detail: 'Old refresh token is no longer valid' },
          });
        } else {
          await route.fulfill({ json: { access: 'stale-account-a-access' } });
        }
      } else if (pathname === '/api/users/' && route.request().method() === 'GET') {
        if (failFirstUsersRead) {
          failFirstUsersRead = false;
          await route.fulfill({ status: 401, json: { detail: 'Expired access' } });
        } else {
          await route.fulfill({ json: [accountB, targetUser] });
        }
      } else {
        await route.fallback();
      }
    });

    await page.goto(appUrl('/users'));
    await refreshStarted;
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByTestId('username').fill(accountB.username);
    await page.getByTestId('password').fill('synthetic-account-b-password');
    await page.getByTestId('login-button').click();
    await expect(page).toHaveURL(/\/$/);

    const refreshResponse = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/auth/refresh/',
    );
    releaseRefresh();
    await refreshResponse;
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );

    await page.getByTestId('nav-users').click();
    await expect(page.getByTestId('user-row-account-b')).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    expect(await page.evaluate(() => localStorage.getItem('wms.access'))).toBe(
      'account-b-access',
    );
    expect(await page.evaluate(() => localStorage.getItem('wms.refresh'))).toBe(
      'account-b-refresh',
    );
    expect(await page.evaluate(() => localStorage.getItem('wms.user'))).toContain(
      'account-b',
    );
  });
}

test('concurrent 401s share exactly one silent refresh and retry both requests', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  let releaseRefresh!: () => void;
  let markRefreshStarted!: () => void;
  let refreshCount = 0;
  let createSaw401 = false;
  let created = false;
  const refreshGate = new Promise<void>((resolve) => {
    releaseRefresh = resolve;
  });
  const refreshStarted = new Promise<void>((resolve) => {
    markRefreshStarted = resolve;
  });

  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const authorization = route.request().headers()['authorization'];
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: admin });
    } else if (pathname === '/api/auth/refresh/') {
      refreshCount += 1;
      markRefreshStarted();
      await refreshGate;
      await route.fulfill({ json: { access: 'refreshed-access' } });
    } else if (pathname === '/api/users/') {
      if (authorization !== 'Bearer refreshed-access') {
        if (route.request().method() === 'POST') createSaw401 = true;
        await route.fulfill({ status: 401, json: { detail: 'Expired access' } });
      } else if (route.request().method() === 'POST') {
        created = true;
        await route.fulfill({
          status: 201,
          json: { ...targetUser, id: 6, username: 'concurrent-create' },
        });
      } else {
        await route.fulfill({
          json: created ? [admin, { ...targetUser, id: 6, username: 'concurrent-create' }] : [admin, targetUser],
        });
      }
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/users'));
  await refreshStarted;
  await page.getByTestId('create-user-button').click();
  await page.getByTestId('new-username').fill('concurrent-create');
  await page.getByTestId('new-password').fill('synthetic-create-password');
  await page.getByTestId('submit-create-user').click();
  await expect.poll(() => createSaw401).toBe(true);
  expect(refreshCount).toBe(1);

  releaseRefresh();
  await expect(page.getByTestId('create-user-modal')).toBeHidden();
  await expect(page.getByTestId('user-row-concurrent-create')).toBeVisible();
  expect(refreshCount).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('wms.access'))).toBe(
    'refreshed-access',
  );
});

test('a 5xx session check keeps cached user and tokens with a retry banner', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({
        status: 503,
        json: { detail: 'Temporary outage' },
      });
    } else if (pathname === '/api/users/') {
      await route.fulfill({ json: [admin, targetUser] });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/users'));
  await expect(page.getByTestId('auth-error')).toContainText('Your session has been kept');
  await expect(page.getByTestId('auth-retry')).toBeVisible();
  await expect(page.locator('header').getByText('admin', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wms.access'))).toBe(
    'synthetic-access-token',
  );
  expect(await page.evaluate(() => localStorage.getItem('wms.refresh'))).toBe(
    'synthetic-refresh-token',
  );
});

test('an initial polling failure stops Loading and offers a working Retry', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, technician);
  await page.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
  });
  let fail = true;
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: technician });
    } else if (pathname === '/api/warehouse/') {
      if (fail) {
        await route.fulfill({
          status: 500,
          json: { detail: 'Warehouse temporarily unavailable' },
        });
      } else {
        await route.fulfill({ json: warehousePayload() });
      }
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/'));
  await expect(page.getByTestId('warehouse-error')).toBeVisible();
  await expect(page.getByText('Loading warehouse map…')).toHaveCount(0);
  await expect(page.getByTestId('warehouse-grid')).toHaveCount(0);
  const retry = page.getByTestId('warehouse-retry');
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(page.getByTestId('warehouse-grid')).toBeVisible();
  await expect(page.getByTestId('warehouse-error')).toHaveCount(0);
});

test('a failed password reset preserves the dialog and typed password', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  await mockUsersApi(page);
  await page.route('http://api.test/api/users/4/', async (route) => {
    await route.fulfill({
      status: 400,
      json: { detail: 'Password rejected by policy' },
    });
  });

  await page.goto(appUrl('/users'));
  await page.getByTestId('reset-password-4').click();
  await page.getByTestId('reset-password-input').fill('keep-this-value');
  await page.getByTestId('submit-reset-password').click();

  await expect(page.getByTestId('reset-password-modal')).toBeVisible();
  await expect(page.getByTestId('reset-password-input')).toHaveValue('keep-this-value');
  await expect(page.getByTestId('reset-password-error')).toHaveText(
    'Password rejected by policy',
  );
});

test('rapid create-user submits produce one request and disable dialog controls', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  await mockUsersApi(page);
  let releaseCreate!: () => void;
  let markCreateStarted!: () => void;
  let createCount = 0;
  const createGate = new Promise<void>((resolve) => {
    releaseCreate = resolve;
  });
  const createStarted = new Promise<void>((resolve) => {
    markCreateStarted = resolve;
  });
  await page.route('http://api.test/api/users/', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    createCount += 1;
    markCreateStarted();
    await createGate;
    await route.fulfill({
      status: 201,
      json: { ...targetUser, id: 6, username: 'rapid-create' },
    });
  });

  await page.goto(appUrl('/users'));
  await page.getByTestId('create-user-button').click();
  await page.getByTestId('new-username').fill('rapid-create');
  await page.getByTestId('new-password').fill('synthetic-create-password');
  await page.getByTestId('submit-create-user').dblclick();
  await createStarted;

  expect(createCount).toBe(1);
  await expect(page.getByTestId('new-username')).toBeDisabled();
  await expect(page.getByTestId('new-password')).toBeDisabled();
  await expect(page.getByTestId('new-role')).toBeDisabled();
  await expect(page.getByTestId('submit-create-user')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();

  releaseCreate();
  await expect(page.getByTestId('create-user-modal')).toBeHidden();
  await expect(page.getByTestId('users-banner')).toContainText('rapid-create');
});

test('rapid password-reset submits produce one request and disable dialog controls', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  await mockUsersApi(page);
  let releaseReset!: () => void;
  let markResetStarted!: () => void;
  let resetCount = 0;
  const resetGate = new Promise<void>((resolve) => {
    releaseReset = resolve;
  });
  const resetStarted = new Promise<void>((resolve) => {
    markResetStarted = resolve;
  });
  await page.route('http://api.test/api/users/4/', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    resetCount += 1;
    markResetStarted();
    await resetGate;
    await route.fulfill({ json: targetUser });
  });

  await page.goto(appUrl('/users'));
  await page.getByTestId('reset-password-4').click();
  await page.getByTestId('reset-password-input').fill('synthetic-reset-password');
  await page.getByTestId('submit-reset-password').dblclick();
  await resetStarted;

  expect(resetCount).toBe(1);
  await expect(page.getByTestId('reset-password-input')).toBeDisabled();
  await expect(page.getByTestId('submit-reset-password')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();

  releaseReset();
  await expect(page.getByTestId('reset-password-modal')).toBeHidden();
  await expect(page.getByTestId('users-banner')).toContainText('Password reset');
});

test('a delayed initial users load cannot overwrite a newer list', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, admin);
  let releaseInitial!: () => void;
  let releaseSecond!: () => void;
  let markInitialStarted!: () => void;
  let markSecondStarted!: () => void;
  let usersRead = 0;
  const initialGate = new Promise<void>((resolve) => {
    releaseInitial = resolve;
  });
  const secondGate = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  const initialStarted = new Promise<void>((resolve) => {
    markInitialStarted = resolve;
  });
  const secondStarted = new Promise<void>((resolve) => {
    markSecondStarted = resolve;
  });
  const createdUser: UserPayload = {
    ...targetUser,
    id: 6,
    username: 'sequence-created',
  };

  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: admin });
    } else if (pathname === '/api/users/' && route.request().method() === 'POST') {
      await route.fulfill({ status: 201, json: createdUser });
    } else if (pathname === '/api/users/') {
      usersRead += 1;
      if (usersRead === 1) {
        markInitialStarted();
        await initialGate;
        await route.fulfill({ json: [admin, targetUser] });
      } else {
        markSecondStarted();
        await secondGate;
        await route.fulfill({ json: [admin, targetUser, createdUser] });
      }
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/users'));
  await initialStarted;
  await page.getByTestId('create-user-button').click();
  await page.getByTestId('new-username').fill(createdUser.username);
  await page.getByTestId('new-password').fill('synthetic-create-password');
  await page.getByTestId('submit-create-user').click();
  await secondStarted;

  releaseSecond();
  await expect(page.getByTestId('user-row-sequence-created')).toBeVisible();
  const initialResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/users/' &&
      response.request().method() === 'GET',
  );
  releaseInitial();
  await initialResponse;
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

  await expect(page.getByTestId('user-row-sequence-created')).toBeVisible();
  await expect(page.getByTestId('users-error')).toHaveCount(0);
});

test('the seven-day chart has an accessible summary and exact table values', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, auditor);
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: auditor });
    } else if (pathname === '/api/dashboard/') {
      await route.fulfill({ json: dashboardPayload });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/dashboard'));
  await expect(
    page.getByRole('img', { name: 'Seven-day occupancy history' }),
  ).toBeVisible();
  const table = page.getByTestId('occupancy-a11y-table');
  await expect(table.locator('caption')).toHaveText('Seven-day occupancy history');
  await expect(table.locator('tbody tr')).toHaveCount(7);
  for (const [index, date] of historyDates.entries()) {
    const row = table.locator('tbody tr').nth(index);
    await expect(row.locator('td').nth(0)).toHaveText(date);
    await expect(row.locator('td').nth(1)).toHaveText(String(index + 1));
    await expect(row.locator('td').nth(2)).toHaveText(String(24 - (index + 1)));
  }
});

for (const scenario of invalidLocationScenarios) {
  test(`${scenario.name} location payload disables every load entry point`, async ({
    page,
  }) => {
    await installMockApp(page);
    await seedSession(page, technician);
    await page.route('http://api.test/api/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/auth/me/') {
        await route.fulfill({ json: technician });
      } else if (pathname === '/api/warehouse/') {
        await route.fulfill({
          json: {
            summary: { total_storage: 24, occupied: 0, free: 23 },
            locations: scenario.locations,
          },
        });
      } else {
        await route.fallback();
      }
    });

    await page.goto(appUrl('/'));
    await expect(page.getByTestId('warehouse-grid-error')).toContainText(
      'exactly 25 unique cells',
    );
    await expect(page.getByTestId('load-pallet-button')).toBeDisabled();
    await expect(page.getByTestId('location-cell-B2')).toBeDisabled();
    await expect(page.getByTestId('location-cell-E5')).toHaveAttribute(
      'data-status',
      'UNKNOWN',
    );
    await expect(page.getByTestId('load-pallet-modal')).toHaveCount(0);
  });
}

for (const scenario of invalidLocationScenarios) {
  test(`the load dialog treats ${scenario.name} locations as incomplete, not all-full`, async ({
    page,
  }) => {
    await installMockApp(page);
    await seedSession(page, technician);
    let warehouseRead = 0;
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('http://api.test/api/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/auth/me/') {
        await route.fulfill({ json: technician });
      } else if (pathname === '/api/warehouse/') {
        warehouseRead += 1;
        await route.fulfill({
          json:
            warehouseRead === 1
              ? warehousePayload()
              : {
                  summary: { total_storage: 24, occupied: 0, free: 23 },
                  locations: scenario.locations,
                },
        });
      } else {
        await route.fallback();
      }
    });

    await page.goto(appUrl('/'));
    await page.getByTestId('load-pallet-button').click();
    await expect(page.getByTestId('load-pallet-modal')).toBeVisible();
    await expect(page.getByTestId('submit-load')).toBeEnabled();

    await expect(page.getByTestId('warehouse-grid-error')).toBeVisible({
      timeout: 6_000,
    });
    await expect(page.getByTestId('incomplete-locations-notice')).toContainText(
      'incomplete or invalid',
    );
    await expect(page.getByTestId('all-occupied-notice')).toHaveCount(0);
    await expect(page.getByTestId('submit-load')).toBeDisabled();
    expect(pageErrors).toEqual([]);
  });
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
}

test('390px map, load dialog and dashboard fit with readable chart ticks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockApp(page);
  await seedSession(page, admin);
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: admin });
    } else if (pathname === '/api/warehouse/') {
      await route.fulfill({ json: warehousePayload() });
    } else if (pathname === '/api/dashboard/') {
      await route.fulfill({ json: dashboardPayload });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/'));
  await expect(page.getByTestId('warehouse-grid')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.getByTestId('load-pallet-button').click();
  const dialog = page.getByTestId('load-pallet-modal');
  await expect(dialog).toBeVisible();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page);
  await page.getByTestId('close-modal').click();

  await page.goto(appUrl('/dashboard'));
  const chart = page.getByTestId('occupancy-chart');
  await expect(chart).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const ticks = chart.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value');
  await expect(ticks).toHaveCount(7);
  let previousRight = -1;
  for (const [index, date] of historyDates.entries()) {
    const tick = ticks.nth(index);
    await expect(tick).toBeVisible();
    await expect(tick).toHaveText(date.slice(5));
    const box = await tick.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(previousRight);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    const fontSize = await tick.evaluate((element) =>
      Number.parseFloat(window.getComputedStyle(element).fontSize),
    );
    expect(fontSize).toBeGreaterThanOrEqual(10);
    previousRight = box!.x + box!.width;
  }
});

test('dialogs remain usable on short mobile landscape screens', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await installMockApp(page);
  await seedSession(page, admin);
  const occupiedLocations = completeLocations().map((location) =>
    location.code === 'B2'
      ? {
          ...location,
          status: 'OCCUPIED' as const,
          pallet: {
            id: 1,
            pallet_number: 'PAL-LANDSCAPE',
            barcode: 'BC-LANDSCAPE',
            product_name: 'Landscape test pallet',
            quantity: 2,
            loaded_at: '2026-11-30T00:00:00Z',
          },
        }
      : location,
  );
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: admin });
    } else if (pathname === '/api/warehouse/') {
      await route.fulfill({ json: warehousePayload(occupiedLocations) });
    } else if (pathname === '/api/users/') {
      await route.fulfill({ json: [admin, targetUser] });
    } else {
      await route.fallback();
    }
  });

  const expectFits = async (testId: string) => {
    const dialog = page.getByTestId(testId);
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(375);
    const overflowY = await dialog.evaluate(
      (element) => window.getComputedStyle(element).overflowY,
    );
    expect(['auto', 'scroll']).toContain(overflowY);
  };

  await page.goto(appUrl('/'));
  await page.getByTestId('location-cell-B2').click();
  await expectFits('pallet-detail-modal');
  await page.getByTestId('pallet-detail-modal').getByTestId('close-modal').click();

  await page.getByTestId('load-pallet-button').click();
  await expectFits('load-pallet-modal');
  await page.getByTestId('load-pallet-modal').getByTestId('close-modal').click();

  await page.goto(appUrl('/users'));
  await page.getByTestId('create-user-button').click();
  await expectFits('create-user-modal');
});

test('rapid load submits produce one request', async ({ page }) => {
  await installMockApp(page);
  await seedSession(page, technician);
  let releaseLoad!: () => void;
  let markLoadStarted!: () => void;
  let loadCount = 0;
  const loadGate = new Promise<void>((resolve) => {
    releaseLoad = resolve;
  });
  const loadStarted = new Promise<void>((resolve) => {
    markLoadStarted = resolve;
  });
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: technician });
    } else if (pathname === '/api/warehouse/') {
      await route.fulfill({ json: warehousePayload() });
    } else if (pathname === '/api/pallets/load/') {
      loadCount += 1;
      markLoadStarted();
      await loadGate;
      await route.fulfill({
        status: 201,
        json: {
          detail: 'Loaded',
          location_code: 'B2',
          pallet: {
            id: 1,
            pallet_number: 'PAL-RAPID',
            barcode: 'BC-RAPID',
            product_name: 'Rapid test pallet',
            quantity: 1,
            location_code: 'B2',
            loaded_at: '2026-11-30T00:00:00Z',
          },
        },
      });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/'));
  await page.getByTestId('load-pallet-button').click();
  await page.getByTestId('pallet-number').fill('PAL-RAPID');
  await page.getByTestId('barcode').fill('BC-RAPID');
  await page.getByTestId('product-name').fill('Rapid test pallet');
  await page.getByTestId('destination').selectOption('B2');
  await page.getByTestId('submit-load').dblclick();
  await loadStarted;

  expect(loadCount).toBe(1);
  releaseLoad();
  await expect(page.getByTestId('load-pallet-modal')).toBeHidden();
});

test('a complete all-occupied grid still opens a load dialog with a full notice', async ({
  page,
}) => {
  await installMockApp(page);
  await seedSession(page, technician);
  const fullLocations = completeLocations().map((location) =>
    location.code === 'A1' ? location : { ...location, status: 'OCCUPIED' as const },
  );
  await page.route('http://api.test/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/auth/me/') {
      await route.fulfill({ json: technician });
    } else if (pathname === '/api/warehouse/') {
      await route.fulfill({ json: warehousePayload(fullLocations) });
    } else {
      await route.fallback();
    }
  });

  await page.goto(appUrl('/'));
  await expect(page.getByTestId('load-pallet-button')).toBeEnabled();
  await page.getByTestId('load-pallet-button').click();
  await expect(page.getByTestId('all-occupied-notice')).toContainText(
    'All 24 storage locations',
  );
  await expect(page.getByTestId('incomplete-locations-notice')).toHaveCount(0);
  await expect(page.getByTestId('submit-load')).toBeDisabled();
});
