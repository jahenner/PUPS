/**
 * Robustly simulates a user click. 
 * Modern React/Radix UI apps often listen to pointerdown/mousedown events 
 * for responsiveness instead of standard click events.
 */
export function simulateClick(element: HTMLElement) {
    // 1. Gain focus (Many SPAs require the element to be focused before accepting clicks)
    element.focus({ preventScroll: true });

    // 2. Fire Pointer Events (Modern standard for touch/mouse unified events)
    const pointerEvents = ['pointerover', 'pointerenter', 'pointerdown', 'pointerup', 'pointerout', 'pointerleave'];
    for (const type of pointerEvents) {
        element.dispatchEvent(new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            buttons: type === 'pointerdown' ? 1 : 0,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true
        }));
    }

    // 3. Fire legacy Mouse Events (Fallback for older React synthetics)
    const mouseEvents = ['mouseover', 'mouseenter', 'mousedown', 'mouseup', 'mouseout', 'mouseleave', 'click'];
    for (const type of mouseEvents) {
        element.dispatchEvent(new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            buttons: type === 'mousedown' ? 1 : 0,
            detail: type === 'click' ? 1 : 0 // React checks event.detail to ensure it's a real click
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

export function closeGenericModal() {
    const cancelBtn = document.querySelector('.close-x, button[aria-label="Close"], .button-white') as HTMLElement;
    if(cancelBtn && cancelBtn.offsetParent !== null) simulateClick(cancelBtn);
}