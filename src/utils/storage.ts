/**
 * Retrieves the installation-specific salt, or generates a secure random one 
 * if it does not exist yet. This ensures every user has a unique cryptographic salt
 * that is never committed to version control.
 */
async function getOrGenerateSalt(): Promise<string> {
  // Explicitly tell TypeScript the expected shape of the returned storage object
  const data = await chrome.storage.local.get('pups_crypto_salt') as { pups_crypto_salt?: string };
  
  if (data.pups_crypto_salt) {
    return data.pups_crypto_salt;
  }

  // Generate a new 256-bit (32 byte) cryptographically secure random salt
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const newSalt = Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  
  await chrome.storage.local.set({ pups_crypto_salt: newSalt });
  return newSalt;
}

/**
 * Generates a SHA-256 hash for a given string using the native Web Crypto API.
 */
async function generateHash(data: string): Promise<string> {
  const salt = await getOrGenerateSalt();
  const encoder = new TextEncoder();
  
  // Hash the data alongside the user's dynamically generated unique salt
  const dataWithSalt = encoder.encode(data + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataWithSalt);
  
  // Convert ArrayBuffer to hex string
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Serializes, hashes, and stores the user's preference object.
 */
export async function savePreferences(preferences: Record<string, any>): Promise<void> {
  try {
    const payloadString = JSON.stringify(preferences);
    const hash = await generateHash(payloadString);
    
    await chrome.storage.local.set({
      pups_preferences: {
        payload: payloadString,
        integrity_hash: hash
      }
    });
    console.log("PUPS: Preferences securely saved.");
  } catch (error) {
    console.error("PUPS: Failed to save preferences", error);
  }
}

/**
 * Loads and verifies the integrity of the user's saved preferences.
 * Returns null if the data is missing or corrupted.
 */
export async function loadPreferences(): Promise<Record<string, any> | null> {
  try {
    // Explicitly type the expected nested object structure for strict TypeScript checking
    const data = await chrome.storage.local.get('pups_preferences') as { 
      pups_preferences?: { payload: string; integrity_hash: string } 
    };
    
    // If it's the first time the user opens the extension, there is no data
    if (!data.pups_preferences) return null;

    const { payload, integrity_hash } = data.pups_preferences;
    
    // INTEGRITY CHECK: Recalculate the hash of the payload
    const expectedHash = await generateHash(payload);
    
    if (expectedHash !== integrity_hash) {
      console.error("PUPS SECURITY ALERT: Local storage integrity check failed. Data may have been tampered with.");
      // We return null to fallback to safe default states
      return null; 
    }

    return JSON.parse(payload);
  } catch (error) {
    console.error("PUPS: Failed to load preferences", error);
    return null;
  }
}

export interface ActivityLog {
  timestamp: number;
  settingId: string;
  platform: string;
  newState: boolean | string;
}

/**
 * Appends a new automated setting change to the local activity log.
 * Keeps the latest 100 entries to prevent infinite storage growth.
 */
export async function logActivity(settingId: string, platform: string, newState: boolean | string): Promise<void> {
  try {
    const data = await chrome.storage.local.get('pups_activity_logs') as { pups_activity_logs?: ActivityLog[] };
    const logs: ActivityLog[] = data.pups_activity_logs || [];
    
    logs.unshift({ // Add newest to the beginning
      timestamp: Date.now(),
      settingId,
      platform,
      newState
    });
    
    if (logs.length > 100) logs.pop(); // Enforce rolling limit

    await chrome.storage.local.set({ pups_activity_logs: logs });
  } catch (error) {
    console.error("PUPS: Failed to log activity", error);
  }
}

/**
 * Retrieves the user's automated activity history.
 */
export async function getActivityLogs(): Promise<ActivityLog[]> {
  try {
    const data = await chrome.storage.local.get('pups_activity_logs') as { pups_activity_logs?: ActivityLog[] };
    return data.pups_activity_logs || [];
  } catch (error) {
    console.error("PUPS: Failed to get activity logs", error);
    return [];
  }
}

/**
 * Clears the user's automated activity history.
 */
export async function clearActivityLogs(): Promise<void> {
  await chrome.storage.local.remove('pups_activity_logs');
}