// import { describe, it, expect, beforeAll, vi } from 'vitest';

// // 1. Mock the Chrome API globally so we can capture the registered listener
// const mockAddListener = vi.fn();
// (global as any).chrome = {
//   runtime: {
//     onMessage: {
//       addListener: mockAddListener
//     }
//   }
// };

// // 2. Mock Hugging Face Transformers
// // We mock this so we don't download a 22MB model every time the tests run
// vi.mock('@huggingface/transformers', () => {
//   // Create a dummy extractor function that returns a fixed fake embedding array
//   const mockExtractor = vi.fn().mockResolvedValue({
//     data: new Float32Array(new Array(384).fill(0.5)) 
//   });
  
//   return {
//     env: { allowLocalModels: true, useBrowserCache: false },
//     pipeline: vi.fn().mockResolvedValue(mockExtractor),
//     // Mock cos_sim to return a high confidence score (0.95) to force a successful match
//     cos_sim: vi.fn().mockReturnValue(0.95),
//   };
// });

// // 3. Mock the taxonomy JSON so we have predictable, isolated test cases
// vi.mock('../taxonomy.json', () => ({
//   default: {
//     unified_privacy_taxonomy: {
//       "test_category": {
//         "subcategories": {
//           "test_subcategory": {
//             "Mocked Privacy Setting": {
//               "description": "A dummy description for testing."
//             }
//           }
//         }
//       }
//     }
//   }
// }));

// describe('PUPS Semantic NLP Background Worker', () => {
//   let messageListener: Function;

//   beforeAll(async () => {
//     // Dynamically import the worker so it executes *after* our global mocks are set up
//     await import('../src/background/background.ts');
    
//     // Capture the listener function that the worker registered
//     messageListener = mockAddListener.mock.calls[0][0];

//     // Wait a brief moment to allow the async precalculateTaxonomyEmbeddings() 
//     // to finish executing and flip taxonomyEmbeddingsReady to true
//     await new Promise(resolve => setTimeout(resolve, 50));
//   });

//   it('should register a message listener on initialization', () => {
//     expect(mockAddListener).toHaveBeenCalledTimes(1);
//     expect(typeof messageListener).toBe('function');
//   });

//   it('should return true for async sendResponse when handling MAP_UI_TEXT', () => {
//     const sendResponse = vi.fn();
//     const request = { action: 'MAP_UI_TEXT', text: 'Test UI string' };
    
//     const isAsync = messageListener(request, {}, sendResponse);
    
//     // Chrome requires returning exactly 'true' to keep the message channel open for async operations
//     expect(isAsync).toBe(true);
//   });

//   it('should map UI text to the correct taxonomy setting and call sendResponse', async () => {
//     const sendResponse = vi.fn();
//     const request = { action: 'MAP_UI_TEXT', text: 'Test UI string' };
    
//     messageListener(request, {}, sendResponse);

//     // Wait for the async mapUiTextToTaxonomy promise chain to resolve
//     await new Promise(resolve => setTimeout(resolve, 10));

//     expect(sendResponse).toHaveBeenCalledWith({
//       success: true,
//       match: 'Mocked Privacy Setting'
//     });
//   });

//   it('should ignore unrelated actions and return false', () => {
//     const sendResponse = vi.fn();
//     const request = { action: 'SOME_OTHER_ACTION' };
    
//     const isAsync = messageListener(request, {}, sendResponse);
    
//     // Should return false and not process the action
//     expect(isAsync).toBe(false);
//     expect(sendResponse).not.toHaveBeenCalled();
//   });
// });