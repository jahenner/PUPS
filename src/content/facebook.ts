import { simulateClick, sleep, highlightElementInUI } from '../utils/interactive';

const WAIT_TIME_MS = 2500;

/**
 * Facebook uses a highly abstracted React DOM ("Comet"). 
 * Text is often buried inside deeply nested spans or generic div[dir="auto"].
 */
function findFacebookNavElement(text: string): HTMLElement | null {
    const lowerText = text.toLowerCase().trim();
    console.log(`PUPS DEBUG [Facebook Worker]: Searching DOM for navigation element matching: "${text}"`);

    let matchedElement: HTMLElement | null = null;

    // Pass 1: Exact matches using a TreeWalker (Ignores HTML tags, finds raw text)
    let walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
        const nodeText = node.nodeValue?.toLowerCase().trim() || "";
        if (nodeText === lowerText) {
            const el = node.parentElement as HTMLElement;
            // Ignore hidden text nodes (like scripts/styles)
            if (el && el.offsetParent !== null) {
                matchedElement = el;
                break;
            }
        }
    }

    // Pass 2: Partial matches (Fallback)
    if (!matchedElement) {
        walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        while ((node = walker.nextNode())) {
            const nodeText = node.nodeValue?.toLowerCase().trim() || "";
            if (nodeText.includes(lowerText) && nodeText.length < lowerText.length + 30) {
                const el = node.parentElement as HTMLElement;
                if (el && el.offsetParent !== null) {
                    matchedElement = el;
                    break;
                }
            }
        }
    }
    
    // If we found the text, but it's just a text node inside a larger "card", 
    // we need to find the ACTUAL clickable link inside that card.
    if (matchedElement) {
        // Is the element already a link/button?
        if (matchedElement.tagName === 'A' || matchedElement.getAttribute('role') === 'button' || matchedElement.getAttribute('role') === 'link') {
            return matchedElement;
        }
        
        // It's just text. Climb up to find the common "Card" wrapper.
        let container = matchedElement.parentElement;
        for (let i = 0; i < 6; i++) {
            if (!container) break;

            // Is the container itself an anchor tag?
            if (container.tagName === 'A' || container.getAttribute('role') === 'button' || container.getAttribute('role') === 'link') {
                return container;
            }
            
            // Search inside this container level for an actual link sibling
            const possibleLink = container.querySelector('a, div[role="button"], div[role="link"]') as HTMLElement;
            if (possibleLink && possibleLink.offsetParent !== null) {
                 console.log(`PUPS DEBUG [Facebook Worker]: Found text inside a container. Routing click to its actionable child link.`);
                 return possibleLink;
            }
            container = container.parentElement;
        }
        
        // If we couldn't find an actionable child link, return the matched text element 
        // and let the bubbling React simulateClick handle it!
        return matchedElement;
    }

    return null;
}

/**
 * The core loop. Asks the background orchestrator what to do next.
 * Executed automatically on every page load.
 */
