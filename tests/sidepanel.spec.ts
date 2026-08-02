import { test, expect } from './fixtures';

test.describe('PUPS Sidepanel UI Navigation & Rendering', () => {

  test.beforeEach(async ({ page, extensionId }) => {
    // Navigate directly to the sidepanel HTML page using the extension's local protocol
    await page.goto(`chrome-extension://${extensionId}/src/ui/sidepanel/sidepanel.html`);
    // Wait for DOMContentLoaded and script execution
    await page.waitForLoadState('networkidle');
    
    // Since we are running the sidepanel as a full tab in these tests, clicking an account
    // would cause the tab to navigate ITSELF to the landing page, destroying the DOM.
    // We mock chrome.tabs.update to prevent this navigation during UI testing.
    await page.evaluate(() => {
      if (window.chrome && chrome.tabs) {
        chrome.tabs.update = async () => ({} as chrome.tabs.Tab);
      }
    });
  });

  test('should render the list of accounts from accounts.json on initial load', async ({ page }) => {
    const accountsView = page.locator('#accounts-view');
    await expect(accountsView).toBeVisible();
    await expect(page.locator('#settings-view')).toBeHidden();

    // Verify ChatGPT account rendered with the dynamic settings count text
    const chatGptItem = page.locator('#accounts-list .list-item').filter({ hasText: 'ChatGPT' });
    await expect(chatGptItem).toBeVisible();
    await expect(chatGptItem).toContainText('settings mapped');
    
    // Verify Facebook and Amazon rendered
    await expect(page.locator('#accounts-list .list-item').filter({ hasText: 'Facebook' })).toBeVisible();
    await expect(page.locator('#accounts-list .list-item').filter({ hasText: 'Amazon' })).toBeVisible();
  });

  test('clicking an account should switch views and render mapped taxonomy settings', async ({ page }) => {
    const chatGptItem = page.locator('#accounts-list .list-item').filter({ hasText: 'ChatGPT' });
    
    // Click the account to trigger selectAccount()
    await chatGptItem.click();

    // Verify view switching
    await expect(page.locator('#accounts-view')).toBeHidden();
    await expect(page.locator('#settings-view')).toBeVisible();

    // Verify the account name populated the header
    await expect(page.locator('#selected-account-name')).toHaveText('ChatGPT');

    // Verify that the supported_settings array was successfully mapped against the taxonomy
    const settingsList = page.locator('#settings-list');
    
    // "personalize_ads" should render its full name and description
    // Using exact regex match inside the strong tag to avoid strict mode violations 
    // with "Use Previous Chats To Personalize Ads"
    const personalizeAdsSetting = settingsList.locator('.list-item').filter({ 
      has: page.locator('strong', { hasText: /^Personalize Ads$/ }) 
    });
    await expect(personalizeAdsSetting).toBeVisible();
    await expect(personalizeAdsSetting).toContainText('Allow platforms to use your data to show targeted advertisements.');

    // "reference_saved_memories" should also be rendered
    const savedMemoriesSetting = settingsList.locator('.list-item').filter({ 
      has: page.locator('strong', { hasText: /^Reference Saved Memories$/ }) 
    });
    await expect(savedMemoriesSetting).toBeVisible();
    await expect(savedMemoriesSetting).toContainText('Allow AI features to contextually reference your saved history and memories.');
  });

  test('clicking an account with empty supported_settings displays placeholder text', async ({ page }) => {
    // Click Facebook (which has an empty supported_settings array in accounts.json)
    const facebookItem = page.locator('#accounts-list .list-item').filter({ hasText: 'Facebook' });
    await facebookItem.click();

    await expect(page.locator('#settings-view')).toBeVisible();
    await expect(page.locator('#settings-list')).toContainText('No settings mapped for this platform yet.');
  });

  test('back button returns user to the accounts list', async ({ page }) => {
    // Navigate into the ChatGPT settings view
    const chatGptItem = page.locator('#accounts-list .list-item').filter({ hasText: 'ChatGPT' });
    await chatGptItem.click();
    await expect(page.locator('#settings-view')).toBeVisible();

    // Click the back button
    await page.locator('#btn-back').click();

    // Verify it cleanly swaps back to the accounts view
    await expect(page.locator('#settings-view')).toBeHidden();
    await expect(page.locator('#accounts-view')).toBeVisible();
  });
});