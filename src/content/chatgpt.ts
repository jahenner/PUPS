import { simulateClick, sleep, highlightElementInUI } from '../utils/interactive';
import { getToggleDataSemantic, warmupMLPipeline } from '../utils/semantic';
import { logActivity } from '../utils/storage';
import { enterSubmenu } from '../utils/dom';

const WAIT_TIME_MS = 1500; // Global wait time between all automated clicks
let isScanning = false;
let scanRequested = false;
let sidepanelHasWarned = false;

/**
 * The core loop for ChatGPT. Asks the background orchestrator what to do next.
 * Because ChatGPT is an SPA, we recursively call this after every action
 * instead of waiting for a page reload.
 */
async function processNextTask() {
    try {
        console.log("PUPS DEBUG [ChatGPT Worker]: Requesting task from Background Orchestrator...");
        const response = await chrome.runtime.sendMessage({ action: 'GET_CURRENT_TASK' });
        
        if (!response || !response.task) {
            console.log("PUPS DEBUG [ChatGPT Worker]: No active task. Worker going to sleep.");
            isScanning = false;
            return;
        }

        const task = response.task;
        console.log("PUPS DEBUG [ChatGPT Worker]: Received Task Execution Orders:", task);

        // Always query the topmost dialog dynamically to prevent "Modal Traps"
        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
        const topmostDialog = dialogs[dialogs.length - 1] as HTMLElement;
        if (!topmostDialog) {
            console.error("PUPS ERROR [ChatGPT Worker]: Settings dialog not found!");
            await chrome.runtime.sendMessage({ action: 'TASK_FAILED', error: "Settings dialog missing" });
            return;
        }

        let activePanel = topmostDialog.querySelector('div[role="tabpanel"][data-state="active"]') as HTMLElement;
        if (!activePanel) activePanel = topmostDialog;

        // ----------------------------------------------------
        // NAVIGATE
        // ----------------------------------------------------
        if (task.type === 'NAVIGATE') {
            // 1. Try finding a top-level sidebar tab
            const tabs = Array.from(topmostDialog.querySelectorAll('button[role="tab"]')) as HTMLElement[];
            const tabEl = tabs.find(t => t.textContent?.trim().toLowerCase() === task.targetName.toLowerCase());
            
            if (tabEl) {
                console.log(`PUPS DEBUG [ChatGPT Worker]: Found top-level tab "${task.targetName}". Clicking...`);
                highlightElementInUI(tabEl);
                simulateClick(tabEl);
                await sleep(WAIT_TIME_MS);
                
                await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });
                await processNextTask(); // Loop immediately (SPA)
            } else {
                // 2. Try finding a submenu inside the active panel
                console.log(`PUPS DEBUG [ChatGPT Worker]: Checking for submenu "${task.targetName}"...`);
                const entered = await enterSubmenu(activePanel, task.targetName, WAIT_TIME_MS);
                
                if (entered) {
                    await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });
                    await processNextTask(); // Loop immediately (SPA)
                } else {
                    console.error(`PUPS ERROR [ChatGPT Worker]: Target "${task.targetName}" not found in DOM!`);
                    await chrome.runtime.sendMessage({ action: 'TASK_FAILED', error: `Could not find navigation element: ${task.targetName}` });
                }
            }
        } 
        
        // ----------------------------------------------------
        // PROCESS SETTINGS
        // ----------------------------------------------------
        else if (task.type === 'PROCESS') {
            let localChanges = 0;
            let localChecked = 0;

            for (const setting of task.settings) {
                localChecked++;
                
                // Re-evaluate active panel in case of dynamic DOM changes mid-process
                const currentDialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
                const currentTopmost = currentDialogs[currentDialogs.length - 1] as HTMLElement;
                let currentPanel = currentTopmost.querySelector('div[role="tabpanel"][data-state="active"]') as HTMLElement;
                if (!currentPanel) currentPanel = currentTopmost;

                const { state, container, toggleBtn } = await getToggleDataSemantic(currentPanel, setting.id, setting.label);
                
                if (container) {
                    highlightElementInUI(container);
                    
                    try {
                        const sidepanelRes = await chrome.runtime.sendMessage({
                            action: 'HIGHLIGHT_SETTING_IN_SIDEPANEL',
                            payload: { settingId: setting.id, state: state }
                        });
                        
                        await sleep(WAIT_TIME_MS);

                        if (sidepanelRes && sidepanelRes.updateRequired && toggleBtn) {
                            console.log(`PUPS DEBUG [ChatGPT Worker]: Updating toggle to correct state for ${setting.id}!`);
                            highlightElementInUI(toggleBtn);
                            simulateClick(toggleBtn);
                            await sleep(WAIT_TIME_MS);
                            localChanges++;
                            await logActivity(setting.id, 'ChatGPT', !state);
                        }
                    } catch (err) {
                        console.error(`PUPS ERROR [ChatGPT Worker]: Failed to communicate with sidepanel for ${setting.id}`, err);
                    }
                } else {
                    console.log(`PUPS DEBUG [ChatGPT Worker]: No confident match found for "${setting.label}". Moving to next setting...`);
                }
            }

            console.log(`PUPS DEBUG [ChatGPT Worker]: Finished processing batch. ${localChanges} changes made.`);
            await chrome.runtime.sendMessage({  
                action: 'TASK_COMPLETE', 
                payload: { changesMade: localChanges, settingsChecked: localChecked } 
            });
            await processNextTask(); // Loop immediately (SPA)
        } 
        
        // ----------------------------------------------------
        // BACKTRACK
        // ----------------------------------------------------
        else if (task.type === 'BACKTRACK') {
            console.log(`PUPS DEBUG [ChatGPT Worker]: Backtracking from "${task.targetName}".`);
            
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
            
            if (dialogs.length > 1) {
                // We are in a popup modal (e.g. Improve the model). Find the 'Close' or 'Done' button.
                const topmostDialog = dialogs[dialogs.length - 1];
                let closeBtn = topmostDialog.querySelector('button[aria-label="Close"]') || 
                               topmostDialog.querySelector('button[class*="close"]');
                
                // ADDED FIX: Fallback for ChatGPT's text-based "Done" button in modal popups
                if (!closeBtn) {
                    const allBtns = Array.from(topmostDialog.querySelectorAll('button'));
                    closeBtn = allBtns.find(b => b.textContent?.trim().toLowerCase() === 'done') || null;
                }

                if (closeBtn) {
                    highlightElementInUI(closeBtn as HTMLElement);
                    simulateClick(closeBtn as HTMLElement);
                    await sleep(WAIT_TIME_MS);
                } else {
                    console.warn(`PUPS DEBUG [ChatGPT Worker]: Could not find a Close/Done button on the modal!`);
                }
            } else if (dialogs.length === 1) {
                // Standard panel, look for 'Back' button
                const topmostDialog = dialogs[0];
                const backBtn = topmostDialog.querySelector('button[aria-label="Back"]') || topmostDialog.querySelector('button[class*="back"]');
                if (backBtn) {
                    highlightElementInUI(backBtn as HTMLElement);
                    simulateClick(backBtn as HTMLElement);
                    await sleep(WAIT_TIME_MS);
                } else {
                    console.log(`PUPS DEBUG [ChatGPT Worker]: No back button needed for this context.`);
                }
            }

            await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });
            await processNextTask(); // Loop immediately (SPA)
        }

    } catch (e) {
        console.error("PUPS ERROR [ChatGPT Worker]: Lost connection to Orchestrator.", e);
        isScanning = false;
    }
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
    
    if (settingsDialog && !isScanning) {
        if (scanRequested) {
            console.log("PUPS DEBUG [ChatGPT Worker]: Settings dialog detected and scan requested. Initiating worker loop...");
            isScanning = true;
            scanRequested = false; 
            await processNextTask();
        } else {
            if (!sidepanelHasWarned) {
                console.warn("PUPS: Settings dialog detected, waiting for user to click 'Start Scan' in sidepanel.");
                sidepanelHasWarned = true;
            }
        }
    } else if (!settingsDialog) {
        sidepanelHasWarned = false; 
    }
    
    setTimeout(monitorSettingsDialog, 1000); 
};

// Listen for the explicit wake-up command from the Background Orchestrator
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'PING_FOR_TASK') {
        console.log("PUPS DEBUG [ChatGPT Worker]: Received Wake-Up Ping from Orchestrator.");
        scanRequested = true;
        sendResponse({ success: true });
        return true;
    }
    return false;
});

// Initialize
console.log("PUPS: ChatGPT content script active. Monitoring for settings dialog...");
warmupMLPipeline();
monitorSettingsDialog();