async function processNextTask() {
    try {
        console.log("PUPS DEBUG [Facebook Worker]: Requesting task from Background Orchestrator...");
        const response = await chrome.runtime.sendMessage({ action: 'GET_CURRENT_TASK' });

        if (!response || !response.task) {
            console.log("PUPS DEBUG [Facebook Worker]: No active task. Worker going to sleep.");
            return;
        }

        const task = response.task;
        console.log("PUPS DEBUG [Facebook Worker]: Received Task Execution Orders:", task);

        if (task.type === 'NAVIGATE') {
            const el = findFacebookNavElement(task.targetName);
            
            if (el) {
                console.log(`PUPS DEBUG [Facebook Worker]: Target "${task.targetName}" found. Acknowledging task completion to Orchestrator.`);
                highlightElementInUI(el);
                await sleep(WAIT_TIME_MS);

                // Push Current URL to Fallback Stack before navigating deeper
                let stack = JSON.parse(sessionStorage.getItem('pups_url_stack') || '[]');
                stack.push(window.location.href);
                sessionStorage.setItem('pups_url_stack', JSON.stringify(stack));

                await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });

                const anchor = (el.tagName.toLowerCase() === 'a'
                    ? el
                    : (el.closest('a') || el.querySelector('a'))) as HTMLAnchorElement | null;

                // If the anchor is just a dummy link (href="#"), setting window.location.href will silently fail 
                // and freeze the script because it bypasses the SPA recursive polling.
                const isDummyLink = anchor && (anchor.getAttribute('href') === '#' || anchor.href.endsWith('#'));

                if (anchor && anchor.href && !isDummyLink) {
                    // --- SINGLE-TAB ENFORCEMENT ---
                    // Facebook's Account Center uses target="_blank" frequently.
                    // To prevent splitting our session, we force navigation in the CURRENT tab.
                    console.log(`PUPS DEBUG [Facebook Worker]: Found legitimate anchor tag. Forcing current-tab navigation to bypass target="_blank": ${anchor.href}`);
                    window.location.href = anchor.href;
                } else {
                    console.log(`PUPS DEBUG [Facebook Worker]: No valid anchor found. Executing aggressive React-compatible click bubble...`);

                    if (anchor) anchor.removeAttribute('target'); // Prevent new tabs just in case

                    // Facebook's React event delegation is incredibly strict. The onClick listener might be on the text,
                    // a hidden span, or a massive presentation wrapper. We will start at the text element and click 
                    // EVERYTHING up to 6 levels high to guarantee we trigger the correct React listener.
                    let currentEl: HTMLElement | null = el;
                    for (let i = 0; i < 6; i++) {
                        if (currentEl) {
                            const role = currentEl.getAttribute('role');
                            console.log(`PUPS DEBUG [Facebook Worker]: [Bubble Level ${i}] Dispatching click to <${currentEl.tagName.toLowerCase()}> with role="${role || 'none'}"`);
                            
                            simulateClick(currentEl);
                            currentEl.click();
                            
                            // We intentionally DO NOT break early here anymore. 
                            // React sometimes puts the onClick listener on a generic parent div 
                            // ABOVE the element that actually has role="button" or "listitem". We must click them all.
                            currentEl = currentEl.parentElement;
                        }
                    }
                    
                    // SPA-like Recursive Task Polling 
                    // (Because we clicked an SPA trigger instead of a hard navigation, the page will NOT reload)
                    console.log("PUPS DEBUG [Facebook Worker]: SPA-style navigation complete. Requesting next task...");
                    setTimeout(processNextTask, WAIT_TIME_MS);
                }
            } else {
                console.error(`PUPS ERROR [Facebook Worker]: Target "${task.targetName}" not found in DOM!`);
                await chrome.runtime.sendMessage({ action: 'TASK_FAILED', error: `Could not find navigation element: ${task.targetName}` });
            }
        }
        else if (task.type === 'PROCESS') {
            // Placeholder: Print that we are here and automatically advance the Orchestrator
            console.log(`PUPS DEBUG [Facebook Worker]: Arrived at PROCESS task. Placeholder reached! We are here.`);
            console.log(`PUPS DEBUG [Facebook Worker]: Task Settings Payload:`, task.settings);
            
            // Acknowledge completion immediately for now, passing 0 changes
            await chrome.runtime.sendMessage({ 
                action: 'TASK_COMPLETE', 
                payload: { changesMade: 0, settingsChecked: task.settings.length } 
            });
            
            console.log("PUPS DEBUG [Facebook Worker]: PROCESS batch skipped. Requesting next task...");
            setTimeout(processNextTask, WAIT_TIME_MS);
        }
        else if (task.type === 'BACKTRACK') {
            console.log(`PUPS DEBUG [Facebook Worker]: Backtracking from "${task.targetName}".`);
            await chrome.runtime.sendMessage({ action: 'TASK_COMPLETE' });
            
            // Pop the parent URL to keep the Orchestrator's depth synchronized
            let stack = JSON.parse(sessionStorage.getItem('pups_url_stack') || '[]');
            const fallbackUrl = stack.pop();
            sessionStorage.setItem('pups_url_stack', JSON.stringify(stack));
            
            console.log(`PUPS DEBUG [Facebook Worker]: URL Stack State -> Items remaining: ${stack.length} | Fallback URL popped: ${fallbackUrl}`);

            // --- SPA SOFT-BACKTRACK ---
            // Facebook injects dynamic 'Back' and 'Close' SVG buttons for its modals.
            // Using querySelectorAll because Facebook often keeps hidden mobile back buttons in the DOM.
            const backBtns = Array.from(document.querySelectorAll('div[aria-label="Back"], div[aria-label="Close"], i[aria-label="Close"], div[aria-label="Cancel"]')) as HTMLElement[];
            const visibleBackBtn = backBtns.find(b => b.offsetParent !== null);
            
            console.log(`PUPS DEBUG [Facebook Worker]: Found ${backBtns.length} Back/Close buttons in DOM. Visible ones: ${visibleBackBtn ? 1 : 0}`);

            // Check if the fallback URL is essentially the exact same page (meaning we just opened a modal)
            const isSamePage = fallbackUrl && window.location.href.split('#')[0] === fallbackUrl.split('#')[0];

            if (visibleBackBtn) {
                console.log(`PUPS DEBUG [Facebook Worker]: Found visible SPA Back/Close button. Executing soft-backtrack...`, visibleBackBtn);
                simulateClick(visibleBackBtn);
                visibleBackBtn.click();
                setTimeout(processNextTask, WAIT_TIME_MS);
            } 
            else if (isSamePage) {
                console.log(`PUPS DEBUG [Facebook Worker]: Target is on the same SPA page and no visible back button found. Skipping hard navigation.`);
                setTimeout(processNextTask, WAIT_TIME_MS);
            }
            else if (fallbackUrl) {
                console.log(`PUPS DEBUG [Facebook Worker]: Hard routing back to parent URL: ${fallbackUrl}`);
                window.location.href = fallbackUrl;
            } else {
                console.log(`PUPS DEBUG [Facebook Worker]: No fallback URL found. Resorting to history.back().`);
                sessionStorage.setItem('pups_is_backtracking', 'true');
                window.history.back();
            }
        }

    } catch (e) {
        console.error("PUPS ERROR [Facebook Worker]: Lost connection to Orchestrator.", e);
    }
}

