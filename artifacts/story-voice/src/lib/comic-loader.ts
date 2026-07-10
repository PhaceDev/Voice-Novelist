import JSZip from 'jszip';

export interface ComicPageLoader {
  totalPages: number;
  getPage(index: number): Promise<string>;
  getPageBlob(index: number): Promise<Blob>;
  preloadPages(indices: number[]): Promise<void>;
  clearCache(): void;
}

/**
 * Detects if a file is RAR-compressed by checking magic bytes.
 * RAR 4.x and 5.x files start with specific headers.
 */
async function isRarFile(file: File): Promise<boolean> {
  const buffer = await file.slice(0, 7).arrayBuffer();
  const view = new Uint8Array(buffer);
  
  // RAR 4.x signature: 52 61 72 21 1A 07 00 (Rar!\x1A\x07\x00)
  if (view[0] === 0x52 && view[1] === 0x61 && view[2] === 0x72 && view[3] === 0x21) {
    return true;
  }
  
  // RAR 5.x signature: 52 61 72 21 1A 07 01 00 (Rar!\x1A\x07\x01\x00)
  if (view.length >= 8 && 
      view[0] === 0x52 && view[1] === 0x61 && view[2] === 0x72 && 
      view[3] === 0x21 && view[4] === 0x1A && view[5] === 0x07) {
    return true;
  }
  
  return false;
}

/**
 * Creates a lazy-loading comic page loader for CBR/CBZ files.
 * Loads pages on-demand to minimize memory usage for large archives.
 */
export async function createComicLoader(file: File): Promise<ComicPageLoader> {
  try {
    console.log(`[ComicLoader] Starting to load ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
    
    // Check if file is RAR-compressed
    const isRar = await isRarFile(file);
    if (isRar) {
      throw new Error(
        `This CBR file is RAR-compressed, which is not supported in the browser. ` +
        `We only support ZIP-compressed archives. ` +
        `Please convert your CBR file to ZIP format using a tool like 7-Zip or WinRAR, ` +
        `or extract and re-compress as a CBZ file.`
      );
    }
    
    const zip = new JSZip();
    const contents = await zip.loadAsync(file);
    
    console.log(`[ComicLoader] Archive loaded, extracting file list...`);
    
    const fileNames = Object.keys(contents.files).sort();
    console.log(`[ComicLoader] Found ${fileNames.length} files in archive`);
    
    const imageFiles = fileNames.filter(f => f.match(/\.(jpg|jpeg|png|gif|webp)$/i));
    console.log(`[ComicLoader] Found ${imageFiles.length} image files`);
    
    if (imageFiles.length === 0) {
      throw new Error(`No image files found in archive. Supported: JPG, PNG, GIF, WebP`);
    }
    
    const pageCache = new Map<number, string>();

    const loadPageBlob = async (index: number): Promise<Blob> => {
      if (index < 0 || index >= imageFiles.length) {
        throw new Error(`Page index ${index} out of bounds (0-${imageFiles.length - 1})`);
      }

      const fileName = imageFiles[index];
      const entry = contents.files[fileName];
      if (!entry) {
        throw new Error(`Page ${index + 1} could not be found in archive`);
      }

      return entry.async('blob');
    };

    const getPageUrl = async (index: number): Promise<string> => {
      if (index < 0 || index >= imageFiles.length) {
        throw new Error(`Page index ${index} out of bounds (0-${imageFiles.length - 1})`);
      }

      if (pageCache.has(index)) {
        return pageCache.get(index)!;
      }

      console.log(`[ComicLoader] Extracting page ${index + 1}/${imageFiles.length}...`);
      const fileData = await loadPageBlob(index);
      const url = URL.createObjectURL(fileData);
      pageCache.set(index, url);
      console.log(`[ComicLoader] Page ${index + 1} loaded successfully`);
      return url;
    };

    return {
      totalPages: imageFiles.length,
      
      async getPage(index: number): Promise<string> {
        try {
          return await getPageUrl(index);
        } catch (err) {
          console.error(`[ComicLoader] Failed to extract page ${index + 1}:`, err);
          throw new Error(`Failed to load page ${index + 1}: ${err instanceof Error ? err.message : 'Unknown error'}`);
        }
      },

      async getPageBlob(index: number): Promise<Blob> {
        try {
          return await loadPageBlob(index);
        } catch (err) {
          console.error(`[ComicLoader] Failed to extract blob for page ${index + 1}:`, err);
          throw new Error(`Failed to load page ${index + 1}: ${err instanceof Error ? err.message : 'Unknown error'}`);
        }
      },

      async preloadPages(indices: number[]): Promise<void> {
        // Load pages in parallel, but limit concurrency to avoid overwhelming browser
        const CONCURRENT_LOADS = 3;
        const toLoad = indices.filter(i => !pageCache.has(i));
        
        if (toLoad.length === 0) return;
        
        console.log(`[ComicLoader] Preloading ${toLoad.length} pages...`);

        for (let i = 0; i < toLoad.length; i += CONCURRENT_LOADS) {
          const batch = toLoad.slice(i, i + CONCURRENT_LOADS);
          await Promise.all(batch.map((idx) => getPageUrl(idx)));
        }
        
        console.log(`[ComicLoader] Preload complete`);
      },

      clearCache(): void {
        console.log(`[ComicLoader] Clearing ${pageCache.size} cached pages...`);
        // Revoke all object URLs to free memory
        for (const url of pageCache.values()) {
          URL.revokeObjectURL(url);
        }
        pageCache.clear();
      }
    };
  } catch (err) {
    console.error('[ComicLoader] Failed to create loader:', err);
    throw err instanceof Error ? err : new Error(`Failed to read comic file: ${err}`);
  }
}
