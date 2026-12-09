import {expect, test, type Page} from '@playwright/test';

// Registers a throwaway customer on the reserved local domain. Needs DEV_MAILBOX=on and OTP_PROVIDER=local-mailbox.
async function register(page: Page) {
  const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  const email = `e2e.${stamp}@skillsetu.local`;
  const phone = '9' + String(Math.floor(1e8 + Math.random() * 9e8));
  await page.goto('/en/account?mode=register');
  await page.getByLabel('Your name').fill('E2E Customer');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByLabel('Password').fill('E2eCustomerPass1!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', {name: 'Create account'}).click();
  return email;
}

test('register → email code → phone code → signed in, with the dev mailbox on both steps', async ({page}, info) => {
  await register(page);
  const box = page.getByRole('note', {name: 'Development mailbox'});
  await expect(box).toContainText('Email code');
  await expect(box).toContainText('LOCAL TESTING ONLY');
  await expect(page.getByRole('button', {name: /Resend code in \d+s/})).toBeDisabled();

  // A wrong code gets a specific message and does not advance.
  const real = (await box.locator('strong').textContent())!.trim();
  await page.getByLabel('Code sent to your email').fill(real === '000000' ? '111111' : '000000');
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page.locator('.form-error')).toContainText('That code is not right');
  await page.screenshot({path: info.outputPath('email-step.png')});

  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page.getByText('Email verified. Now enter the code sent to your phone.')).toBeVisible();
  await expect(box).toContainText('Phone (SMS) code');
  await expect(box).toContainText('SMS is not connected yet');
  await page.screenshot({path: info.outputPath('phone-step.png')});

  await box.getByRole('button', {name: 'Fill code'}).click();
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page).toHaveURL(/\/en\/find$/);
  await expect(page.locator('.user-name')).toHaveText('E2E');
});

test('resend unlocks after 30 seconds; repeated wrong codes lock the code', async ({page}) => {
  test.setTimeout(120000);
  await register(page);
  const resend = page.getByRole('button', {name: /Resend code/});
  await expect(resend).toBeDisabled();
  await expect(resend).toBeEnabled({timeout: 35000});
  await resend.click();
  await expect(page.getByText('A new code is on its way. Only the newest code works.')).toBeVisible();
  await expect(page.getByRole('button', {name: /Resend code in \d+s/})).toBeDisabled();

  const real = (await page.getByRole('note', {name: 'Development mailbox'}).locator('strong').textContent())!.trim();
  const wrong = real === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) {
    await page.getByLabel('Code sent to your email').fill(wrong);
    await page.getByRole('button', {name: 'Verify', exact: true}).click();
    await expect(page.locator('.form-error')).toContainText('That code is not right');
  }
  await page.getByLabel('Code sent to your email').fill(wrong);
  await page.getByRole('button', {name: 'Verify', exact: true}).click();
  await expect(page.locator('.form-error')).toContainText('Too many wrong codes');
  await expect(page.getByLabel('Code sent to your email')).toHaveValue('');
});
