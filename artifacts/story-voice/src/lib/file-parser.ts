import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { ActiveFile } from '@/hooks/use-story-store';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

export async function parseFile(file: File): Promise<ActiveFile> {
  const extension = file.name.split('.').pop()?.toLowerCase();

  if (extension === 'txt') {
    const text = await file.text();
    return {
      name: file.name,
      type: 'text',
      text,
      blocks: parseTextIntoBlocks(text)
    };
  }

  if (extension === 'pdf') {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';
    
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(' ');
      fullText += pageText + '\n\n';
    }

    return {
      name: file.name,
      type: 'text',
      text: fullText,
      blocks: parseTextIntoBlocks(fullText)
    };
  }

  if (extension === 'cbz' || extension === 'cbr') {
    const zip = new JSZip();
    const contents = await zip.loadAsync(file);
    const pages: string[] = [];

    const fileNames = Object.keys(contents.files).sort();
    
    for (const fileName of fileNames) {
      if (fileName.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
        const fileData = await contents.files[fileName].async('blob');
        const url = URL.createObjectURL(fileData);
        pages.push(url);
      }
    }

    return {
      name: file.name,
      type: 'comic',
      text: '',
      pages,
      blocks: []
    };
  }

  throw new Error('Unsupported file format');
}

function parseTextIntoBlocks(text: string) {
  // Split by double newlines or significant whitespace to create paragraphs/blocks
  const rawBlocks = text.split(/\n\s*\n/).filter(b => b.trim().length > 0);
  
  return rawBlocks.map(blockText => {
    // Split block into sentences, keeping the punctuation
    const sentences = blockText.match(/[^.!?]+[.!?]+/g) || [blockText];
    return {
      id: crypto.randomUUID(),
      text: blockText.trim(),
      sentences: sentences.map(s => s.trim()).filter(s => s.length > 0)
    };
  });
}
