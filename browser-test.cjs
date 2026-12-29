const { test, expect } = require('@playwright/test');

test('demo compare, unsaved warning, and passphrase controls', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await expect(page.locator('#candidate')).toHaveValue('Your robot is Atlas.');
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await expect(page.locator('#candScore')).toHaveText('0 / 2');
  await page.locator('#passphrase').fill('aaaaaaaaaa');
  await expect(page.locator('#passHint')).toContainText('easy to guess');
  await page.locator('#togglePassphrase').click();
  await expect(page.locator('#passphrase')).toHaveAttribute('type', 'text');
  const dirty = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(dirty).toBe(true);
});

test('saving a scenario links a previously unlinked run and dashboard paginates', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.evaluate(async () => {
    const caseName = 'Pagination scenario';
    for (let i = 0; i < 32; i++) {
      await PersonaTraceStore.put('runs', {
        format: 'personatrace-report',
        version: 2,
        id: 'run-' + i,
        caseId: null,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
        data: {
          caseName,
          profile: '',
          profileCriteria: 'must: Nova',
          prompt: 'Hi',
          rules: '',
          baseline: 'Nova',
          candidate: 'Nova',
          baseTone: '5',
          candTone: '5',
          notes: ''
        },
        results: {
          rules: [],
          baseline: [],
          candidate: [],
          baselineSummary: { passed: 1, total: 1 },
          candidateSummary: { passed: 1, total: 1 }
        }
      });
    }
  });
  await page.reload();
  await page.locator('#caseName').fill('Pagination scenario');
  await page.locator('#profileCriteria').fill('must: Nova');
  await page.locator('#baseline').fill('Nova');
  await page.locator('#candidate').fill('Nova');
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await expect(page.locator('#toast')).toContainText('Linked 32');
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.locator('#dashboardCase')).not.toHaveValue('');
  await expect(page.locator('#savedRunCount')).toHaveText('32');
  await expect(page.locator('#runList .saved-item')).toHaveCount(30);
  await page.locator('#moreRuns').click();
  await expect(page.locator('#runList .saved-item')).toHaveCount(32);
});

test('encrypted backup round-trip restores scenarios and runs', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await page.getByRole('button', { name: 'Save run to this device' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.locator('#backupPassphrase').fill('A strong password 123!');
  await page.locator('#backupPassphraseConfirm').fill('A strong password 123!');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download encrypted backup' }).click()
  ]);
  const path = await download.path();
  await page.getByRole('button', { name: 'Delete all locally saved cases and runs' }).click();
  await expect(page.locator('#savedRunCount')).toHaveText('0');
  await page.locator('#backupFile').setInputFiles(path);
  await page.locator('#backupImportPassphrase').fill('A strong password 123!');
  await page.locator('#backupRestore').click();
  await expect(page.locator('#savedCaseCount')).toHaveText('1');
  await expect(page.locator('#savedRunCount')).toHaveText('1');
});

test('cancelling a replace keeps unsaved editor content', async ({ page }) => {
  await page.goto('http://127.0.0.1:8000/');
  await page.locator('#candidate').fill('Keep this draft');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Clear editor' }).click();
  await expect(page.locator('#candidate')).toHaveValue('Keep this draft');
});

test('encrypted export requires a matching confirmation', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await page.locator('#passphrase').fill('A strong password 123!');
  await page.locator('#passphraseConfirm').fill('different password 123!');
  await page.getByRole('button', { name: 'Download encrypted report' }).click();
  await expect(page.locator('#toast')).toContainText('confirmation does not match');
});

test('history import reports skipped malformed records', async ({ page }) => {
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Import history' }).click();
  await page.locator('#historyFile').setInputFiles({
    name: 'history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify([
        { role: 'assistant', content: 'Kept reply' },
        { role: 'assistant', content: 'Broken time', create_time: 1e20 }
      ])
    )
  });
  await expect(page.locator('#historyCount')).toHaveText('1 messages imported');
  await expect(page.locator('#historySkipped')).toContainText('1 skipped');
  await expect(page.getByText('Kept reply')).toBeVisible();
});

test('optional encrypted account sync pushes and pulls without storing the passphrase', async ({ browser }) => {
  const username = 'user' + Date.now().toString(36);
  const passphrase = 'A strong password 123!';
  const first = await browser.newContext();
  const page = await first.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await page.getByRole('button', { name: 'Save run to this device' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.locator('#syncPanel')).toContainText('cannot be recovered');
  await page.locator('#syncServerUrl').fill('http://127.0.0.1:8787');
  await page.getByRole('button', { name: 'Save server URL' }).click();
  await page.locator('#syncUsername').fill(username);
  await page.locator('#syncPassphrase').fill(passphrase);
  await page.locator('#syncPassphraseConfirm').fill(passphrase);
  await page.locator('#staySignedIn').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#syncStatus')).toContainText('Last sync:');
  const stored = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })
  );
  expect(stored.includes(passphrase)).toBe(false);
  expect(stored.includes('personatrace.sync.token')).toBe(true);
  await first.close();

  const second = await browser.newContext();
  const other = await second.newPage();
  other.on('dialog', (dialog) => dialog.accept());
  await other.goto('http://127.0.0.1:8000/');
  await other.getByRole('button', { name: 'Dashboard' }).click();
  await expect(other.locator('#savedCaseCount')).toHaveText('0');
  await other.locator('#syncServerUrl').fill('http://127.0.0.1:8787');
  await other.getByRole('button', { name: 'Save server URL' }).click();
  await other.locator('#syncUsername').fill(username);
  await other.locator('#syncPassphrase').fill(passphrase);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.locator('#syncStatus')).toContainText('Last sync:');
  await expect(other.locator('#savedCaseCount')).toHaveText('1');
  await expect(other.locator('#savedRunCount')).toHaveText('1');
  await expect(other.locator('#syncNotice')).toContainText('most recently updated');
  await second.close();
});

