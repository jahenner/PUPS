import { savePreferences } from './storage';

/**
 * Triggers a browser download of the user's current preferences as a JSON file.
 */
export async function exportPreferences(preferences: Record<string, any>): Promise<void> {
  const blob = new Blob([JSON.stringify(preferences, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pups-privacy-settings.json';
  document.body.appendChild(a);
  a.click();
  
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Opens a file picker and imports/overwrites preferences from a JSON file.
 */
export async function importPreferences(): Promise<Record<string, any> | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    
    input.onchange = (e: any) => {
      const file = e.target.files[0];
      if (!file) return resolve(null);
      
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const json = JSON.parse(event.target?.result as string);
          await savePreferences(json);
          resolve(json);
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsText(file);
    };
    
    input.click();
  });
}