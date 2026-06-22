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
    // Navigate to the relevant category
    await page.locator('md-list-item', { hasText: 'Profile Visibility And Interactions' }).click();
    
    // Find the specific setting item
    const birthdayItem = page.locator('#content-body md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Visibility of Birthday$/ })
    });

    // Verify the initial state is "Action Required" since it hasn't been set
    await expect(birthdayItem.locator('div[slot="supporting-text"]')).toContainText('Action Required: Tap to rank preferences');

    // Open the ranking dialog
    await birthdayItem.click();
    
    // Verify the dialog elements exist
    await expect(page.locator('#dialog-title')).toHaveText('Visibility of Birthday');
    await expect(page.locator('#dialog-desc')).toContainText('Control who can see your date of birth.');
    
    // Verify the instructions card is showing
    await expect(page.locator('#dialog-content')).toContainText('How Ranking Works:');

    // Close the dialog using cancel
    await page.locator('#dialog-cancel').click();
    await expect(page.locator('md-dialog')).not.toBeVisible();
  });

  test('should render RankedList items as Action Required when first loaded', async ({ page }) => {
    // Navigate to the relevant category
    await page.locator('md-list-item', { hasText: 'Profile Visibility And Interactions' }).click();
    
    // Find the specific setting item
    const birthdayItem = page.locator('#content-body md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Visibility of Birthday$/ })
    });

    // Assert that the supporting text shows the action required warning
    await expect(birthdayItem.locator('div[slot="supporting-text"]')).toContainText('Action Required: Tap to rank preferences');
  });

  test('reordering options updates the UI to show Top Choice', async ({ page }) => {
    await page.locator('md-list-item', { hasText: 'Profile Visibility And Interactions' }).click();
    const birthdayItem = page.locator('#content-body md-list-item').filter({
      has: page.locator('div[slot="headline"]', { hasText: /^Visibility of Birthday$/ })
    });

    // Open the ranking dialog
    await birthdayItem.click();
    
    // Drag the second option to the first position
    const topItem = page.locator('.draggable-item').nth(0);
    const secondItem = page.locator('.draggable-item').nth(1);
    await secondItem.dragTo(topItem);
    
    // Save the changes
    await page.locator('#dialog-save').click();

    // Assert that the UI updates to show the Top Choice star
    await expect(birthdayItem.locator('div[slot="supporting-text"]')).toContainText('★ Top Choice:');
  });
});