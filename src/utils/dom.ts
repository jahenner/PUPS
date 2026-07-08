import { simulateClick, sleep, highlightElementInUI } from './interactive';


/**
 * Extracts the primary label text for a given UI element by traversing up 
 * the DOM tree and finding the nearest container's text content.
 */
export function extractLabelFromElement(element: HTMLElement): string {
    let parent = element.parentElement;
    for (let i = 0; i < 5; i++) {
        if (!parent) break;
        const text = parent.innerText?.trim();
        if (text && text.includes('\n')) return text.split('\n')[0].trim();
        else if (text) return text;
        parent = parent.parentElement;
    }
    return "Unknown Element";
}


/**
 * Helper to find and click a submenu button (like "Marketing privacy") within a panel.
 */
export async function enterSubmenu(panel: HTMLElement, submenuName: string, waitTimeMs: number = 1500): Promise<boolean> {
    const buttons = Array.from(panel.querySelectorAll('button')) as HTMLElement[];
    const targetBtn = buttons.find(btn => extractLabelFromElement(btn).toLowerCase() === submenuName.toLowerCase());
    
    if (targetBtn) {
        console.log(`PUPS DEBUG: Found submenu button "${submenuName}", clicking it...`);
        highlightElementInUI(targetBtn);
        simulateClick(targetBtn);
        await sleep(waitTimeMs); // Wait for submenu to render
        return true;
    }
    console.log(`PUPS DEBUG: Could NOT find submenu button "${submenuName}".`);
    return false;
}