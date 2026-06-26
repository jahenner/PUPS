import { test as base, expect, chromium, BrowserContext } from '@playwright/test';
import path from 'path';

// Define the path to your compiled extension
const extensionPath = path.join(__dirname, '../dist');

// Extend the base test
const test = base.extend<{
  context: BrowserContext;
  extensionId: string;
}>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [background] = context.serviceWorkers();
    if (!background) background = await context.waitForEvent('serviceworker');
    const extensionId = background.url().split('/')[2];
    await use(extensionId);
  },
});

test.describe('ChatGPT Auto-Sidepanel Feature', () => {
  
  test('should open sidepanel when navigating to chatgpt.com/#settings', async ({ context }) => {
    // 1. Create a main page
    const page = await context.newPage();
    
    // 2. Setup the listener BEFORE navigation. 
    // We wait for the 'page' event, which includes side panels.
    const sidePanelPromise = context.waitForEvent('page');

    // 3. Navigate
    await page.goto('https://chatgpt.com/#settings');

    // 4. Wait for the side panel page with a explicit timeout
    const sidePanelPage = await sidePanelPromise;
    
    // 5. Verify the URL of the opened page
    const sidePanelUrl = sidePanelPage.url();
    expect(sidePanelUrl).toContain('src/ui/sidebar/sidebar.html');
  });

  test('should NOT open sidepanel when navigating to standard chatgpt.com', async ({ context }) => {
    const page = await context.newPage();
    
    // Track if any page created is the sidebar
    let sidePanelOpened = false;
    context.on('page', (p) => {
      if (p.url().includes('sidebar.html')) {
        sidePanelOpened = true;
      }
    });

    await page.goto('https://chatgpt.com/');
    
    // Wait for network idle to ensure no background triggers happen
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000); 

    expect(sidePanelOpened).toBe(false);
  });
});