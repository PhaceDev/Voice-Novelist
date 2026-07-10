import * as pdfjsLib from 'pdfjs-dist';
import { ActiveFile } from '@/hooks/use-story-store';
import { createComicLoader } from './comic-loader';
import { createWorker } from 'tesseract.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

export interface ParseFileOptions {
  comicOcrMaxPages?: number;
}

export async function parseFile(
  file: File,
  onProgress?: (message: string, percent: number) => void,
  options?: ParseFileOptions,
): Promise<ActiveFile> {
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
    try {
      onProgress?.('Preparing comic reader...', 10);
      
      // Create a lazy-loading comic page loader
      const comicLoader = await createComicLoader(file);
      
      const maxPages = options?.comicOcrMaxPages;
      if (maxPages && maxPages > 0 && maxPages < comicLoader.totalPages) {
        onProgress?.(`Running OCR on first ${maxPages} pages...`, 35);
      } else {
        onProgress?.('Running OCR on comic pages...', 35);
      }

      const extractedText = await extractComicText(comicLoader, onProgress, maxPages);
      
      // Preload first 5 pages to have content ready immediately
      await comicLoader.preloadPages([0, 1, 2, 3, 4].filter(i => i < comicLoader.totalPages));
      
      onProgress?.('Finalizing...', 95);

      const normalizedText = extractedText.trim();

      return {
        name: file.name,
        type: 'comic',
        text: normalizedText,
        totalPages: comicLoader.totalPages,
        comicLoader,
        pages: undefined, // Use comicLoader for page access
        blocks: normalizedText ? parseTextIntoBlocks(normalizedText) : []
      };
    } catch (err) {
      console.error('[parseFile] Comic loading failed:', err);
      throw new Error(`Comic file error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  throw new Error('Unsupported file format');
}

async function extractComicText(
  comicLoader: Awaited<ReturnType<typeof createComicLoader>>,
  onProgress?: (message: string, percent: number) => void,
  maxPages?: number,
): Promise<string> {
  if (comicLoader.totalPages === 0) return '';

  const pagesToProcess = maxPages && maxPages > 0
    ? Math.min(maxPages, comicLoader.totalPages)
    : comicLoader.totalPages;

  const worker = await createWorker('eng');
  const pageTexts: string[] = [];

  try {
    for (let i = 0; i < pagesToProcess; i++) {
      const percent = 35 + Math.round(((i + 1) / pagesToProcess) * 50);
      onProgress?.(`Extracting text from page ${i + 1}/${pagesToProcess}...`, percent);

      try {
        const pageBlob = await comicLoader.getPageBlob(i);
        const { data } = await worker.recognize(pageBlob);
        const cleaned = cleanOcrText(data?.text ?? '');
        if (cleaned) {
          pageTexts.push(cleaned);
        }
      } catch (pageErr) {
        console.warn(`[parseFile] OCR failed for page ${i + 1}:`, pageErr);
      }
    }
  } finally {
    await worker.terminate();
  }

  return pageTexts.join('\n\n');
}

export function cleanOcrText(text: string): string {
  const source = extractDataSection(text);
  const normalized = source
    .replace(/\r/g, '\n')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return '';

  const rawParagraphs = normalized.split(/\n\s*\n/);
  const cleanedParagraphs: string[] = [];

  for (const rawParagraph of rawParagraphs) {
    const keptLines = rawParagraph
      .split('\n')
      .map((line) => normalizeOcrLine(line))
      .filter((line) => line.length > 0)
      .filter((line) => !isLikelyOcrNoiseLine(line));

    if (keptLines.length === 0) continue;

    const merged = mergeBrokenParagraphLines(keptLines);
    if (!merged) continue;

    const refined = removeLowQualitySentences(merged);
    if (!refined) continue;

    const prev = cleanedParagraphs[cleanedParagraphs.length - 1];
    if (prev && prev.toLowerCase() === refined.toLowerCase()) continue;
    cleanedParagraphs.push(refined);
  }

  return cleanedParagraphs.join('\n\n').trim();
}

function normalizeOcrLine(line: string): string {
  const compact = line
    .replace(/\s+/g, ' ')
    .trim();

  if (!compact) return '';
  if (isInstructionLine(compact)) return '';
  if (/^[^A-Za-z0-9]+$/.test(compact)) return '';

  const tokens = compact
    .split(' ')
    .map((token) => token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'".,!?;:-]+$/g, ''))
    .filter((token) => token.length > 0)
    .filter((token) => !isSuspiciousShortWord(token))
    .filter((token) => !isStandaloneNoiseToken(token))
    .filter((token) => !isLikelyNoiseToken(token));

  const rebuilt = tokens.join(' ').replace(/\s+/g, ' ').trim();
  if (/^[^A-Za-z0-9]+$/.test(rebuilt)) return '';
  return rebuilt;
}

function extractDataSection(text: string): string {
  const start = text.indexOf('[DATA START]');
  const end = text.indexOf('[DATA END]');
  if (start === -1 || end === -1 || end <= start) return text;
  return text.slice(start + '[DATA START]'.length, end);
}

function isInstructionLine(line: string): boolean {
  return /^(act as|process the raw ocr text|output only|data start|data end|paste your messy text here|\/fix)\b/i.test(line);
}

function isStandaloneNoiseToken(token: string): boolean {
  if (token.length !== 1) return false;
  if (/^[IAia]$/.test(token)) return false;
  return /^[A-Za-z]$/.test(token);
}

const COMMON_SHORT_WORDS = new Set([
  'a', 'i', 'an', 'am', 'as', 'at', 'be', 'by', 'do', 'go', 'he', 'if', 'in', 'is',
  'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we',
]);

const COMMON_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'had', 'has',
  'have', 'he', 'her', 'his', 'i', 'in', 'is', 'it', 'its', 'me', 'my', 'not', 'of',
  'on', 'or', 'our', 'she', 'that', 'the', 'their', 'them', 'there', 'they', 'this',
  'to', 'was', 'we', 'were', 'with', 'you', 'your',
]);

const COMMON_OCR_WORDS = new Set([
  'accept', 'accepted', 'after', 'again', 'ahead', 'all', 'already', 'always', 'am', 'and',
  'anger', 'arrogant', 'arrangement', 'artist', 'artists', 'at', 'awe', 'ball', 'based', 'be',
  'begging', 'being', 'blade', 'blow', 'body', 'book', 'brilliant', 'build', 'came', 'can',
  'cavity', 'characters', 'child', 'children', 'claimed', 'claire', 'clayton', 'collection', 'colorful',
  'colorist', 'collaboration', 'comics', 'compilation', 'continent', 'contrary', 'copyright', 'could', 'cover',
  'crafted', 'criminal', 'daughter', 'dead', 'death', 'deadline', 'dear', 'deep', 'delivered', 'despite',
  'did', 'died', 'different', 'dignified', 'do', 'does', 'dogs', 'dug', 'editor', 'editors',
  'elements', 'emotion', 'entirely', 'eve', 'even', 'eventually', 'every', 'everyone', 'eyes', 'face',
  'family', 'fatal', 'father', 'feels', 'fictional', 'fifth', 'finely', 'first', 'floor', 'fonts',
  'forever', 'form', 'found', 'four', 'frame', 'free', 'from', 'front', 'gave', 'get',
  'girl', 'go', 'godly', 'goodbye', 'granted', 'green', 'ground', 'had', 'hang', 'happens',
  'hard', 'hardship', 'has', 'have', 'he', 'hell', 'her', 'heroics', 'him', 'himself',
  'his', 'home', 'honest', 'honorable', 'hope', 'horse', 'house', 'how', 'humbling', 'idea',
  'identified', 'if', 'impact', 'improvised', 'in', 'incidents', 'incredible', 'inspiration', 'instead', 'introduction',
  'issue', 'it', 'its', 'jamie', 'jerry', 'just', 'kara', 'kind', 'king', 'knights',
  'knew', 'kopis', 'krem', 'left', 'letterer', 'liar', 'life', 'line', 'lines', 'little',
  'lodged', 'look', 'love', 'lump', 'lunch', 'made', 'magazine', 'many', 'marketplace', 'material',
  'mat', 'meal', 'meant', 'men', 'missed', 'mist', 'mostly', 'mock', 'morning', 'murder',
  'my', 'myself', 'name', 'narrative', 'nearly', 'new', 'none', 'not', 'now', 'number',
  'of', 'old', 'on', 'one', 'only', 'open', 'or', 'origin', 'original', 'our',
  'out', 'over', 'own', 'page', 'pages', 'panel', 'paper', 'people', 'planet', 'plot',
  'power', 'previous', 'product', 'protests', 'published', 'qualities', 'question', 'read', 'reading', 'real',
  'record', 'red', 'rejected', 'related', 'relief', 'remains', 'removed', 'requesting', 'reserved', 'rescuing',
  'retelling', 'right', 'riding', 'risk', 'rock', 'room', 'said', 'save', 'saved', 'saw',
  'school', 'screwed', 'script', 'series', 'shelter', 'shield', 'should', 'shuster', 'siegel', 'simple',
  'single', 'softy', 'sold', 'so', 'some', 'something', 'soul', 'speaks', 'special', 'stabbed',
  'started', 'stories', 'story', 'strict', 'strife', 'stripped', 'stubborn', 'stupid', 'subject', 'submissions',
  'supergirl', 'sun', 'sword', 'take', 'tears', 'tearing', 'tell', 'testify', 'that', 'the',
  'their', 'there', 'these', 'they', 'thief', 'thing', 'think', 'this', 'those', 'throat',
  'through', 'time', 'title', 'to', 'tongue', 'tom', 'tomorrow', 'took', 'trademarks', 'transcendent',
  'tried', 'truth', 'turn', 'two', 'unique', 'unarmed', 'unsolicited', 'unsheathed', 'until', 'up',
  'upon', 'use', 'very', 'vexed', 'voice', 'war', 'warner', 'was', 'washington', 'we',
  'weapon', 'went', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whole',
  'whose', 'why', 'will', 'winter', 'wish', 'with', 'within', 'woman', 'women', 'wonderous',
  'word', 'words', 'work', 'world', 'worth', 'worthy', 'would', 'write', 'writer', 'writing',
  'written', 'wrong', 'yellow', 'yet', 'you', 'young', 'your'
]);

function isSuspiciousShortWord(token: string): boolean {
  const plain = token.toLowerCase().replace(/[^a-z]/g, '');
  if (!plain) return false;
  if (plain.length > 2) return false;
  return !COMMON_SHORT_WORDS.has(plain);
}

function isLikelyNoiseToken(token: string): boolean {
  if (!token) return true;
  if (/^[\\/|_=~`^*<>()[\]{}]+$/.test(token)) return true;
  if (/^(?:\.|,|:|;|!|\?|[-'])+$/.test(token)) return true;
  if (/^[A-Z]{3,}$/.test(token) && !isKnownWord(token)) return true;

  const compact = token.replace(/[^A-Za-z0-9]/g, '');
  if (!compact) return true;

  const letters = (compact.match(/[A-Za-z]/g) || []).length;
  const digits = (compact.match(/[0-9]/g) || []).length;
  const vowels = (compact.match(/[AEIOUaeiou]/g) || []).length;

  if (digits > 0 && letters === 0 && compact.length <= 4) return true;
  if (letters >= 5 && vowels === 0) return true;
  if (/(.)\1{4,}/.test(compact)) return true;

  const symbolCount = (token.match(/[^A-Za-z0-9'".,!?;:-]/g) || []).length;
  if (symbolCount / token.length > 0.25) return true;

  return false;
}

function isKnownWord(word: string): boolean {
  const normalized = word.toLowerCase().replace(/[^a-z']/g, '');
  if (!normalized) return false;
  return COMMON_STOP_WORDS.has(normalized)
    || COMMON_SHORT_WORDS.has(normalized)
    || COMMON_OCR_WORDS.has(normalized);
}

function isLikelyOcrNoiseLine(line: string): boolean {
  const compact = line.replace(/\s+/g, '');
  if (compact.length === 0) return true;
  if (/^\d{1,4}$/.test(compact)) return true;
  if (/[\\/|_=~`^*]{2,}/.test(line)) return true;

  const letters = (compact.match(/[A-Za-z]/g) || []).length;
  const digits = (compact.match(/[0-9]/g) || []).length;
  const words: string[] = line.match(/[A-Za-z']{2,}/g) ?? [];
  const allWords: string[] = line.match(/[A-Za-z']+/g) ?? [];
  const normalizedWords = allWords.map((word) => word.toLowerCase());
  const lowercaseWords = words.filter((word) => /[a-z]/.test(word)).length;
  const uppercaseWords = allWords.filter((word) => /^[A-Z]{3,}$/.test(word)).length;
  const stopWords = normalizedWords.filter((word) => COMMON_STOP_WORDS.has(word)).length;
  const weirdCaseWords = allWords.filter((word) => /[a-z][A-Z]/.test(word)).length;
  const singleLetters = allWords.filter((word) => word.length === 1 && !/^[IAia]$/.test(word)).length;
  const symbols = (compact.match(/[^A-Za-z0-9'".,!?;:\-]/g) || []).length;
  const wordsWithoutVowels = words.filter((word) => !/[AEIOUaeiou]/.test(word) && word.length >= 5).length;
  const shortWordCount = allWords.filter((word) => word.length <= 3).length;
  const letterRatio = letters / compact.length;
  const symbolRatio = symbols / compact.length;
  const stopWordRatio = allWords.length > 0 ? stopWords / allWords.length : 0;
  const weirdCaseRatio = allWords.length > 0 ? weirdCaseWords / allWords.length : 0;
  const shortWordRatio = allWords.length > 0 ? shortWordCount / allWords.length : 0;
  const hasSentencePunctuation = /[.!?]/.test(line);
  const avgWordLength = allWords.length > 0
    ? allWords.reduce((sum, word) => sum + word.length, 0) / allWords.length
    : 0;

  const looksLikeCreditLine = words.length >= 2
    && words.length <= 10
    && symbolRatio < 0.1
    && line.length <= 80
    && words.every((word) => /^[A-Z][a-z]+$/.test(word) || /^[A-Z]{2,}$/.test(word));

  if (looksLikeCreditLine) return false;

  if (words.length <= 1 && compact.length < 4) return true;
  if (letters <= 1 && digits === 0) return true;
  if (singleLetters >= 2) return true;
  if (allWords.length >= 7 && shortWordRatio > 0.6 && stopWordRatio <= 0.22) return true;
  if (allWords.length >= 8 && shortWordRatio >= 0.55 && stopWordRatio <= 0.22 && !hasSentencePunctuation) return true;
  if (allWords.length >= 8 && shortWordRatio >= 0.5 && weirdCaseWords >= 1 && stopWordRatio <= 0.28) return true;
  if (allWords.length >= 6 && uppercaseWords >= 2 && stopWordRatio < 0.22) return true;
  if (allWords.length >= 8 && uppercaseWords / allWords.length > 0.25) return true;
  if (allWords.length >= 18 && stopWordRatio < 0.08) return true;
  if (allWords.length >= 12 && weirdCaseRatio > 0.22) return true;
  if (allWords.length >= 18 && avgWordLength < 3.25) return true;
  if (words.length <= 2 && compact.length >= 10 && !/[.!?]$/.test(line) && symbolRatio > 0.1) return true;
  if (words.length > 0 && wordsWithoutVowels / words.length > 0.45) return true;
  if (words.length >= 5 && lowercaseWords / words.length < 0.35) return true;
  if (words.length <= 2 && compact.length >= 12 && symbolRatio > 0.2) return true;
  if (compact.length >= 8 && letterRatio < 0.45) return true;
  if (compact.length >= 6 && symbolRatio > 0.35) return true;
  if (!/\s/.test(line) && /(.)\1{4,}/.test(compact)) return true;

  return false;
}

function mergeBrokenParagraphLines(lines: string[]): string {
  if (lines.length === 0) return '';

  let paragraph = lines[0];
  for (let i = 1; i < lines.length; i++) {
    const next = lines[i];
    const prevTrimmed = paragraph.trimEnd();

    if (prevTrimmed.endsWith('-') && /^[a-z]/.test(next)) {
      paragraph = `${prevTrimmed.slice(0, -1)}${next}`;
      continue;
    }

    paragraph = `${prevTrimmed} ${next}`;
  }

  return paragraph
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function removeLowQualitySentences(paragraph: string): string {
  const sentences = paragraph
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const kept = sentences
    .map((sentence) => cleanSentenceFragments(sentence))
    .filter((sentence) => sentence.length > 0)
    .filter((sentence) => !isLikelyNoiseSentence(sentence));
  return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
}

function cleanSentenceFragments(sentence: string): string {
  const fragments = sentence
    .split(/(?<=[,:;])\s+|\s+-\s+|\s+\.{2,}\s+/)
    .map((fragment) => fragment.trim())
    .filter((fragment) => fragment.length > 0);

  const kept = fragments.filter((fragment) => !isLikelyNoiseFragment(fragment));
  return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
}

function isLikelyNoiseFragment(fragment: string): boolean {
  const words: string[] = fragment.match(/[A-Za-z']+/g) ?? [];
  if (words.length === 0) return true;
  if (words.length <= 2) return words.every((word) => !isKnownWord(word));

  const knownWords = words.filter((word) => isKnownWord(word)).length;
  const stopWords = words.filter((word) => COMMON_STOP_WORDS.has(word.toLowerCase())).length;
  const weirdCaseWords = words.filter((word) => /[a-z][A-Z]/.test(word)).length;
  const uppercaseUnknownWords = words.filter((word) => /^[A-Z]{3,}$/.test(word) && !isKnownWord(word)).length;
  const shortWords = words.filter((word) => word.length <= 3).length;

  const knownRatio = knownWords / words.length;
  const stopRatio = stopWords / words.length;
  const shortRatio = shortWords / words.length;
  const weirdCaseRatio = weirdCaseWords / words.length;
  const uppercaseUnknownRatio = uppercaseUnknownWords / words.length;

  if (words.length >= 5 && knownRatio < 0.45) return true;
  if (words.length >= 5 && shortRatio > 0.6 && stopRatio < 0.2) return true;
  if (words.length >= 4 && weirdCaseRatio > 0.2) return true;
  if (words.length >= 4 && uppercaseUnknownRatio > 0.2) return true;

  return false;
}

function isLikelyNoiseSentence(sentence: string): boolean {
  const words: string[] = sentence.match(/[A-Za-z']+/g) ?? [];
  if (words.length === 0) return true;
  if (words.length <= 3) return false;

  const lower = words.map((w) => w.toLowerCase());
  const stopwordCount = lower.filter((w) => COMMON_STOP_WORDS.has(w)).length;
  const uppercaseCount = words.filter((w) => /^[A-Z]{3,}$/.test(w)).length;
  const consonantHeavy = words.filter((w) => w.length >= 5 && !/[AEIOUaeiou]/.test(w)).length;
  const weirdCase = words.filter((w) => /[a-z][A-Z]/.test(w)).length;

  const suspiciousWords = words.filter((w) => {
    if (/^[A-Z]{3,}$/.test(w)) return true;
    if (w.length >= 6 && !/[AEIOUaeiou]/.test(w)) return true;
    if (/[^A-Za-z']/g.test(w)) return true;
    return false;
  }).length;

  const stopRatio = stopwordCount / words.length;
  const suspiciousRatio = suspiciousWords / words.length;
  const upperRatio = uppercaseCount / words.length;
  const weirdCaseRatio = weirdCase / words.length;
  const consonantRatio = consonantHeavy / words.length;

  if (words.length >= 8 && stopRatio < 0.1 && suspiciousRatio > 0.2) return true;
  if (words.length >= 8 && upperRatio > 0.22) return true;
  if (words.length >= 10 && weirdCaseRatio > 0.15) return true;
  if (words.length >= 8 && consonantRatio > 0.35) return true;
  if (words.length >= 14 && stopRatio < 0.08) return true;

  return false;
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
