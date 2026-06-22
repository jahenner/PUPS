import { test, expect } from '@playwright/test';
import { savePreferences, loadPreferences } from '../src/utils/storage';

test.describe('Storage Utility & Cryptographic Integrity Checks', () => {
  // Create an in-memory database to simulate Chrome's local disk
  let memoryStore: Record<string, any> = {};

  test.beforeAll(() => {
    // Intercept and mock the global `chrome.storage.local` API 
    // so our utility functions can run cleanly in the Node.js test environment.
    global.chrome = {
      storage: {
        local: {
          get: async (key: string) => {
            return { [key]: memoryStore[key] };
          },
          set: async (items: Record<string, any>) => {
            Object.assign(memoryStore, items);
          }
        }
      }
    } as any;
  });

  test.beforeEach(() => {
    // Wipe the simulated hard drive clean before every single test
    memoryStore = {};
  });

  test('should return null when loading preferences for the first time (no data)', async () => {
    const result = await loadPreferences();
    expect(result).toBeNull();
  });

  test('should save preferences and dynamically generate a cryptographic salt', async () => {
    const fakePrefs = { 'Personalize Ads': true };
    await savePreferences(fakePrefs);

    // 1. Verify the salt was generated and saved
    expect(memoryStore['pups_crypto_salt']).toBeDefined();
    expect(memoryStore['pups_crypto_salt'].length).toBeGreaterThan(10);

    // 2. Verify the payload was serialized and saved with a hash
    expect(memoryStore['pups_preferences']).toBeDefined();
    expect(memoryStore['pups_preferences'].payload).toBe(JSON.stringify(fakePrefs));
    expect(memoryStore['pups_preferences'].integrity_hash).toBeDefined();
  });

  test('should successfully load and verify untampered preferences', async () => {
    const fakePrefs = { 
      'Personalize Ads': false, 
      'Visibility of Birthday': ['Private / Only Me', 'Public'] 
    };
    
    // Save it
    await savePreferences(fakePrefs);
    
    // Load it
    const loadedPrefs = await loadPreferences();
    
    // The loaded preferences should perfectly match the input object
    expect(loadedPrefs).toEqual(fakePrefs);
  });

  test('SECURITY: should reject loading preferences if the payload was maliciously tampered with', async () => {
    const fakePrefs = { 'Personalize Ads': false };
    await savePreferences(fakePrefs);

    // MALICIOUS ACTOR SIMULATION: 
    // We simulate a script altering the local storage directly (e.g., turning on Ad Personalization).
    // The attacker modifies the payload but doesn't know the local salt to recalculate the hash.
    const maliciousPayload = JSON.stringify({ 'Personalize Ads': true });
    memoryStore['pups_preferences'].payload = maliciousPayload;

    // The load function should catch the hash mismatch and return null
    const loadedPrefs = await loadPreferences();
    expect(loadedPrefs).toBeNull();
  });
});