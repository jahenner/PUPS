/**
 * Robustly simulates a user click. 
 * Modern React/Radix UI apps often listen to pointerdown/mousedown events 
 * for responsiveness instead of standard click events.
 */
export function simulateClick(element: HTMLElement) {
    const events = ['pointerover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
    for (const eventType of events) {
        element.dispatchEvent(new MouseEvent(eventType, {
            bubbles: true,
            cancelable: true,
            view: window,
            buttons: 1
        }));
    }
}

/**
 * Utility to wait for React to render new DOM elements after a click.
 */
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Checks if the PUPS sidepanel is currently open and listening.
 * Uses a ping/pong pattern with the sidepanel script.
 */
export async function isSidepanelOpen(): Promise<boolean> {
    try {
        const response = await chrome.runtime.sendMessage({ action: 'PING_SIDEPANEL' });
        return response === true;
    } catch (e) {
        // sendMessage throws an error if no one is listening on the other end
        return false;
    }
}

/**
 * Visually highlights an element in the DOM to draw the user's attention.
 */
export function highlightElementInUI(element: HTMLElement) {
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Save original styles
    const originalOutline = element.style.outline;
    const originalTransition = element.style.transition;
    const originalBg = element.style.backgroundColor;
    
    // Apply PUPS brand styling (purple glow)
    element.style.transition = 'outline 0.3s ease-in-out, background-color 0.3s ease-in-out';
    element.style.outline = '3px solid #6750A4'; 
    element.style.backgroundColor = 'rgba(103, 80, 164, 0.1)';
    element.style.borderRadius = '8px';

    // Remove the highlight after a few seconds so it doesn't stay permanently
    setTimeout(() => {
        element.style.outline = originalOutline;
        element.style.backgroundColor = originalBg;
        element.style.transition = originalTransition;
    }, 2000);
}