// 1. Wake up and check for work on page load
console.log("PUPS DEBUG [Facebook Worker]: Facebook script injected. Waiting for DOM to settle...");

if (!document.hidden) {
     sessionStorage.removeItem('pups_is_backtracking');
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(processNextTask, WAIT_TIME_MS));
} else {
    setTimeout(processNextTask, WAIT_TIME_MS);
}

// 2. Listen for manual wake-up pings (e.g., from Sidepanel or Orchestrator)
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'PING_FOR_TASK') {
        console.log("PUPS DEBUG [Facebook Worker]: Received Wake-Up Ping from Orchestrator.");
        processNextTask();
        sendResponse({ success: true });
        return true;
    }
    return false;
});

// 3. Handle BFCache (Back/Forward Cache) resurrections
window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        if (sessionStorage.getItem('pups_is_backtracking') === 'true') {
            console.log("PUPS DEBUG [Facebook Worker]: Thawed from PUPS automated backtrack. Clearing flag and asking for next task instead of reloading.");
            sessionStorage.removeItem('pups_is_backtracking');
            setTimeout(processNextTask, WAIT_TIME_MS);
        } else {
            console.log("PUPS DEBUG [Facebook Worker]: Page restored manually from BFCache. Forcing hard reload to resurrect extension ports...");
            window.location.reload();
        }
    }
});