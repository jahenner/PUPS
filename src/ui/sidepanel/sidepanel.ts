import accountsData from '../../../accounts.json';
import taxonomyData from '../../../taxonomy.json';
import { loadPreferences } from '../../utils/storage';

// Define expected structures
interface AccountData {
    name: string;
    landing_page: string;
    supported_settings: Record<string, any>;
}

interface TaxonomySetting {
    name: string;
    id: string;
    type: string;
    description: string;
    options?: string[];
}

// 1. Flatten the taxonomy for O(1) ID lookups
const taxonomyMap = new Map<string, TaxonomySetting>();
const taxonomy = taxonomyData.unified_privacy_taxonomy;

Object.values(taxonomy).forEach((category: any) => {
    Object.values(category.subcategories).forEach((subcat: any) => {
        Object.entries(subcat).forEach(([settingName, settingData]: [string, any]) => {
            if (settingData.id) {
                taxonomyMap.set(settingData.id, {
                    name: settingName,
                    ...settingData
                });
            }
        });
    });
});

document.addEventListener('DOMContentLoaded', () => {
    const accountsView = document.getElementById('accounts-view');
    const settingsView = document.getElementById('settings-view');
    const accountsList = document.getElementById('accounts-list');
    const settingsList = document.getElementById('settings-list');
    const btnBack = document.getElementById('btn-back');
    const accountNameEl = document.getElementById('selected-account-name');
    const btnStartScan = document.getElementById('btn-start-scan') as HTMLButtonElement;
    const scanResults = document.getElementById('scan-results');

    let currentAccountKey = '';

    if (!accountsView || !settingsView || !accountsList || !settingsList || !btnBack || !accountNameEl) return;

    // 2. Render the Accounts List
    Object.entries(accountsData.accounts).forEach(([accKey, account]) => {
        const item = document.createElement('div');
        item.className = 'list-item';
        
        const count = Object.keys(account.supported_settings).length;
        const text = count === 1 ? '1 setting mapped' : `${count} settings mapped`;
        
        item.innerHTML = `
            <strong>${account.name}</strong>
            <small>${text}</small>
        `;
        
        item.addEventListener('click', () => selectAccount(accKey, account as AccountData));
        accountsList.appendChild(item);
    });

    // 3. Handle Back Button
    btnBack.addEventListener('click', () => {
        settingsView.style.display = 'none';
        accountsView.style.display = 'block';
    });

    // Handle Start Scan Button
    if (btnStartScan) {
        btnStartScan.addEventListener('click', async () => {
            btnStartScan.textContent = 'Scanning... Please wait.';
            btnStartScan.disabled = true;
            if (scanResults) scanResults.style.display = 'none';

            // Send command to the BACKGROUND ORCHESTRATOR to start the state machine
            chrome.runtime.sendMessage({
                action: 'START_ORCHESTRATOR',
                payload: { platform: currentAccountKey }
            });
        });
    }

    // 4. Handle Account Selection & Navigation
    async function selectAccount(accKey: string, account: AccountData) {
        currentAccountKey = accKey;

        // Reset UI defaults
        if (btnStartScan) {
            btnStartScan.textContent = 'Start Automation Scan';
            btnStartScan.disabled = false;
        }
        if (scanResults) {
            scanResults.style.display = 'none';
            scanResults.textContent = '';
        }

        // Switch Views
        accountsView!.style.display = 'none';
        settingsView!.style.display = 'block';
        accountNameEl!.textContent = account.name;

        // Navigate the user's active tab to the landing page
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab?.id && account.landing_page) {
                await chrome.tabs.update(tab.id, { url: account.landing_page });
            }
        } catch (error) {
            console.error("PUPS: Failed to navigate active tab", error);
        }

        // Render mapped settings
        settingsList!.innerHTML = '';
        const settingsArray = Object.keys(account.supported_settings);
        if (settingsArray.length === 0) {
            settingsList!.innerHTML = '<p style="color: gray; font-size: 14px;">No settings mapped for this platform yet.</p>';
        } else {
            settingsArray.forEach((settingId: string) => {
                const setting = taxonomyMap.get(settingId);
                const settingEl = document.createElement('div');
                settingEl.className = 'list-item';
                settingEl.id = `setting-row-${settingId}`; 
                
                settingEl.style.cursor = 'default'; 
                
                if (setting) {
                    settingEl.innerHTML = `
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                            <strong style="margin-bottom: 0;">${setting.name}</strong>
                            <span id="setting-state-${settingId}" class="state-badge" style="font-size: 12px; font-weight: 500; padding: 2px 6px; border-radius: 4px; background: var(--md-sys-color-surface-container, #F3EDF7); color: var(--md-sys-color-on-surface-variant);">Pending</span>
                        </div>
                        <small>${setting.description}</small>
                    `; 
                } else {
                    settingEl.innerHTML = `
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                            <strong style="margin-bottom: 0;">Unknown ID: ${settingId}</strong>
                            <span id="setting-state-${settingId}" class="state-badge" style="font-size: 12px; font-weight: 500; padding: 2px 6px; border-radius: 4px; background: var(--md-sys-color-surface-container, #F3EDF7); color: var(--md-sys-color-on-surface-variant);">Unknown</span>
                        </div>
                        <small>This setting could not be found in the taxonomy.</small>
                    `;
                }
                settingsList!.appendChild(settingEl);
            });
        }
    }
});

