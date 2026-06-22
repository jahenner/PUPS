import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';

document.addEventListener('DOMContentLoaded', () => {
  
  const guidedModeBtn = document.getElementById('btn-guided-mode');
  const optionsBtn = document.getElementById('btn-options');


  guidedModeBtn?.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (tab?.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
      }
      
      window.close();
    } catch (error) {
      console.error('Failed to open side panel:', error);
    }
  });

  optionsBtn?.addEventListener('click', () => {
    const selectionsUrl = chrome.runtime.getURL('src/ui/options/options.html');
    
    chrome.tabs.create({ url: selectionsUrl });
    
    window.close();
  });

});