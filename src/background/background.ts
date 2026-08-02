import { buildSettingsTree, SettingsTreeNode } from '../utils/settingsTree';
import accountsData from '../../accounts.json';
import taxonomyData from '../../taxonomy.json';

// Define the Orchestrator Task Queue types
type OrchestratorTask = 
    | { type: 'NAVIGATE', targetName: string }
    | { type: 'PROCESS', settings: Array<{id: string, label: string}> }
    | { type: 'BACKTRACK', targetName: string };

let taskQueue: OrchestratorTask[] = [];
let isOrchestrating = false;
let currentPlatformId = '';

let setupOffscreenPromise: Promise<void> | null = null;
let changesMadeSession = 0;
let settingsCheckedSession = 0;


async function setupOffscreenDocument() {
    if (setupOffscreenPromise) {
        return setupOffscreenPromise;
    }

    setupOffscreenPromise = (async () => {
        const existingContexts = await chrome.runtime.getContexts({
            contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT]
        });

        if (existingContexts.length > 0) {
            return;
        }

        // Vite sometimes changes file paths during the build process.
        // We will try multiple common paths to ensure we find the offscreen document.
        const pathsToTry = ['src/offscreen/offscreen.html', 'offscreen.html', '/src/offscreen/offscreen.html'];

        for (const path of pathsToTry) {
            try {
                await chrome.offscreen.createDocument({
                    url: path,
                    reasons: [chrome.offscreen.Reason.WORKERS],
                    justification: 'Run local ONNX semantic matching models securely',
                });
                console.log(`PUPS: Offscreen document created successfully at ${path}`);
                return; // Success! Exit the loop.
            } catch (err: any) {
                if (err.message?.includes('Only a single offscreen document may be created')) return;
                console.warn(`PUPS DEBUG: Failed to create offscreen document at ${path}. Trying next path...`);
            }
        }
        
        console.error("PUPS ERROR: All attempts to create offscreen document failed.");
    })();

    return setupOffscreenPromise;
}

/**
 * Recursively builds the flat linear task queue from the tree structure.
 */
function compileQueueFromTree(node: SettingsTreeNode, queue: OrchestratorTask[]) {
    // If there are settings at this level, process them before digging deeper
    if (node.settings.length > 0) {
        queue.push({ type: 'PROCESS', settings: node.settings });
    }

    for (const [childName, childNode] of Object.entries(node.children)) {
        queue.push({ type: 'NAVIGATE', targetName: childName });
        compileQueueFromTree(childNode, queue);
        queue.push({ type: 'BACKTRACK', targetName: childName });
    }
}

/**
 * Prepares the state machine for a specific platform run.
 */
function initializeOrchestrator(platformId: string) {
    console.log(`PUPS DEBUG [Orchestrator]: Compiling task queue for ${platformId}`);
    
    // 1. Build Taxonomy Label Map
    const taxonomyMap = new Map<string, string>();
    const taxonomy = (taxonomyData as any).unified_privacy_taxonomy;
    Object.values(taxonomy).forEach((category: any) => {
        Object.values(category.subcategories).forEach((subcat: any) => {
            Object.entries(subcat).forEach(([label, data]: [string, any]) => {
                if (data.id) taxonomyMap.set(data.id, label);
            });
        });
    });

    // 2. Fetch Paths
    const config = (accountsData.accounts as any)[platformId].supported_settings;
    const flatSettings: Array<{ id: string; label: string; type: string; path: string[] }> = [];
    
    Object.entries(config).forEach(([id, settingConfig]: [string, any]) => {
        // Fetch full setting object from taxonomy for type information
        let taxonomyType = "Bool"; // default
        let taxonomyLabel = id;
        
        Object.values(taxonomy).forEach((category: any) => {
            Object.values(category.subcategories).forEach((subcat: any) => {
                if (subcat[taxonomyMap.get(id) as string]) {
                     taxonomyType = subcat[taxonomyMap.get(id) as string].type;
                     taxonomyLabel = taxonomyMap.get(id) as string;
                }
            });
        });

        const label = settingConfig.ui_label || taxonomyLabel || id;
        
        if (settingConfig.paths && Array.isArray(settingConfig.paths)) {
            settingConfig.paths.forEach((pathArray: string[]) => {
                flatSettings.push({ id, label, type: taxonomyType, path: pathArray });
            });
        } else if (settingConfig.path) { // Backwards compatibility for single paths
            flatSettings.push({ id, label, type: taxonomyType, path: settingConfig.path });
        }
    });

    // 3. Build Tree & Compile Queue
    const root = buildSettingsTree(flatSettings);
    taskQueue = [];
    compileQueueFromTree(root, taskQueue);
    
    isOrchestrating = true;
    currentPlatformId = platformId;
    changesMadeSession = 0;
    settingsCheckedSession = 0;
    
    console.log(`PUPS DEBUG [Orchestrator]: Compiled queue of ${taskQueue.length} instructions for ${currentPlatformId}.`);
}

