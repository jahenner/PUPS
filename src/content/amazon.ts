import { simulateClick, sleep, highlightElementInUI } from '../utils/interactive';
import { getToggleDataSemantic, getRankedChoiceDataSemantic } from '../utils/semantic';
import { logActivity } from '../utils/storage';

const WAIT_TIME_MS = 2500;

function findAmazonNavElement(text: string): HTMLElement | null {
    const lowerText = text.toLowerCase().trim();
    console.log(`PUPS DEBUG [Worker]: Searching DOM for navigation element matching: "${text}"`);

    const elements = Array.from(document.querySelectorAll('a, button, h2, span, .a-box, .a-cardui'));

    // Pass 1: Exact matches (Prioritize the actual link over bulky parent wrappers)
    for (const el of elements) {
        const elText = el.textContent?.toLowerCase().trim() || "";
        if (elText === lowerText) {
            return el as HTMLElement;
        }
    }

    // Pass 2: Partial matches (Fallback)
    for (const el of elements) {
        const elText = el.textContent?.toLowerCase().trim() || "";
        if (elText.includes(lowerText) && elText.length < lowerText.length + 30) {
            return el as HTMLElement;
        }
    }
    return null;
}

/**
 * The core loop. Asks the background orchestrator what to do next.
 * Executed automatically on every page load.
 */
async function processNextTask() {
    try {
        console.log("PUPS DEBUG [Worker]: Requesting task from Background Orchestrator...");
        const response = await chrome.runtime.sendMessage({ action: 'GET_CURRENT_TASK' });

        if (!response || !response.task) {
            console.log("PUPS DEBUG [Worker]: No active task. Worker going to sleep.");
            return;
        }

        const task = response.task;
        console.log("PUPS DEBUG [Worker]: Received Task Execution Orders:", task);

        if (task.type === 'NAVIGATE') {
            const el = findAmazonNavElement(task.targetName);
            if (el) {
                console.log(`PUPS DEBUG [Worker]: Target "${task.targetName}" found. Acknowledging task completion to Orchestrator.`);
                highlightElementInUI(el);
                await sleep(WAIT_TIME_MS);

                // --- NEW: Push Current URL to Fallback Stack before navigating deeper ---
                let stack = JSON.parse(sessionStorage.getItem('pups_url_stack') || '[]');
                stack.push(window.location.href);
                sessionStorage.setItem('pups_url_stack', JSON.stringify(stack));

                await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });

                const anchor = (el.tagName.toLowerCase() === 'a'
                    ? el
                    : (el.closest('a') || el.querySelector('a'))) as HTMLAnchorElement | null;

                if (anchor && anchor.href) {
                    console.log(`PUPS DEBUG [Worker]: Found anchor tag. Forcing native window navigation to: ${anchor.href}`);
                    window.location.href = anchor.href;
                } else {
                    // Fallback: click the nearest wrapper card
                    const clickTarget = el.closest('.a-cardui') || el.closest('.a-box') || el.closest('.ya-card-cell') || el;

                    console.log(`PUPS DEBUG [Worker]: No anchor found. Dispatching native click to nearest wrapper element:`, clickTarget);

                    (clickTarget as HTMLElement).click();
                    simulateClick(clickTarget as HTMLElement);
                    setTimeout(processNextTask, WAIT_TIME_MS);
                }
            } else {
                console.error(`PUPS ERROR [Worker]: Target "${task.targetName}" not found in DOM!`);
                await chrome.runtime.sendMessage({ action: 'TASK_FAILED', error: `Could not find navigation element: ${task.targetName}` });
            }
        }

        else if (task.type === 'PROCESS') {
            let totalChanges = 0;
            let totalChecked = 0;
            
            // --- NEW: Multi-Entity Device Carousel Detection ---
            // If we are on the "Amazon Devices Privacy" page, there is a horizontal scrolling list of devices.
            // We must click EACH device, wait for the settings to render below it, and process them.
            const deviceScroller = document.querySelector('.DeviceScroller_product-scroller-dpc__uYxXr') as HTMLElement;
            
            if (deviceScroller && deviceScroller.offsetParent !== null) {
                console.log("PUPS DEBUG [Worker]: Amazon Device Carousel detected! Iterating through all owned devices...");
                const devices = Array.from(deviceScroller.querySelectorAll('.DeviceTab_device-details-container-dpc__XQRI1')) as HTMLElement[];
                
                for (const device of devices) {
                    const deviceName = device.getAttribute('aria-label') || "Unknown Device";
                    console.log(`PUPS DEBUG [Worker]: Activating Device: ${deviceName}`);
                    
                    highlightElementInUI(device);
                    simulateClick(device);
                    await sleep(2500); // Give Amazon's heavy React frontend time to fetch settings for this specific device
                    
                    const batchResult = await processSettingsBatch(task.settings);
                    totalChanges += batchResult.changes;
                    totalChecked += batchResult.checked;
                }
            } else {
                // Standard single-page processing
                const batchResult = await processSettingsBatch(task.settings);
                totalChanges += batchResult.changes;
                totalChecked += batchResult.checked;
            }

            await chrome.runtime.sendMessage({ 
                action: 'TASK_COMPLETE', 
                payload: { changes: totalChanges, checked: totalChecked } 
            });
            
            // --- NEW: SPA-like Recursive Task Polling ---
            // Because PROCESS doesn't trigger a page reload on this MPA, we must manually 
            // ask the orchestrator for the next task (which will likely be BACKTRACK).
            console.log("PUPS DEBUG [Worker]: PROCESS batch complete. Requesting next task...");
            setTimeout(processNextTask, WAIT_TIME_MS);
        }
        else if (task.type === 'BACKTRACK') {
            console.log(`PUPS DEBUG [Worker]: Backtracking from "${task.targetName}".`);
            await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });
            
            // --- NEW: Pop the parent URL and force hard navigation ---
            let stack = JSON.parse(sessionStorage.getItem('pups_url_stack') || '[]');
            const fallbackUrl = stack.pop();
            sessionStorage.setItem('pups_url_stack', JSON.stringify(stack));

            if (fallbackUrl) {
                console.log(`PUPS DEBUG [Worker]: Hard routing back to parent URL: ${fallbackUrl}`);
                window.location.href = fallbackUrl;
            } else {
                console.log(`PUPS DEBUG [Worker]: No fallback URL found. Resorting to history.back().`);
                // Set flag to prevent BFCache listener from immediately hard-reloading
                sessionStorage.setItem('pups_is_backtracking', 'true');
                window.history.back();
            }
        }

    } catch (e) {
        console.error("PUPS ERROR [Worker]: Lost connection to Orchestrator.", e);
    }
}

