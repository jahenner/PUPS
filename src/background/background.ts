const OFFSCREEN_DOCUMENT_PATH = 'src/offscreen/offscreen.html';

// A lock to prevent multiple offscreen documents from being created simultaneously
let creatingOffscreenDoc: Promise<void> | null = null;

/**
 * Ensures the offscreen document is created and ready to receive messages.
 */
async function setupOffscreenDocument() {
  if (await chrome.offscreen.hasDocument()) {
    return;
  }
  
  if (creatingOffscreenDoc) {
    await creatingOffscreenDoc;
    return;
  }

  creatingOffscreenDoc = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    // The WORKERS reason allows the offscreen document to spawn WebWorkers for ONNX Runtime
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Running background NLP machine learning models to map privacy settings.',
  });

  await creatingOffscreenDoc;
  creatingOffscreenDoc = null;
  console.log("PUPS: Offscreen document created successfully.");
}

/**
 * Routes the text mapping request to the offscreen document where the ML model lives.
 */
async function handleMapUIText(request: any) {
  await setupOffscreenDocument();
  
  // Forward the message to the offscreen document by adding a target flag
  const response = await chrome.runtime.sendMessage({
    ...request,
    target: 'offscreen'
  });
  
  return response;
}

// This listens for messages sent from your Content Scripts running on live websites
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log("PUPS: Background script received message:", request.action || request, "from tab:", sender.tab?.id);
  
  if (request.action === 'MAP_UI_TEXT') {
    // Route to offscreen document and send response back to content script
    handleMapUIText(request).then(sendResponse).catch(error => {
      console.error("PUPS: Offscreen routing failed", error);
      sendResponse({ success: false, error: error.message });
    });

    return true; // Keep message channel open for async response
  }
  
  return false;
});

console.log("PUPS: Background orchestrator initialized.");