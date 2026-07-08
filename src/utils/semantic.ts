/**
 * Asynchronously searches a specific panel for a toggle switch. It first attempts 
 * a fast-path exact text match. If that fails, it extracts the text around ALL 
 * buttons and uses the background NLP model to find the best semantic match.
 */
const THRESHOLD = 0.45;

export async function getToggleDataSemantic(panel: HTMLElement, settingId: string, labelText: string): Promise<{ state: boolean | null, container: HTMLElement | null, toggleBtn?: HTMLElement }> {
    console.log(`PUPS DEBUG: Searching for target: "${labelText}" (${settingId}) inside panel.`);
    
    // We will collect every button/switch and the large text block surrounding it
    const candidateRows: { text: string; btn: HTMLElement; type: 'switch' | 'turn_on' | 'turn_off' }[] = [];
    
    // 1. Gather all standard ARIA switches
    const switches = Array.from(panel.querySelectorAll('button[role="switch"]'));
    for (const sw of switches) {
        let container = sw.parentElement;
        // Traverse up exactly 2 levels to get the row wrapper, avoiding grabbing the whole panel
        for (let i = 0; i < 2; i++) { if (container?.parentElement) container = container.parentElement; }
        if (container && container.innerText) {
            candidateRows.push({ text: container.innerText.trim(), btn: sw as HTMLElement, type: 'switch' });
        }
    }

    // 2. Gather fallback text buttons (like Location's "Turn on")
    const buttons = Array.from(panel.querySelectorAll('button'));
    for (const btn of buttons) {
        const btnText = btn.textContent?.trim().toLowerCase();
        if (btnText === 'turn on' || btnText === 'turn off') {
            let container = btn.parentElement;
            // Traverse up exactly 2 levels to get the row wrapper, avoiding grabbing the whole panel
            for (let i = 0; i < 2; i++) { if (container?.parentElement) container = container.parentElement; }
            if (container && container.innerText) {
                candidateRows.push({ text: container.innerText.trim(), btn: btn as HTMLElement, type: btnText === 'turn on' ? 'turn_on' : 'turn_off' });
            }
        }
    }

    if (candidateRows.length === 0) {
        console.log(`PUPS DEBUG: No toggles or fallback buttons found in this panel.`);
        return { state: null, container: null };
    }

    console.log(`PUPS DEBUG: Found ${candidateRows.length} candidate UI blocks to evaluate for ${settingId}.`);

    // 3. Evaluate candidates: Fast-Path String Match -> Fallback Semantic AI Score
    let bestCandidate = null;
    let highestConfidence = -1;

    for (const candidate of candidateRows) {
        // FAST-PATH: If the text contains our expected label, skip the heavy ML math!
        if (candidate.text.toLowerCase().includes(labelText.toLowerCase())) {
            console.log(`PUPS DEBUG: Fast-path exact text match found for "${labelText}"!`);
            highestConfidence = 1.0;
            bestCandidate = candidate;
            break; // We found an exact match, no need to process further candidates
        }

        // SEMANTIC FALLBACK: Ask the background NLP model to score the text block
        console.log(`PUPS DEBUG: Evaluating candidate via ML: "${candidate.text.substring(0, 50).replace(/\n/g, ' ')}..."`);
        try {
            const response = await chrome.runtime.sendMessage({ 
                action: 'MAP_UI_TEXT', 
                text: candidate.text, 
                targetSettingId: settingId 
            });
            
            console.log(`PUPS DEBUG: ML Response for ${settingId}:`, response);

            if (response && response.success && response.match && response.match.confidence > highestConfidence) {
                highestConfidence = response.match.confidence;
                bestCandidate = candidate;
            } else if (response && !response.success) {
                console.warn(`PUPS DEBUG: ML Pipeline returned an error:`, response.error);
            }
        } catch (error) {
            console.error(`PUPS DEBUG: Extension messaging failed for ${settingId}. Is the background script running?`, error);
        }
    }

    // 4. Evaluate the best match 
    
    if (bestCandidate && highestConfidence >= THRESHOLD) {
        console.log(`PUPS DEBUG: Match Found! Confidence: ${(highestConfidence * 100).toFixed(1)}% for text:\n"${bestCandidate.text.substring(0, 80)}..."`);
        
        let state: boolean | null = null;
        if (bestCandidate.type === 'switch') {
            state = bestCandidate.btn.getAttribute('aria-checked') === 'true';
        } else if (bestCandidate.type === 'turn_on') {
            state = false;
        } else if (bestCandidate.type === 'turn_off') {
            state = true;
        }
        
        let container = bestCandidate.btn.parentElement;
        for (let i = 0; i < 2; i++) { if (container?.parentElement) container = container.parentElement; }
        
        return { state, container: container as HTMLElement, toggleBtn: bestCandidate.btn };
    }

    console.log(`PUPS DEBUG: No confident match found for ${settingId}. Highest was ${(highestConfidence * 100).toFixed(1)}%.`);
    return { state: null, container: null };
}


/**
 * Sends a dummy ping to the background script immediately when the page loads.
 * This forces the Offscreen Document to spin up and pre-load the ML model.
 */
export async function warmupMLPipeline() {
    console.log("PUPS: Sending warm-up ping to initialize AI Model in the background...");
    try {
        const response = await chrome.runtime.sendMessage({ 
            action: 'MAP_UI_TEXT', 
            text: "warmup", 
            targetSettingId: "warmup" 
        });
        console.log("PUPS DEBUG: Warm-up ping response:", response);
    } catch (e) {
        console.error("PUPS DEBUG: Warm-up ping failed (is the background orchestrator running?):", e);
    }
}