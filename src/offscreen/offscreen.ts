import taxonomyData from '../../taxonomy.json';
// @ts-ignore - Suppresses missing type declaration errors for Vite compilation
import { pipeline, env, cos_sim, PipelineType } from '@huggingface/transformers';

// --- OFFSCREEN ENVIRONMENT FIXES ---
env.allowLocalModels = false;
env.useBrowserCache = true;

// Force ONNX to fetch the WASM backend from our LOCAL bundled directory 
// instead of a remote CDN to satisfy Manifest V3 CSP restrictions.
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('wasm/');
  
  // CRITICAL FIXES FOR CHROME EXTENSIONS & VITE:
  // Disable multi-threading to prevent ONNX from trying to spawn Web Workers
  // using Blob URLs or dynamic module imports, which violate strict CSP rules
  // and cause the "v is not a function" bundler error.
  env.backends.onnx.wasm.numThreads = 1;
  
  // Disable the proxy to force execution securely on the current offscreen thread
  env.backends.onnx.wasm.proxy = false;
}

// Flatten our deeply nested taxonomy into a simple 1D array
interface FlatTaxonomyItem {
  id: string;
  category: string;
  settingName: string;
  description: string;
  embedding?: number[];
}

const flatTaxonomy: FlatTaxonomyItem[] = [];
const taxonomy = (taxonomyData as any).unified_privacy_taxonomy;

Object.entries(taxonomy).forEach(([catKey, catData]: [string, any]) => {
  Object.entries(catData.subcategories).forEach(([_subCatKey, settings]: [string, any]) => {
    Object.entries(settings).forEach(([settingName, settingData]: [string, any]) => {
      flatTaxonomy.push({
        id: settingData.id,
        category: catKey,
        settingName: settingName,
        description: settingData.description
      });
    });
  });
});

// Singleton pipeline loader
class PipelineSingleton {
  static task: PipelineType = 'feature-extraction';
  static model = 'Xenova/all-MiniLM-L6-v2';
  static instance: any = null;

  static async getInstance() {
    if (this.instance === null) {
      console.log("PUPS Offscreen: Initializing AI Model Pipeline...");
      this.instance = await pipeline(this.task, this.model);
    }
    return this.instance;
  }
}

let taxonomyEmbeddingsReady = false;

async function precalculateTaxonomyEmbeddings() {
  try {
    const extractor = await PipelineSingleton.getInstance();
    
    console.log(`PUPS Offscreen: Pre-calculating taxonomy vectors for ${flatTaxonomy.length} items...`);
    const start = performance.now();

    for (let item of flatTaxonomy) {
      const textToEmbed = `${item.settingName}: ${item.description}`;
      const output = await extractor(textToEmbed, { pooling: 'mean', normalize: true });
      item.embedding = Array.from(output.data) as number[];
    }
    
    const end = performance.now();
    taxonomyEmbeddingsReady = true;
    console.log(`PUPS Offscreen: Taxonomy embeddings ready! Took ${(end - start).toFixed(2)}ms`);
    
    // Automatically run the test to verify the ML pipeline works
    await runSelfTest();
  } catch (error) {
    console.error("PUPS Offscreen: Failed to pre-calculate embeddings", error);
  }
}

async function runSelfTest() {
  console.log("PUPS Offscreen: Running pipeline self-test...");
  
  // The exact text block scraped from ChatGPT earlier
  const sampleUIText = "Location\nTurn on\nWhen enabled, your location helps ChatGPT provide more relevant information, like local recommendations, news, and weather. Learn more";
  const targetId = "allow_general_location_access";

  const result = await findBestMatchForUIText(sampleUIText, targetId);
  
  if (result) {
    console.log(`PUPS Offscreen: Self-test complete! Match Confidence for '${targetId}': ${(result.confidence * 100).toFixed(2)}%`);
  } else {
    console.warn("PUPS Offscreen: Self-test failed to return a result.");
  }
}

// Kick off calculations as soon as the hidden document loads
precalculateTaxonomyEmbeddings();

async function findBestMatchForUIText(uiText: string, targetSettingId: string): Promise<{ id: string, confidence: number } | null> {
  if (!taxonomyEmbeddingsReady) {
    console.warn("PUPS Offscreen: Embeddings not ready yet, rejecting request.");
    return null;
  }

  console.log(`PUPS Offscreen: -----------------------------------------`);
  console.log(`PUPS Offscreen: Evaluating Target ID: [${targetSettingId}]`);
  console.log(`PUPS Offscreen: Input Text: "${uiText.substring(0, 60).replace(/\n/g, ' ')}..."`);

  try {
    const extractor = await PipelineSingleton.getInstance();
    
    const start = performance.now();
    const output = await extractor(uiText, { pooling: 'mean', normalize: true });
    const uiEmbedding = Array.from(output.data) as number[];
    const end = performance.now();

    console.log(`PUPS Offscreen: Vector generation took ${(end - start).toFixed(2)}ms`);

    const targetItem = flatTaxonomy.find(item => item.id === targetSettingId);
    if (!targetItem || !targetItem.embedding) {
      console.warn(`PUPS Offscreen: Target ID [${targetSettingId}] not found in taxonomy or missing embedding!`);
      return null;
    }

    const similarity = cos_sim(uiEmbedding, targetItem.embedding);
    console.log(`PUPS Offscreen: Computed Similarity Score: ${(similarity * 100).toFixed(2)}%`);
    console.log(`PUPS Offscreen: -----------------------------------------`);
    
    return { id: targetItem.id, confidence: similarity };
  } catch (error) {
    console.error("PUPS Offscreen: Error during semantic mapping", error);
    return null;
  }
}

// Listen for routed messages from the background script
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.target === 'offscreen' && request.action === 'MAP_UI_TEXT') {
    
    // Explicitly handle the warmup ping so we don't try to mathematically map the word "warmup"
    if (request.text === 'warmup') {
      console.log("PUPS Offscreen: Received warmup ping. Engine is active.");
      sendResponse({ success: true, match: null, isWarmup: true });
      return true;
    }

    findBestMatchForUIText(request.text, request.targetSettingId).then(match => {
      sendResponse({ success: true, match: match });
    }).catch(error => {
      console.error("PUPS Offscreen: Inference pipeline threw an error:", error);
      sendResponse({ success: false, error: error.message });
    });

    return true; // Keep channel open for async response
  }

  if (request.action === 'COMPARE_TEXTS') {
        (async () => {
            try {
                // FIX: Use our existing Pipeline Singleton instead of the undefined initializeModel()
                const model = await PipelineSingleton.getInstance();
                
                // Embed both strings on the fly
                const output1 = await model(request.text1, { pooling: 'mean', normalize: true });
                const output2 = await model(request.text2, { pooling: 'mean', normalize: true });
                
                // FIX: Use Array.from(output.data) to safely convert the raw Float32Array to a standard JS Array
                const tensor1 = Array.from(output1.data) as number[];
                const tensor2 = Array.from(output2.data) as number[];
                
                // Calculate Semantic Similarity
                const score = cos_sim(tensor1, tensor2);
                console.log(`PUPS Offscreen: Compared "${request.text1}" vs "${request.text2}" -> Score: ${score}`);
                
                sendResponse({ success: true, confidence: score });
            } catch (error) {
                console.error("PUPS Offscreen Error during COMPARE_TEXTS:", error);
                sendResponse({ success: false, confidence: 0 });
            }
        })();
        return true; 
    }
    
  return false;
});