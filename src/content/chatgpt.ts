import { simulateClick, sleep, isSidepanelOpen, highlightElementInUI } from '../utils/interactive';
import { buildSettingsTree, traverseSettingsTree } from '../utils/settingsTree';
import accountsData from '../../accounts.json';
import taxonomyData from '../../taxonomy.json';
import { enterSubmenu } from '../utils/dom';
import { getToggleDataSemantic, warmupMLPipeline } from '../utils/semantic';
import { logActivity } from '../utils/storage';

const WAIT_TIME_MS = 1500; // Global wait time between all automated clicks
let settingsScanned = false;
let isScanning = false;
let sidepanelHasWarned = false;
let scanRequested = false;

// Listen for the start command from the sidepanel
chrome.runtime.onMessage.addListener((request, _sender, _sendResponse) => {
    if (request.action === 'CHATGPT_START_SCAN') {
        console.log("PUPS: Received CHATGPT_START_SCAN command from sidepanel.");
        scanRequested = true;
    }
});

/**
 * Navigates to known tabs and submenus to extract our target privacy settings.
 */
async function scanPrivacySettings(initialDialog: HTMLElement) {
    isScanning = true;
    console.log("PUPS: Starting modular privacy setting extraction...");
    const scrapedState: Record<string, boolean | null> = {};
    let changesMade = 0;
    let totalSettingsChecked = 0;

    // 1. Build a map of ID -> Taxonomy Label to resolve the display names dynamically
    const taxonomyMap = new Map<string, string>();
    const taxonomy = (taxonomyData as any).unified_privacy_taxonomy;
    
    Object.values(taxonomy).forEach((category: any) => {
        Object.values(category.subcategories).forEach((subcat: any) => {
            Object.entries(subcat).forEach(([label, data]: [string, any]) => {
                if (data.id) taxonomyMap.set(data.id, label);
            });
        });
    });

    // 2. Dynamically load supported settings and paths from accounts.json
    const chatgptConfig = (accountsData.accounts as any).chatgpt.supported_settings;
    const settingsToScan: Array<{ id: string; label: string; path: string[] }> = [];
    
    Object.entries(chatgptConfig).forEach(([id, config]: [string, any]) => {
        const label = config.ui_label || taxonomyMap.get(id) || id;
        
        // Support the new 'paths' array-of-arrays, falling back to legacy 'path' if present
        const pathsToUse = config.paths || (config.path ? [config.path] : []);
        
        pathsToUse.forEach((p: string[]) => {
            settingsToScan.push({
                id,
                label,
                path: p
            });
        });
    });

    // 3. Build the Tree Structure using our utility
    const root = buildSettingsTree(settingsToScan);
    
    // We cache the sidebar tabs from the main dialog for top-level navigation
    const tabs = Array.from(initialDialog.querySelectorAll('button[role="tab"]')) as HTMLElement[];

    // 4. Use the generic tree traversal utility
    await traverseSettingsTree(root, 0, {
        onSelectTopLevelTab: async (tabName: string) => {
            const tabEl = tabs.find(t => t.textContent?.trim().toLowerCase() === tabName.toLowerCase());
            if (tabEl) {
                console.log(`PUPS: Clicking top-level tab: ${tabName}`);
                highlightElementInUI(tabEl);
                await sleep(WAIT_TIME_MS);
                simulateClick(tabEl);
                await sleep(WAIT_TIME_MS); 
            } else {
                console.warn(`PUPS: Could not find tab ${tabName}`);
            }
        },
        
        onEnterSubmenu: async (submenuName: string) => {
            // Re-query to find the TOPMOST dialog in case a modal is already open
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
            const topmostDialog = dialogs[dialogs.length - 1] as HTMLElement;
            
            let activePanel = topmostDialog.querySelector('div[role="tabpanel"][data-state="active"]') as HTMLElement;
            if (!activePanel) activePanel = topmostDialog;

            console.log(`PUPS: Entering submenu: ${submenuName}`);
            return await enterSubmenu(activePanel, submenuName);
        },
        
        onProcessSettings: async (settings) => {
            // Re-query to find the TOPMOST dialog. This prevents the "modal trap" 
            // where the script scans the background instead of the foreground popup!
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
            const topmostDialog = dialogs[dialogs.length - 1] as HTMLElement;
            
            let activePanel = topmostDialog.querySelector('div[role="tabpanel"][data-state="active"]') as HTMLElement;
            if (!activePanel) {
                console.log("PUPS DEBUG: Active tabpanel not found! Falling back to topmost dialog body.");
                activePanel = topmostDialog; 
            }

            for (const setting of settings) {
                totalSettingsChecked++;
                const { state, container, toggleBtn } = await getToggleDataSemantic(activePanel, setting.id, setting.label);

                if (state !== null) {
                    scrapedState[setting.id] = state;
                }

                if (container) {
                    console.log(`PUPS: Highlighting match for ${setting.id} in ChatGPT UI`);
                    highlightElementInUI(container);
                    
                    // Broadcast to sidepanel to highlight the corresponding row
                    const response = await chrome.runtime.sendMessage({
                        action: 'HIGHLIGHT_SETTING_IN_SIDEPANEL',
                        payload: { settingId: setting.id, state: state }
                    });
                    
                    await sleep(WAIT_TIME_MS);
                    if (response && response.updateRequired && toggleBtn) {
                        console.log(`PUPS: Mismatch detected for ${setting.id}. Updating toggle to correct state!`);
                        
                        // Highlight and click the actual button/switch
                        highlightElementInUI(toggleBtn);
                        await sleep(WAIT_TIME_MS); // Give the highlight time to render
                        simulateClick(toggleBtn);
                        
                        // Give the UI time to animate the toggle and save the setting
                        await sleep(WAIT_TIME_MS);
                        
                        // Update our scraped state locally to reflect the change
                        scrapedState[setting.id] = !state;
                        changesMade++;

                        await logActivity(setting.id, 'ChatGPT', !state);
                    }
                } else {
                    console.log(`PUPS DEBUG: Container for ${setting.id} was null, skipping highlight.`);
                }
            }
        },
        
        onBacktrack: async (submenuName: string, topLevelTabName?: string) => {
            console.log(`PUPS: Backtracking from submenu: ${submenuName}`);
            
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
            const topmostDialog = dialogs[dialogs.length - 1] as HTMLElement;

            // Option 1: If we are in a newly spawned modal popup (meaning >1 dialog is open), 
            // we need to close it using the 'X' button to return to the parent dialog.
            if (dialogs.length > 1) {
                const closeBtn = topmostDialog.querySelector('button[aria-label="Close"]') || 
                                 topmostDialog.querySelector('button[class*="close"]');
                if (closeBtn) {
                    console.log(`PUPS DEBUG: Closing modal popup to backtrack.`);
                    highlightElementInUI(closeBtn as HTMLElement);
                    await sleep(WAIT_TIME_MS); // Give the highlight time to render
                    simulateClick(closeBtn as HTMLElement);
                    await sleep(WAIT_TIME_MS);
                    return;
                }
            }
            
            // Option 2: Look for a visual 'Back' button within the standard panel
            const backBtn = topmostDialog.querySelector('button[aria-label="Back"]') || topmostDialog.querySelector('button[class*="back"]');
            if (backBtn) {
                highlightElementInUI(backBtn as HTMLElement);
                simulateClick(backBtn as HTMLElement);
                await sleep(WAIT_TIME_MS);
            } 
            // Option 3: Fallback - Re-click the top-level tab to reset the view
            else if (topLevelTabName) {
                const tabEl = tabs.find(t => t.textContent?.trim().toLowerCase() === topLevelTabName.toLowerCase());
                if (tabEl) {
                    highlightElementInUI(tabEl);
                    simulateClick(tabEl);
                    await sleep(WAIT_TIME_MS);
                }
            }
        }
    });

    console.log("PUPS: Modular Extraction Complete:", scrapedState);
    isScanning = false;
    return { scrapedState, changesMade, totalSettingsChecked };
}

