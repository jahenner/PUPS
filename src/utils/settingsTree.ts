export interface SettingsTreeNode {
    settings: Array<{ id: string; label: string; type?: string }>;
    children: Record<string, SettingsTreeNode>;
}

/**
 * Builds a traversable tree structure from an array of flat setting paths.
 * This allows automation scripts to group settings by their submenu locations,
 * avoiding redundant clicks and navigation.
 */
export function buildSettingsTree(
    settingsToScan: Array<{ id: string; label: string; type?: string; path: string[] }>
): SettingsTreeNode {
    const root: SettingsTreeNode = { settings: [], children: {} };
    
    for (const s of settingsToScan) {
        let curr = root;
        for (const p of s.path) {
            if (!curr.children[p]) {
                curr.children[p] = { settings: [], children: {} };
            }
            curr = curr.children[p];
        }
        curr.settings.push({ id: s.id, label: s.label, type: s.type });
    }
    
    return root;
}

export interface TreeTraversalCallbacks {
    /** Called when the tree needs to click a top-level sidebar tab (depth 0). */
    onSelectTopLevelTab: (tabName: string) => Promise<void>;
    
    /** Called when the tree needs to dive into a submenu. Must return true if successful. */
    onEnterSubmenu: (submenuName: string) => Promise<boolean>;
    
    /** Called when the tree reaches a node that contains privacy settings to scan. */
    onProcessSettings: (settings: Array<{ id: string; label: string }>) => Promise<void>;
    
    /** Called after finishing a child branch, allowing the script to click a "Back" button. */
    onBacktrack: (submenuName: string, topLevelTabName?: string) => Promise<void>;
}

/**
 * A generic, platform-agnostic asynchronous tree traversal engine.
 * Navigates the settings tree recursively, firing the provided callbacks so the
 * specific content script can handle the actual DOM interactions.
 */
export async function traverseSettingsTree(
    node: SettingsTreeNode,
    depth: number,
    callbacks: TreeTraversalCallbacks,
    topLevelTabName?: string
) {
    // 1. Process any settings located at the current depth level
    if (node.settings.length > 0) {
        await callbacks.onProcessSettings(node.settings);
    }

    // 2. Process child branches (diving deeper into submenus or selecting top-level tabs)
    for (const [childName, childNode] of Object.entries(node.children)) {
        if (depth === 0) {
            // Depth 0 = Top-Level Sidebar Tabs (e.g., Data Controls, Personalization)
            await callbacks.onSelectTopLevelTab(childName);
            
            // Recurse into the tab's contents
            await traverseSettingsTree(childNode, depth + 1, callbacks, childName);
        } else {
            // Depth > 0 = Nested Submenus (e.g., Ads controls, Marketing privacy)
            const entered = await callbacks.onEnterSubmenu(childName);
            
            if (entered) {
                // Dive into the submenu
                await traverseSettingsTree(childNode, depth + 1, callbacks, topLevelTabName);

                // BACKTRACKING: Return to the parent panel to process sibling branches
                await callbacks.onBacktrack(childName, topLevelTabName);
            }
        }
    }
}