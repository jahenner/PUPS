import { test, expect } from './fixtures';

test.describe('PUPS Options Dashboard', () => {

  test.beforeEach(async ({ page, extensionId }) => {
    // Navigate directly to the Options page before every test
    await page.goto(`chrome-extension://${extensionId}/src/ui/options/options.html`);
  });

  test('should render the dynamic sidebar categories from taxonomy.json', async ({ page }) => {
    // Check that the category nav list exists
    const categoryNav = page.locator('#category-nav');
    await expect(categoryNav).toBeVisible();

    // Verify the first two categories were formatted and rendered correctly
    // Note: Our TS formatter capitalizes every word, so 'and' becomes 'And'
    await expect(categoryNav.getByText('Advertising And Marketing')).toBeVisible();
    await expect(categoryNav.getByText('Ai And Model Training')).toBeVisible();
  });

  test('should display the first category content by default on load', async ({ page }) => {
    // Check the Header Banner
    const headerTitle = page.locator('#content-header h1');
    await expect(headerTitle).toHaveText('Advertising And Marketing');

    // Check that a specific subcategory title from the JSON was rendered
    const subcategoryTitle = page.locator('.subcategory-title').filter({ hasText: 'General Ad Personalization' });
    await expect(subcategoryTitle).toBeVisible();

    // Check that the specific setting text exists
    await expect(page.getByText('Personalize Ads', { exact: true })).toBeVisible();

    // Verify that the Material Design switches are actually rendering
    const switches = page.locator('md-switch');
    await expect(switches.first()).toBeVisible();
  });

  test('should update the main content when a different sidebar category is clicked', async ({ page }) => {
    // 1. Click the 'Ai And Model Training' tab in the sidebar
    const aiCategoryButton = page.locator('#category-nav md-list-item').filter({ hasText: 'Ai And Model Training' });
    await aiCategoryButton.click();

    // 2. Verify the Header Banner updated
    const headerTitle = page.locator('#content-header h1');
    await expect(headerTitle).toHaveText('Ai And Model Training');

    // 3. Verify the new subcategories and settings loaded
    await expect(page.getByText('Content Training Permissions')).toBeVisible();
    await expect(page.getByText('Use Voice Recording To Improve AI/Assistants', { exact: true })).toBeVisible();

    // 4. Ensure old settings from the previous category are gone
    await expect(page.getByText('Personalize Ads')).toBeHidden();
  });

});