// -----------------------------------------
// Global Message Router & Orchestrator API
// -----------------------------------------
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    console.log(`PUPS: Background script received message: ${request.action}`);

    if (request.action === 'START_ORCHESTRATOR') {
        initializeOrchestrator(request.payload.platform);
        
        // Wake up the active tab's content script to ask for its first task
        chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
            if (tabs[0] && tabs[0].id) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'PING_FOR_TASK' }).catch(() => {});
            }
        });
        
        sendResponse({ success: true });
        return false;
    }

    if (request.action === 'GET_CURRENT_TASK') {
        if (!isOrchestrating || taskQueue.length === 0) {
            sendResponse({ task: null });
        } else {
            // Provide the task at the front of the queue, but don't delete it yet
            sendResponse({ task: taskQueue[0] });
        }
        return false; 
    }

    if (request.action === 'TASK_COMPLETE') {
        console.log(`PUPS DEBUG [Orchestrator]: Task complete:`, taskQueue[0]);
        
        if (request.payload) {
            // Catch both 'changes' (from Amazon) and 'changesMade' to prevent 0/0 tracking bugs
            changesMadeSession += request.payload.changes || request.payload.changesMade || 0;
            settingsCheckedSession += request.payload.checked || request.payload.settingsChecked || 0;
        }

        taskQueue.shift(); // Remove the completed task from the queue

        if (taskQueue.length === 0) {
            isOrchestrating = false;
            console.log(`PUPS DEBUG [Orchestrator]: All tasks complete. Ending scan.`);
            // Inform sidepanel
            chrome.runtime.sendMessage({
                action: 'SCAN_COMPLETE',
                payload: { changesMade: changesMadeSession, totalSettings: settingsCheckedSession }
            });
        }
        
        sendResponse({ success: true });
        return false;
    }

    if (request.action === 'TASK_FAILED') {
        console.error(`PUPS ERROR [Orchestrator]: Content script failed task:`, taskQueue[0], request.error);
        // On a major failure (like a menu not existing), we abort the scan to prevent wild clicks.
        // In a future update, we could pop items off the queue until we hit the corresponding BACKTRACK.
        taskQueue = [];
        isOrchestrating = false;
        
        chrome.runtime.sendMessage({
            action: 'SCAN_COMPLETE',
            payload: { changesMade: changesMadeSession, totalSettings: settingsCheckedSession, error: request.error }
        });
        
        sendResponse({ success: true });
        return false;
    }

    // Pass-through routing for semantic matching to the offscreen document
    if (request.action === 'MAP_UI_TEXT' || request.action === 'COMPARE_TEXTS') {
        // CRITICAL FIX: Prevent the background script from infinitely intercepting its own broadcast!
        if (request.target === 'offscreen') {
            return false; 
        }

        (async () => {
            await setupOffscreenDocument();
            request.target = 'offscreen'; // Mark it so we don't catch it again
            chrome.runtime.sendMessage(request, (response) => {
                sendResponse(response);
            });
        })();
        
        return true; 
    }

    // Serve user preferences securely to content scripts
    if (request.action === 'GET_USER_PREFERENCES') {
        chrome.storage.local.get('pups_preferences', (data) => {
            const prefs = data.pups_preferences as { payload: string } | undefined;
            if (prefs && prefs.payload) {
                 sendResponse({ data: JSON.parse(prefs.payload) });
            } else {
                 sendResponse({ data: {} });
            }
        });
        return true;
    }

    return false;
});

setupOffscreenDocument();
console.log("PUPS: Background orchestrator initialized.");