import { test, expect } from './fixtures';

test.describe('PUPS Options Dashboard', () => {

  test.beforeEach(async ({ page, extensionId }) => {
    // Navigate directly to the options page inside Chromium
    await page.goto(`chrome-extension://${extensionId}/src/ui/options/options.html`);
    // Wait for the page to fully load and the JS to execute
    await page.waitForLoadState('networkidle');
  });

  test('should render the sidebar categories from the taxonomy', async ({ page }) => {
    // Verify the navigation container exists
    const sidebar = page.locator('#category-nav');
    await expect(sidebar).toBeVisible();

    // Verify the specific categories are generated
    await expect(sidebar.locator('md-list-item', { hasText: 'Advertising And Marketing' })).toBeVisible();
    await expect(sidebar.locator('md-list-item', { hasText: 'Device And Location Permissions' })).toBeVisible();
  });

  test('should load the first category by default and render its settings with descriptions', async ({ page }) => {
    // The first category should be active
    const firstNavItem = page.locator('.nav-item').first();
    await expect(firstNavItem).toHaveAttribute('active', 'true');

    // Check the main header
    await expect(page.locator('#content-header h1')).toHaveText('Advertising And Marketing');

    // Check that the settings list is rendered
    const contentBody = page.locator('#content-body');
    await expect(contentBody.locator('md-list-item').first()).toBeVisible();

    // Verify that the setting name is rendered (Filtering strictly by the headline slot to avoid strict mode violations)
    const personalizeAdsItem = contentBody.locator('md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Personalize Ads$/ })
    });
    await expect(personalizeAdsItem).toBeVisible();
    
    // Verify that the informative description text is successfully rendered in the supporting-text slot
    // Using 'div[slot="supporting-text"]' prevents Playwright from grabbing the shadow DOM <slot> element
    const supportingText = personalizeAdsItem.locator('div[slot="supporting-text"]');
    await expect(supportingText).toBeVisible();
    await expect(supportingText).toContainText('Allow platforms to use your data to show targeted advertisements.');
  });

  test('clicking a new category updates the main content area and renders new descriptions', async ({ page }) => {
    const locationCategory = page.locator('md-list-item', { hasText: 'Device And Location Permissions' });
    
    // Click the location category
    await locationCategory.click();

    // Verify the header updated
    await expect(page.locator('#content-header h1')).toHaveText('Device And Location Permissions');
    
    // Verify the new active state
    await expect(locationCategory).toHaveAttribute('active', 'true');

    // Verify the content changed to reflect the new category's subcategories
    const contentBody = page.locator('#content-body');
    const locationItem = contentBody.locator('md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Allow General Location Access$/ })
    });
    await expect(locationItem).toBeVisible();
    
    // Verify the description for the newly loaded category item
    const locationDescription = locationItem.locator('div[slot="supporting-text"]');
    await expect(locationDescription).toContainText("Permit the application to access your device's GPS or network location.");
  });

  test('ranking dialog opens, displays draggable options, instructions, and cancels correctly', async ({ page }) => {
    // Navigate to the Profile Visibility category
    await page.locator('md-list-item', { hasText: 'Profile Visibility And Interactions' }).click();

    const birthdayItem = page.locator('#content-body md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Visibility of Birthday$/ })
    });

    // Verify the initial top fallback choice is correct
    await expect(birthdayItem.locator('div[slot="supporting-text"]')).toContainText('Currently selected: Private / Only Me');

    // Open the ranking dialog
    await birthdayItem.click();

    // Verify dialog properties
    const dialog = page.locator('md-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#dialog-title')).toHaveText('Visibility of Birthday');

    // Verify the new Instructional Card is rendering correctly
    const dialogDesc = page.locator('#dialog-desc');
    await expect(dialogDesc).toContainText('How Ranking Works:');
    await expect(dialogDesc).toContainText('automatically fall back to your next highest available preference');

    // Verify all 4 options generated correctly
    const sortableItems = page.locator('.draggable-item');
    await expect(sortableItems).toHaveCount(4);
    await expect(sortableItems.nth(0)).toContainText('Private / Only Me');
    await expect(sortableItems.nth(1)).toContainText('Direct Connections / Friends');

    // Test Cancel button dismisses the dialog without changes
    await page.locator('#dialog-cancel').click();
    await expect(dialog).not.toBeVisible();
  });

  test('reordering options via drag-and-drop and saving updates the UI', async ({ page }) => {
    // Navigate to the Profile Visibility category
    await page.locator('md-list-item', { hasText: 'Profile Visibility And Interactions' }).click();

    const birthdayItem = page.locator('#content-body md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Visibility of Birthday$/ })
    });

    // Open the dialog
    await birthdayItem.click();

    // We want to drag item 2 ("Direct Connections") up to the position of item 1 ("Private")
    const topItem = page.locator('.draggable-item').nth(0);
    const secondItem = page.locator('.draggable-item').nth(1);

    // Playwright handles the native HTML5 dragstart, dragover, and drop events automatically
    await secondItem.dragTo(topItem);

    // Save the new layout
    await page.locator('#dialog-save').click();

    // Verify the dialog closed and the UI updated to reflect the new #1 choice
    await expect(page.locator('md-dialog')).not.toBeVisible();
    await expect(birthdayItem.locator('div[slot="supporting-text"]')).toContainText('Currently selected: Direct Connections / Friends');
  });
});