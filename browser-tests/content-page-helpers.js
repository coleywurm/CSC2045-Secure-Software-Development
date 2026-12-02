import { expect } from '@playwright/test';
/** Read every accessible content page, not just the first visible fragment. */
export async function readContentPages(page, read) {
  await expect(page.locator('#announcement')).toBeVisible();
  const match = /Page \d+ of (\d+)/.exec(await page.locator('#display-status').textContent());
  if (!match) throw new Error('Missing content page status.');
  const count = Number(match[1]);
  const values = [];
  for (let index = 0; index < count; index++) {
    await expect(page.locator('#display-status')).toContainText(`Page ${index + 1} of ${count}.`);
    values.push(await read());
    if (count > 1) await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  }
  return values;
}
