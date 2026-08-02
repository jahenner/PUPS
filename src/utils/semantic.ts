const THRESHOLD = 0.45; 

interface SemanticCandidate<T> {
    text: string;
    data: T;
}

/**
 * A generic, modular helper to evaluate an array of text candidates against 
 * the target setting. It handles the fast-path exact match and the ML fallback.
 */
async function evaluateCandidates<T>(
    candidates: SemanticCandidate<T>[],
    settingId: string,
    labelText: string
): Promise<{ bestCandidate: SemanticCandidate<T> | null, highestConfidence: number }> {
    let bestCandidate: SemanticCandidate<T> | null = null;
    let highestConfidence = -1;

    for (const candidate of candidates) {
        // Fast-path exact text match
        if (candidate.text.toLowerCase().includes(labelText.toLowerCase())) {
            console.log(`PUPS DEBUG [Semantic]: Fast-path exact text match found for "${labelText}"!`);
            highestConfidence = 1.0;
            bestCandidate = candidate;
            break; 
        }

        console.log(`PUPS DEBUG [Semantic]: Evaluating via ML: "${candidate.text.substring(0, 50).replace(/\n/g, ' ')}..."`);
        try {
            const response = await chrome.runtime.sendMessage({ 
                action: 'MAP_UI_TEXT', 
                text: candidate.text, 
                targetSettingId: settingId 
            });

            if (response && response.success && response.match && response.match.confidence > highestConfidence) {
                highestConfidence = response.match.confidence;
                bestCandidate = candidate;
            }
        } catch (error) {
            console.error(`PUPS ERROR [Semantic]: Extension messaging failed for ${settingId}.`, error);
        }
    }
    
    return { bestCandidate, highestConfidence };
}

type TogglePayload = { btn: HTMLElement; type: 'switch' | 'turn_on' | 'turn_off' | 'checkbox' | 'radio' | 'amazon_radio' | 'amazon_custom' };

/**
 * Dynamically climbs the DOM tree to find the nearest structural wrapper that 
 * contains meaningful descriptive text for the NLP engine to evaluate.
 */
function getSemanticContainer(element: HTMLElement, minTextLength: number = 80, maxDepth: number = 6): HTMLElement {
    let container: HTMLElement | null = element.parentElement;
    for (let i = 0; i < maxDepth; i++) {
        if (!container?.parentElement) break;
        const text = container.innerText?.trim() || '';
        // Stop climbing once we capture enough descriptive context
        if (text.length >= minTextLength) {
            return container;
        }
        container = container.parentElement;
    }
    // Fallback to the highest node found if threshold wasn't met
    return container || element;
}

/**
 * Asynchronously searches a specific panel for a toggle switch or checkbox.
 */
export async function getToggleDataSemantic(panel: HTMLElement, settingId: string, labelText: string): Promise<{ state: boolean | null, container: HTMLElement | null, toggleBtn?: HTMLElement }> {
    console.log(`PUPS DEBUG [Semantic]: Initiating search for target: "${labelText}" (ID: ${settingId})`);
    
    const candidateRows: SemanticCandidate<TogglePayload>[] = [];
    
    // 1. Gather all standard ARIA switches
    const switches = Array.from(panel.querySelectorAll('button[role="switch"]'));
    for (const sw of switches) {
        const container = getSemanticContainer(sw as HTMLElement);
        if (container && container.innerText) {
            candidateRows.push({ text: container.innerText.trim(), data: { btn: sw as HTMLElement, type: 'switch' } });
        }
    }

    // 2. Gather Checkboxes & Radio Buttons (Classic web forms)
    const inputs = Array.from(panel.querySelectorAll('input[type="checkbox"], input[type="radio"]'));
    for (const input of inputs) {
        const container = getSemanticContainer(input as HTMLElement);
        if (container && container.innerText) {
            candidateRows.push({ 
                text: container.innerText.trim(), 
                data: { btn: input as HTMLElement, type: input.getAttribute('type') as 'checkbox' | 'radio' }
            });
        }
    }

    // 3. Gather fallback text buttons (like Location's "Turn on")
    const buttons = Array.from(panel.querySelectorAll('button'));
    for (const btn of buttons) {
        const btnText = btn.textContent?.trim().toLowerCase();
        if (btnText === 'turn on' || btnText === 'turn off') {
            const container = getSemanticContainer(btn as HTMLElement);
            if (container && container.innerText) {
                candidateRows.push({ text: container.innerText.trim(), data: { btn: btn as HTMLElement, type: btnText === 'turn on' ? 'turn_on' : 'turn_off' } });
            }
        }
    }

    // 4. Gather Custom Amazon Modal Radios (Fake FontAwesome Inputs)
    const amazonChoices = Array.from(panel.querySelectorAll('.myad-modal-choice'));
    for (const choice of amazonChoices) {
        const textEl = choice.querySelector('.myad-modal-choice-text');
        if (textEl && textEl.textContent) {
            candidateRows.push({ text: textEl.textContent.trim(), data: { btn: choice as HTMLElement, type: 'amazon_radio' } });
        }
    }
    const customToggles = Array.from(panel.querySelectorAll('div[class*="ToggleSwitch-module_container"]'));
    for (const toggle of customToggles) {
        const container = toggle.closest('[class*="DeviceSettings-module_setting"]') as HTMLElement || toggle.parentElement;
        if (container && container.innerText) {
            candidateRows.push({
                text: container.innerText.trim(),
                data: { btn: toggle as HTMLElement, type: 'amazon_custom' }
            });
        }
    }

    if (candidateRows.length === 0) {
        console.log(`PUPS DEBUG [Semantic]: No toggles or fallback buttons found in this panel.`);
        return { state: null, container: null };
    }

    // EXTREME DEBUGGING: Print out exactly what the ML engine is about to evaluate
    console.log(`PUPS DEBUG [Semantic]: Extracted ${candidateRows.length} candidates. Text previews:`, candidateRows.map(c => `[${c.data.type}] ` + c.text.substring(0, 50).replace(/\n/g, ' ')));

    // 5. Evaluate via shared ML modular loop
    const { bestCandidate, highestConfidence } = await evaluateCandidates(candidateRows, settingId, labelText);

    // 6. Evaluate the best match
    
    if (bestCandidate && highestConfidence >= THRESHOLD) {
        console.log(`PUPS DEBUG [Semantic]: Match Found! Confidence: ${(highestConfidence * 100).toFixed(1)}% for text:\n"${bestCandidate.text.substring(0, 80)}..."`);
        
        let state: boolean | null = null;
        let toggleBtn = bestCandidate.data.btn;

        if (bestCandidate.data.type === 'switch') {
            state = bestCandidate.data.btn.getAttribute('aria-checked') === 'true';
        } else if (bestCandidate.data.type === 'checkbox') {
            state = (bestCandidate.data.btn as HTMLInputElement).checked;
        } else if (bestCandidate.data.type === 'radio') {
            const rb = bestCandidate.data.btn as HTMLInputElement;
            state = rb.checked;
            if (rb.name) {
                const opposite = document.querySelector(`input[name="${rb.name}"]:not(:checked)`) as HTMLElement;
                if (opposite) toggleBtn = opposite;
            }
        } else if (bestCandidate.data.type === 'amazon_radio') {
            const icon = bestCandidate.data.btn.querySelector('i.selected');
            state = icon !== null;
            toggleBtn = bestCandidate.data.btn;
        } else if (bestCandidate.data.type === 'amazon_custom') {
            // Amazon's fake toggles usually have an adjacent span with the word "Off" or "On"
            const parentText = bestCandidate.data.btn.parentElement?.innerText?.toLowerCase() || "";
            if (parentText.includes('on') && !parentText.includes('off')) {
                state = true;
            } else if (parentText.includes('off')) {
                state = false;
            }
        } else if (bestCandidate.data.type === 'turn_on') {
            state = false;
        } else if (bestCandidate.data.type === 'turn_off') {
            state = true;
        }
        
        // Dynamically extract the full container again for UI highlighting
        const container = getSemanticContainer(bestCandidate.data.btn);
        
        return { state, container: container, toggleBtn };
    }

    console.log(`PUPS DEBUG [Semantic]: No confident match found for ${settingId}. Highest was ${(highestConfidence * 100).toFixed(1)}%.`);
    return { state: null, container: null };
}