test('local-only path still works when no sync server is configured', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await expect(page.locator('#syncServerUrl')).toHaveValue('');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.locator('#savedCaseCount')).toHaveText('1');
  await expect(page.locator('#syncStatus')).toContainText('Local saves stay on this device');
});

test('compare stays available after editing notes and repeated runs can be saved', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await expect(page.locator('#compare')).toBeDisabled();
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await expect(page.locator('#compare')).toBeEnabled();
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await expect(page.locator('#results')).toBeVisible();
  await page.locator('#notes').fill('Updated observation');
  await page.locator('#caseName').fill('Renamed robot memory · synthetic');
  await page.locator('#candTone').selectOption('3');
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#candScore')).toHaveText('0 / 2');
  await page.getByRole('button', { name: 'Save run to this device' }).click();
  await page.getByRole('button', { name: 'Save run to this device' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.locator('#savedRunCount')).toHaveText('2');
  await page.getByRole('button', { name: 'Delete run' }).first().click();
  await expect(page.locator('#savedRunCount')).toHaveText('1');
});

test('rule errors show the original line number and deleted scenarios stay deleted', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.locator('#rules').fill('+ Nova\n\nbad rule');
  await expect(page.locator('#rulesError')).toContainText('line 3');
  await page.getByRole('button', { name: 'Load synthetic example' }).click();
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await page.getByRole('button', { name: 'Compare responses' }).click();
  await page.getByRole('button', { name: 'Save run to this device' }).click();
  await page.getByRole('button', { name: 'Delete saved case' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Load report' }).click();
  await expect(page.locator('#savedCases')).toHaveValue('');
  await expect(page.locator('#toast')).toContainText('no longer saved');
  await page.getByRole('button', { name: 'Save case to this device' }).click();
  await expect(page.locator('#savedCases option')).toHaveCount(2);
});

test('Claude import, chart summary, and advanced tab remain usable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('http://127.0.0.1:8000/');
  await expect(page.getByRole('button', { name: 'Advanced' })).toBeVisible();
  await page.getByRole('button', { name: 'Import history' }).click();
  await page.locator('#historyFile').setInputFiles({
    name: 'claude.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify([
        {
          name: 'Claude chat',
          chat_messages: [
            { sender: 'human', text: 'Hello Claude' },
            { sender: 'assistant', text: 'Claude reply for import' }
          ]
        }
      ])
    )
  });
  await expect(page.getByText('Claude reply for import')).toBeVisible();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.locator('#chartSummary')).toContainText('trend');
});

test('account errors stay in the sync panel and bad server URLs are rejected', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('http://127.0.0.1:8000/');
  await page.getByRole('button', { name: 'Account & sync' }).click();
  await expect(page.locator('#syncPanel')).toBeVisible();
  await page.locator('#syncServerUrl').fill('http://127.0.0.1:8799');
  await page.getByRole('button', { name: 'Save server URL' }).click();
  await expect(page.locator('#syncStatus')).toContainText("Can't reach the sync server");
  await page.locator('#syncServerUrl').fill('http://127.0.0.1:8787');
  await page.getByRole('button', { name: 'Save server URL' }).click();
  await expect(page.locator('#syncStatus')).toContainText('Sync server URL saved');
  await page.locator('#syncUsername').fill('nobody');
  await page.locator('#syncPassphrase').fill('short');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#syncStatus')).toContainText('at least 10 characters');
});

test('iPhone-width layout keeps 16px inputs, inline Show, and a visible Advanced tab', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:8000/');
  await expect(page.getByRole('button', { name: 'Advanced' })).toBeVisible();
  const fontSize = await page.locator('#caseName').evaluate((el) => getComputedStyle(el).fontSize);
  expect(fontSize).toBe('16px');
  await page.getByRole('button', { name: 'Dashboard' }).click();
  const box = await page.locator('#toggleSyncPassphrase').boundingBox();
  const field = await page.locator('#syncPassphrase').boundingBox();
  expect(box.y).toBeLessThan(field.y + field.height);
  expect(box.x).toBeGreaterThan(field.x);
});

test('service worker and manifest are served for offline use', async ({ page }) => {
  await page.goto('http://127.0.0.1:8000/');
  const manifest = await page.request.get('http://127.0.0.1:8000/manifest.webmanifest');
  expect(manifest.ok()).toBeTruthy();
  const sw = await page.request.get('http://127.0.0.1:8000/sw.js');
  expect(sw.ok()).toBeTruthy();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
});
