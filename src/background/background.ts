import { pipeline, env, cos_sim, PipelineType } from '@huggingface/transformers';
import taxonomyData from '../../taxonomy.json';

// Configure Transformers.js for the Chrome Extension environment
// We disable local models because extensions can't easily read local files via fs
env.allowLocalModels = false;
// Crucial: Use the browser's Cache API so the model is only downloaded once!
env.useBrowserCache = true;

// We need to flatten our deeply nested taxonomy into a simple 1D array
// so we can easily iterate over it and compare embeddings.
interface FlatTaxonomyItem {
  category: string;
  settingName: string;
  description: string;
  embedding?: number[];
}

const flatTaxonomy: FlatTaxonomyItem[] = [];
const taxonomy = taxonomyData.unified_privacy_taxonomy;

// Parse the JSON into our flat array
Object.entries(taxonomy).forEach(([catKey, catData]) => {
  Object.entries(catData.subcategories).forEach(([_subCatKey, settings]) => {
    Object.entries(settings).forEach(([settingName, settingData]) => {
      flatTaxonomy.push({
        category: catKey,
        settingName: settingName,
        // @ts-ignore - Ignore the strict type check for the imported JSON shape
        description: settingData.description
      });
    });
  });
});

// Manifest V3 Service Workers can be put to sleep by Chrome at any time.
// This Singleton ensures we only initialize the heavy NLP pipeline once per wake cycle.
class PipelineSingleton {
  static task: PipelineType = 'feature-extraction';
  // all-MiniLM-L6-v2 is an incredibly fast, highly accurate 22MB model perfect for sentences
  static model = 'Xenova/all-MiniLM-L6-v2';
  static instance: any = null;

  static async getInstance() {
    if (this.instance === null) {
      console.log("PUPS: Initializing AI Model Pipeline...");
      this.instance = await pipeline(this.task, this.model);
    }
    return this.instance;
  }
}

let taxonomyEmbeddingsReady = false;

/**
 * Calculates the vector embeddings for all of our taxonomy descriptions.
 * We do this once when the worker starts up to save massive amounts of time later.
 */
async function precalculateTaxonomyEmbeddings() {
  try {
    const extractor = await PipelineSingleton.getInstance();
    
    console.log("PUPS: Pre-calculating taxonomy vectors...");
    for (let item of flatTaxonomy) {
      // We pool by 'mean' and normalize to get a standard vector array
      const output = await extractor(item.description, { pooling: 'mean', normalize: true });
      item.embedding = Array.from(output.data) as number[];
    }
    
    taxonomyEmbeddingsReady = true;
    console.log("PUPS: Taxonomy embeddings ready!");
  } catch (error) {
    console.error("PUPS: Failed to pre-calculate embeddings", error);
  }
}

// Kick off the pre-calculation immediately when the service worker wakes up
precalculateTaxonomyEmbeddings();

/**
 * Takes scraped text from the UI, converts it to a vector, and finds the closest
 * matching setting from our PUPS taxonomy using Cosine Similarity.
 */
async function mapUiTextToTaxonomy(uiText: string): Promise<FlatTaxonomyItem | null> {
  if (!taxonomyEmbeddingsReady) {
    console.warn("PUPS: Embeddings not ready yet, waiting...");
    // In a production app, we would await the ready state here
    return null;
  }

  try {
    const extractor = await PipelineSingleton.getInstance();
    
    // Convert the UI text into a mathematical vector
    const output = await extractor(uiText, { pooling: 'mean', normalize: true });
    const uiEmbedding = Array.from(output.data) as number[];

    let bestMatch: FlatTaxonomyItem | null = null;
    let highestSimilarity = -1;

    // Compare the UI vector against every taxonomy vector
    for (let item of flatTaxonomy) {
      if (!item.embedding) continue;
      
      // Calculate Cosine Similarity (1.0 = identical, 0.0 = completely unrelated)
      const similarity = cos_sim(uiEmbedding, item.embedding);
      
      if (similarity > highestSimilarity) {
        highestSimilarity = similarity;
        bestMatch = item;
      }
    }

    // Set a strict confidence threshold. If it's less than 0.65, it's likely a false positive.
    const CONFIDENCE_THRESHOLD = 0.65;
    
    if (highestSimilarity >= CONFIDENCE_THRESHOLD) {
      console.log(`PUPS: Matched "${uiText}" to -> [${bestMatch?.settingName}] (Confidence: ${(highestSimilarity * 100).toFixed(1)}%)`);
      return bestMatch;
    } else {
      console.log(`PUPS: No confident match for "${uiText}". Best was ${(highestSimilarity * 100).toFixed(1)}%`);
      return null;
    }

  } catch (error) {
    console.error("PUPS: Error during semantic mapping", error);
    return null;
  }
}

// This listens for messages sent from your Content Scripts running on live websites
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === 'MAP_UI_TEXT') {
    
    // Because mapping takes time (async), we must return true immediately 
    // to tell Chrome we will send the response asynchronously later.
    mapUiTextToTaxonomy(request.text).then(match => {
      sendResponse({ 
        success: true, 
        match: match ? match.settingName : null 
      });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });

    return true; 
  }
  
  return false;
});