// Listen for pings from the content script to confirm we are open
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'PING_SIDEPANEL') {
        sendResponse(true);
        return true;
    }
    
    if (request.action === 'HIGHLIGHT_SETTING_IN_SIDEPANEL') {
        (async () => {
            const { settingId, state } = request.payload;
            const rowEl = document.getElementById(`setting-row-${settingId}`);
            const stateEl = document.getElementById(`setting-state-${settingId}`);

            let updateRequired = false;

            if (rowEl && stateEl) {
                rowEl.classList.add('highlighted');
                setTimeout(() => rowEl.classList.remove('highlighted'), 4000);

                stateEl.textContent = state === true ? 'ON' : (state === false ? 'OFF' : 'UNKNOWN');
                stateEl.className = `state-badge ${state === true ? 'on' : (state === false ? 'off' : '')}`;

                try {
                    // Fetch user's actual PUPS config using your secure storage utility
                    const pupsConfig = (await loadPreferences()) || {};

                    console.log(`PUPS DEBUG (Sidepanel): Processing update for settingId: "${settingId}" with UI state: ${state}`);

                    if (state !== null) {
                        if (settingId in pupsConfig) {
                            const preferredState = pupsConfig[settingId];
                            
                            if (preferredState === state) {
                                stateEl.innerHTML += ' (Match)';
                                stateEl.classList.add('match');
                            } else {
                                stateEl.innerHTML += ' (Fixing...)';
                                stateEl.classList.add('mismatch');
                                updateRequired = true;
                            }
                        } else {
                            stateEl.innerHTML += ' (No Preference)';
                        }
                    }
                } catch (error) {
                    console.error("PUPS: Error reading config from storage", error);
                }
            }
            
            // Reply to the content script with instructions on whether to flip the toggle
            sendResponse({ updateRequired });
        })();
        
        return true; 
    }

    if (request.action === 'SCAN_COMPLETE') {
        const { changesMade, totalSettings } = request.payload;
        const resultsEl = document.getElementById('scan-results');
        const btnStartScan = document.getElementById('btn-start-scan') as HTMLButtonElement;
        
        if (resultsEl && btnStartScan) {
            resultsEl.style.display = 'block';
            resultsEl.textContent = `${changesMade}/${totalSettings} privacy selections have changed based on your PUPS.`;
            btnStartScan.textContent = 'Scan Complete';
            // Disable button slightly to prevent spamming until they pick a new account
            btnStartScan.disabled = true;
        }
    }
    
    return false;
});