/**
 * Monitors the DOM for the ChatGPT settings dialog.
 */
const monitorSettingsDialog = async () => {
    const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
    const settingsDialog = dialogs.find(d => {
        const tabTexts = Array.from(d.querySelectorAll('button[role="tab"]')).map(t => t.textContent?.trim());
        return tabTexts.includes('General') && tabTexts.includes('Data controls');
    });
    
    if (settingsDialog && !settingsScanned && !isScanning) {
        if (scanRequested) {
            const sidepanelOpen = await isSidepanelOpen();

            if (sidepanelOpen) {
                console.log("PUPS: Settings dialog detected and scan requested.");
                
                // Pass the root settings dialog to kick off the scan
                const result = await scanPrivacySettings(settingsDialog as HTMLElement);
                console.log("PUPS: Extracted Settings:", result.scrapedState); 
                
                // Broadcast final completion metrics to the sidepanel
                chrome.runtime.sendMessage({
                    action: 'SCAN_COMPLETE',
                    payload: {
                        changesMade: result.changesMade,
                        totalSettingsChecked: result.totalSettingsChecked
                    }
                });
                
                settingsScanned = true;
                scanRequested = false; // Reset the flag
            } else {
                console.warn("PUPS: Sidepanel closed during scan request.");
                scanRequested = false;
            }
        } else {
            if (!sidepanelHasWarned) {
                console.warn("PUPS: Settings dialog detected, waiting for user to click 'Start Scan' in sidepanel.");
                sidepanelHasWarned = true;
            }
        }
    } else if (!settingsDialog && settingsScanned) {
        console.log("PUPS: Settings dialog closed. Resetting scan state.");
        settingsScanned = false;
        sidepanelHasWarned = false; // Reset warning so it logs cleanly next time
    }
    
    setTimeout(monitorSettingsDialog, 1000); 
};

// Initialize
console.log("PUPS: Content script active. Monitoring for settings dialog...");
warmupMLPipeline();
monitorSettingsDialog();