/**
 * Helper function containing the core Semantic Evaluation loop. 
 * Extracted so it can be run multiple times (e.g. iterating over device tabs).
 */
async function processSettingsBatch(settings: any[]) {
    const activePanel = document.body;
    let localChanges = 0;
    let localChecked = 0;

    for (const setting of settings) {
        localChecked++;
        let treatedAsBool = setting.type !== 'RankedList';
        
        // --- HANDLE RANKED LIST SETTINGS ---
        if (setting.type === 'RankedList') {
            console.log(`PUPS DEBUG [Worker]: Setting ${setting.id} is a RankedList. Finding trigger or options...`);
            
            const { container, triggerBtn, inlineOptions } = await getRankedChoiceDataSemantic(activePanel, setting.id, setting.label);
            const optionsToScan = inlineOptions.length > 0 ? inlineOptions : Array.from(document.querySelectorAll('.myad-modal-choice'));
            
            if (optionsToScan.length === 0 && !triggerBtn) {
                 console.log(`PUPS DEBUG [Worker]: No ranked options or triggers found for ${setting.id}. Skipping to prevent false-positive boolean clicks.`);
                 continue;
            } else {
                if (container) highlightElementInUI(container);

                if (triggerBtn) {
                    highlightElementInUI(triggerBtn);
                    simulateClick(triggerBtn);
                    console.log("PUPS DEBUG [Worker]: Modal trigger clicked. Waiting for animation...");
                    await sleep(WAIT_TIME_MS); 
                }
                
                // Re-query in case modal just opened
                const liveOptions = inlineOptions.length > 0 ? inlineOptions : Array.from(document.querySelectorAll('.myad-modal-choice'));
                
                if (liveOptions.length === 0) {
                     console.log(`PUPS DEBUG [Worker]: No available options found for ${setting.id}.`);
                     // Close modal if open
                     const cancelBtn = document.querySelector('.close-x, .apd-large-block-button.button-white') as HTMLElement;
                     if(cancelBtn && cancelBtn.offsetParent !== null) simulateClick(cancelBtn);
                     continue;
                }

                const preferencesRes = await chrome.runtime.sendMessage({ action: 'GET_USER_PREFERENCES' });
                const rankedChoices = preferencesRes?.data?.[setting.id]; 
                
                if (rankedChoices && Array.isArray(rankedChoices) && rankedChoices.length > 0) {
                     let bestMatchBtn: HTMLElement | null = null;
                     let matchedString = "";
                     
                     for (const targetChoiceString of rankedChoices) {
                         console.log(`PUPS DEBUG [Worker]: Checking user preference: "${targetChoiceString}"...`);
                         let highestConf = -1;
                         
                         for (const choiceEl of liveOptions) {
                             // Skip hidden options
                             if ((choiceEl as HTMLElement).offsetParent === null) continue;

                             const choiceText = (choiceEl.querySelector('.myad-modal-choice-text') as HTMLElement)?.innerText?.trim() || (choiceEl as HTMLElement).innerText?.trim() || "";
                             
                             if (choiceText) {
                                 if (choiceText.toLowerCase().includes(targetChoiceString.toLowerCase())) {
                                     bestMatchBtn = choiceEl as HTMLElement;
                                     highestConf = 1.0;
                                     break;
                                 }
                                 
                                 const mlResponse = await chrome.runtime.sendMessage({ 
                                     action: 'COMPARE_TEXTS', 
                                     text1: choiceText, 
                                     text2: targetChoiceString
                                 });
                                 
                                 if (mlResponse && mlResponse.success && mlResponse.confidence > highestConf) {
                                     highestConf = mlResponse.confidence;
                                     bestMatchBtn = choiceEl as HTMLElement;
                                 }
                             }
                         }
                         
                         if (bestMatchBtn && highestConf >= 0.45) {
                             console.log(`PUPS DEBUG [Worker]: Confident match found! (Conf: ${highestConf})`);
                             matchedString = targetChoiceString;
                             break; 
                         }
                     }
                     
                     if (bestMatchBtn && matchedString) {
                         await chrome.runtime.sendMessage({
                             action: 'HIGHLIGHT_SETTING_IN_SIDEPANEL',
                             payload: { settingId: setting.id, state: matchedString }
                         });
                         
                         highlightElementInUI(bestMatchBtn);
                         simulateClick(bestMatchBtn);
                         await sleep(1000);
                         
                         const selectBtn = Array.from(document.querySelectorAll('.apd-large-block-button')).find(btn => btn.textContent?.trim() === 'SELECT' && (btn as HTMLElement).offsetParent !== null) as HTMLElement;
                         if (selectBtn) {
                             simulateClick(selectBtn);
                             localChanges++;
                             await logActivity(setting.id, 'Amazon', matchedString);
                             await sleep(WAIT_TIME_MS);
                         }
                     } else {
                         console.log(`PUPS DEBUG [Worker]: Exhausted user preferences. No matches found on screen.`);
                         const cancelBtn = document.querySelector('.close-x, .apd-large-block-button.button-white') as HTMLElement;
                         if(cancelBtn && cancelBtn.offsetParent !== null) simulateClick(cancelBtn);
                     }
                } else {
                    console.log(`PUPS DEBUG [Worker]: User has no ranked preferences saved for ${setting.id}.`);
                    const cancelBtn = document.querySelector('.close-x, .apd-large-block-button.button-white') as HTMLElement;
                    if(cancelBtn && cancelBtn.offsetParent !== null) simulateClick(cancelBtn);
                }
            }
        } 
        
        // --- HANDLE STANDARD BOOLEAN SETTINGS (Or Fallback Bools) ---
        if (treatedAsBool) {
            const { state, container, toggleBtn } = await getToggleDataSemantic(activePanel, setting.id, setting.label);
            
            if (container) {
                highlightElementInUI(container);
                
                const sidepanelRes = await chrome.runtime.sendMessage({
                    action: 'HIGHLIGHT_SETTING_IN_SIDEPANEL',
                    payload: { settingId: setting.id, state: state }
                });
                
                await sleep(WAIT_TIME_MS);

                if (sidepanelRes && sidepanelRes.updateRequired && toggleBtn) {
                    highlightElementInUI(toggleBtn);
                    simulateClick(toggleBtn);
                    await sleep(1500);
                    
                    // 1. Check for Amazon Device Privacy specific confirmation modals (e.g. "Turn off Device Usage Data")
                    const visibleDialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(d => (d as HTMLElement).offsetParent !== null && !d.className.includes('hidden'));
                    if (visibleDialogs.length > 0) {
                        console.log("PUPS DEBUG [Worker]: Confirmation modal detected. Searching for confirmation button...");
                        const dialog = visibleDialogs[0] as HTMLElement;
                        
                        // Look for a specific "Turn off" or "Disable" button
                        const confirmBtn = Array.from(dialog.querySelectorAll('span, button')).find(btn => {
                            const text = btn.textContent?.toLowerCase().trim() || '';
                            return text === 'turn off' || text === 'disable' || text === 'confirm' || text === 'turn on';
                        }) as HTMLElement;
                        
                        if (confirmBtn) {
                            highlightElementInUI(confirmBtn);
                            simulateClick(confirmBtn);
                            await sleep(1000);
                        } else {
                            // Fallback: just click the primary highlighted button in the modal
                            const primaryBtn = dialog.querySelector('.AmzButton-module_a-button-primary__UL5D4, .a-button-primary') as HTMLElement;
                            if (primaryBtn) simulateClick(primaryBtn);
                            await sleep(1000);
                        }
                    }
                    
                    // 2. Check for strictly localized submit buttons (Immediate parent form)
                    const localForm = toggleBtn.closest('form');
                    if (localForm) {
                        const localSubmitBtn = localForm.querySelector('input[type="submit"], button[type="submit"], .a-button-input') as HTMLElement;
                        if (localSubmitBtn && localSubmitBtn.offsetParent !== null) {
                            console.log("PUPS DEBUG [Worker]: Found localized Submit button. Persisting change...");
                            highlightElementInUI(localSubmitBtn);
                            simulateClick(localSubmitBtn);
                            await sleep(WAIT_TIME_MS);
                        }
                    }

                    localChanges++;
                    await logActivity(setting.id, 'Amazon', !state);
                }
            }
        }
    }
    
    // --- GLOBAL SAVE BUTTON CHECK ---
    // If the MPA modal groups settings and relies on one master "Save" button at the bottom
    if (localChanges > 0) {
         const globalSaveBtns = Array.from(document.querySelectorAll('input[type="submit"], button, .a-button-input')).filter(btn => {
             const el = btn as HTMLElement;
             if (el.offsetParent === null) return false;
             
             // CRITICAL FIX: Explicitly ignore Amazon's Profile Photo uploader button to prevent crashes
             if (el.id.includes('edit-image')) return false;
             
             const text = el.innerText?.toLowerCase().trim() || el.getAttribute('aria-labelledby')?.toLowerCase() || el.id.toLowerCase() || '';
             return text.includes('save') || text.includes('submit');
         }) as HTMLElement[];
         
         if (globalSaveBtns.length > 0) {
             console.log("PUPS DEBUG [Worker]: Found global Save button. Clicking to persist batch changes...");
             highlightElementInUI(globalSaveBtns[0]);
             simulateClick(globalSaveBtns[0]);
             await sleep(WAIT_TIME_MS);
         }
    }

    return { changes: localChanges, checked: localChecked };
}

// 1. Wake up and check for work on page load, but add a delay to allow
// Amazon's heavy frontend to fully hydrate before we start searching the DOM.
console.log("PUPS DEBUG [Worker]: Amazon script injected. Waiting for DOM to settle...");

// Clear the backtracking flag on a fresh, normal load
if (!document.hidden) {
     sessionStorage.removeItem('pups_is_backtracking');
}

// Reset the URL stack if we are starting a brand new scan from the landing page
if (window.location.href.includes('/gp/css/homepage.html')) {
    sessionStorage.removeItem('pups_url_stack');
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(processNextTask, WAIT_TIME_MS));
} else {
    setTimeout(processNextTask, WAIT_TIME_MS);
}

// 2. Also listen for manual wake-up pings (e.g. when Sidepanel initiates scan on existing page)
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'PING_FOR_TASK') {
        console.log("PUPS DEBUG [Worker]: Received Wake-Up Ping from Orchestrator.");
        processNextTask();
        sendResponse({ success: true });
        return true;
    }
    return false;
});

window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        console.log("PUPS DEBUG [Worker]: Page restored from BFCache. Forcing hard reload to resurrect extension ports...");
        window.location.reload();
    }
});