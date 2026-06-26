let settingsScanned = false;

const monitorSettingsDialog = () => {
    const settingsDialog = document.querySelector('div[role="dialog"]');
    
    if (settingsDialog && !settingsScanned) {
        console.log("PUPS: Settings dialog detected and populated.");
        
        const tabElements = settingsDialog.querySelectorAll('button[role="tab"]');
        const tabs = Array.from(tabElements).map(tab => tab.textContent?.trim() || "Unnamed Tab");
        console.log("PUPS: Extracted tabs:", tabs);
        chrome.runtime.sendMessage('OPEN_AND_DISPLAY_TABS', (response) => {
            console.log("PUPS: Response from background script:", response);
        });
        
        settingsScanned = true;
    } else if (!settingsDialog && settingsScanned) {
        console.log("PUPS: Settings dialog closed. Resetting scan state.");
        settingsScanned = false;
    }
    
    setTimeout(monitorSettingsDialog, 1000);
};

console.log("PUPS: Content script active. Monitoring for settings dialog...");
monitorSettingsDialog();