type RankedPayload = { element: HTMLElement; type: 'trigger' | 'inline' };

/**
 * Specifically designed for RankedList settings. Locates the setting container
 * and determines if it uses a modal trigger button or inline options.
 */
export async function getRankedChoiceDataSemantic(panel: HTMLElement, settingId: string, labelText: string): Promise<{ container: HTMLElement | null, triggerBtn: HTMLElement | null, inlineOptions: HTMLElement[] }> {
    console.log(`PUPS DEBUG [Semantic]: Initiating Ranked Choice search for: "${labelText}" (ID: ${settingId})`);
    
    const candidateRows: SemanticCandidate<RankedPayload>[] = [];

    // 1. Gather all buttons that might act as modal triggers
    const buttons = Array.from(panel.querySelectorAll('button, [role="button"], .myad-button-caret'));
    for (const btn of buttons) {
        const container = getSemanticContainer(btn as HTMLElement, 25, 6);
        if (container && container.innerText) {
            candidateRows.push({ text: container.innerText.trim(), data: { element: btn as HTMLElement, type: 'trigger' } });
        }
    }

    // 2. Gather inline Select dropdowns
    const selects = Array.from(panel.querySelectorAll('select'));
    for (const sel of selects) {
         const container = getSemanticContainer(sel as HTMLElement, 25, 6);
         if (container && container.innerText) {
             candidateRows.push({ text: container.innerText.trim(), data: { element: sel as HTMLElement, type: 'inline' } });
         }
    }

    if (candidateRows.length === 0) return { container: null, triggerBtn: null, inlineOptions: [] };

    // 3. Evaluate via shared ML modular loop
    const { bestCandidate, highestConfidence } = await evaluateCandidates(candidateRows, settingId, labelText);

    if (bestCandidate && highestConfidence >= 0.45) {
        console.log(`PUPS DEBUG [Semantic]: Ranked Choice Match! Conf: ${(highestConfidence * 100).toFixed(1)}% for text:\n"${bestCandidate.text.substring(0, 80)}"`);
        
        if (bestCandidate.data.type === 'trigger') {
            return { container: getSemanticContainer(bestCandidate.data.element), triggerBtn: bestCandidate.data.element, inlineOptions: [] };
        } else if (bestCandidate.data.type === 'inline' && bestCandidate.data.element.tagName === 'SELECT') {
            const options = Array.from(bestCandidate.data.element.querySelectorAll('option')) as HTMLElement[];
            return { container: getSemanticContainer(bestCandidate.data.element), triggerBtn: null, inlineOptions: options };
        }
    }

    return { container: null, triggerBtn: null, inlineOptions: [] };
}

export async function warmupMLPipeline() {
    try {
        await chrome.runtime.sendMessage({ action: 'MAP_UI_TEXT', text: "warmup", targetSettingId: "warmup" });
    } catch (e) {}
}