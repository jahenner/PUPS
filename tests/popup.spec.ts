import { test, expect } from './fixtures';

test.describe('PUPS Popup Launcher Routing', () => {
  
  test.beforeEach(async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/src/ui/popup/popup.html`);
  });

  test('should display the core control elements', async ({ page }) => {
    await expect(page.locator('h2')).toHaveText('PUPS Privacy Control');
    await expect(page.locator('#btn-guided-mode')).toBeVisible();
    await expect(page.locator('#btn-options')).toBeVisible();
  });

  test('clicking "View Privacy Choices" should open the full options in a new tab', async ({ page, context }) => {
    const optionsButton = page.locator('#btn-options');
    
    const pagePromise = context.waitForEvent('page');
    await optionsButton.click();
    const newPage = await pagePromise;
    
    await expect(newPage).toHaveURL(/.*src\/ui\/options\/options.html/);
  });

  test('clicking "Launch Guided Mode" handles user click interaction', async ({ page }) => {
    const guidedModeButton = page.locator('#btn-guided-mode');
    await expect(guidedModeButton).toBeEnabled();
    await guidedModeButton.click();
  });
});