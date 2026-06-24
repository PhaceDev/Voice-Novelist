import { TextBlock } from "@/hooks/use-story-store";

const ATTRIBUTION_VERBS = [
  "said", "replied", "whispered", "shouted", "cried", "exclaimed",
  "muttered", "growled", "hissed", "snapped", "yelled", "asked",
  "answered", "declared", "announced", "called", "added", "continued",
  "laughed", "gasped", "murmured", "roared", "spoke", "stated",
  "warned", "pleaded", "begged", "demanded", "ordered", "sneered",
  "mocked", "taunted", "breathed", "snarled", "jeered", "chuckled",
  "sighed", "stammered", "faltered", "interjected", "interrupted",
  "echoed", "rasped", "barked", "purred", "drawled", "spat",
];

export interface DialogueDetection {
  blockId: string;
  blockPreview: string;
  isDialogue: boolean;
  detectedSpeaker: string | null;
  confidence: "high" | "medium" | "low";
}

export interface DetectionResult {
  detections: DialogueDetection[];
  speakerGroups: Map<string, string[]>;
  unassignedDialogueBlockIds: string[];
  totalDialogueBlocks: number;
}

const STOP_WORDS = new Set([
  "the", "he", "she", "they", "it", "we", "i", "you", "a", "an",
  "this", "that", "then", "but", "and", "or", "so", "if", "as",
  "at", "in", "on", "of", "to", "his", "her", "their", "my", "your",
]);

function isLikelySpeakerName(word: string): boolean {
  if (!word || word.length < 2) return false;
  if (STOP_WORDS.has(word.toLowerCase())) return false;
  if (!/^[A-Z]/.test(word)) return false;
  return true;
}

function extractSpeaker(text: string): { speaker: string | null; confidence: "high" | "medium" | "low" } {
  const verbPat = ATTRIBUTION_VERBS.join("|");

  // Pattern 1: "dialogue," said Speaker  OR  "dialogue." Speaker said/replied/etc.
  // Quote comes first, then verb, then capitalized name
  const afterQuoteRx = new RegExp(
    `["\u201c\u2018][^"\u201d\u2019]{2,}["\u201d\u2019][,.]?\\s*(?:${verbPat})\\s+([A-Z][a-zA-Z'-]+(?:\\s+[A-Z][a-zA-Z'-]+)?)`,
    "i"
  );

  // Pattern 2: Speaker said "dialogue" — name before verb before quote
  const beforeQuoteRx = new RegExp(
    `(?:^|\\n)([A-Z][a-zA-Z'-]+(?:\\s+[A-Z][a-zA-Z'-]+)?)\\s+(?:${verbPat})\\s*[,:]?\\s*["\u201c\u2018]`,
    "im"
  );

  // Pattern 3: Speaker: "dialogue" — screenplay/script style
  const colonRx = /(?:^|\n)([A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)?)\s*:\s*["\u201c\u2018]/im;

  // Pattern 4: "dialogue," the Speaker said — with article before name
  const withArticleRx = new RegExp(
    `["\u201c\u2018][^"\u201d\u2019]{2,}["\u201d\u2019][,.]?\\s*(?:the|a)?\\s*([A-Z][a-zA-Z'-]+(?:\\s+[A-Z][a-zA-Z'-]+)?)\\s+(?:${verbPat})`,
    "i"
  );

  let match = text.match(afterQuoteRx);
  if (match && isLikelySpeakerName(match[1].split(" ")[0])) {
    return { speaker: match[1].trim(), confidence: "high" };
  }

  match = text.match(beforeQuoteRx);
  if (match && isLikelySpeakerName(match[1].split(" ")[0])) {
    return { speaker: match[1].trim(), confidence: "high" };
  }

  match = text.match(colonRx);
  if (match && isLikelySpeakerName(match[1].split(" ")[0])) {
    return { speaker: match[1].trim(), confidence: "medium" };
  }

  match = text.match(withArticleRx);
  if (match && isLikelySpeakerName(match[1].split(" ")[0])) {
    return { speaker: match[1].trim(), confidence: "medium" };
  }

  return { speaker: null, confidence: "low" };
}

function isDialogueBlock(text: string): boolean {
  const trimmed = text.trim();
  // Contains quoted content (straight or curly quotes)
  const hasQuotes = /["\u201c\u2018].{3,}["\u201d\u2019]/.test(trimmed);
  // Em-dash lead (common in French/Spanish style fiction)
  const hasEmDash = trimmed.startsWith("\u2014") || trimmed.startsWith("\u2013");
  return hasQuotes || hasEmDash;
}

export function detectDialogue(blocks: TextBlock[]): DetectionResult {
  const detections: DialogueDetection[] = [];
  const speakerGroups = new Map<string, string[]>();
  const unassignedDialogueBlockIds: string[] = [];
  let totalDialogueBlocks = 0;

  for (const block of blocks) {
    const dialogue = isDialogueBlock(block.text);

    if (!dialogue) {
      detections.push({
        blockId: block.id,
        blockPreview: block.text.slice(0, 120),
        isDialogue: false,
        detectedSpeaker: null,
        confidence: "low",
      });
      continue;
    }

    totalDialogueBlocks++;
    const { speaker, confidence } = extractSpeaker(block.text);

    detections.push({
      blockId: block.id,
      blockPreview: block.text.slice(0, 140) + (block.text.length > 140 ? "\u2026" : ""),
      isDialogue: true,
      detectedSpeaker: speaker,
      confidence,
    });

    if (speaker) {
      if (!speakerGroups.has(speaker)) {
        speakerGroups.set(speaker, []);
      }
      speakerGroups.get(speaker)!.push(block.id);
    } else {
      unassignedDialogueBlockIds.push(block.id);
    }
  }

  return { detections, speakerGroups, unassignedDialogueBlockIds, totalDialogueBlocks };
}
