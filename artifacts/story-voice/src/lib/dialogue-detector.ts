import type { Character, TextBlock } from "@/hooks/use-story-store";

const ATTRIBUTION_VERBS = [
  "said", "replied", "whispered", "shouted", "cried", "exclaimed",
  "muttered", "growled", "hissed", "snapped", "yelled", "asked",
  "answered", "declared", "announced", "called", "added", "continued",
  "laughed", "gasped", "murmured", "roared", "spoke", "stated",
  "warned", "pleaded", "begged", "demanded", "ordered", "sneered",
  "mocked", "taunted", "breathed", "snarled", "jeered", "chuckled",
  "sighed", "stammered", "faltered", "interjected", "interrupted",
  "echoed", "rasped", "barked", "purred", "drawled", "spat",
  "insisted", "responded", "retorted", "protested", "shot back",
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

export interface AutoAssignmentMatch {
  blockId: string;
  characterId: string;
  speakerName: string;
  score: number;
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

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeName(value: string): string[] {
  return normalizeName(value).split(/[\s'-]+/).filter(Boolean);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getFirstName(value: string): string {
  return tokenizeName(value)[0] ?? "";
}

function scoreNameMatch(speakerName: string, characterName: string): number {
  const speakerFirst = getFirstName(speakerName);
  const characterFirst = getFirstName(characterName);

  if (!speakerFirst || !characterFirst) return 0;
  if (speakerFirst === characterFirst) return 100;

  if (speakerFirst.length >= 3 && characterFirst.length >= 3) {
    if (speakerFirst.startsWith(characterFirst) || characterFirst.startsWith(speakerFirst)) {
      return 80;
    }
  }

  return 0;
}

function findBestCharacterMatch(speakerName: string, characters: Character[]): { character: Character; score: number } | null {
  let best: { character: Character; score: number } | null = null;

  for (const character of characters) {
    const score = scoreNameMatch(speakerName, character.name);
    if (score < 55) continue;
    if (!best || score > best.score) {
      best = { character, score };
    }
  }

  return best;
}

function scoreTextMentionMatch(text: string, character: Character): number {
  const firstName = getFirstName(character.name);
  if (!firstName) return 0;

  let score = 0;
  const firstNameRx = new RegExp(`\\b${escapeRegExp(firstName)}\\b`, "ig");
  const mentions = text.match(firstNameRx)?.length ?? 0;
  if (!mentions) return 0;

  score += Math.min(mentions * 25, 70);

  const verbPat = ATTRIBUTION_VERBS.join("|");
  const attributedBeforeQuote = new RegExp(
    `\\b${escapeRegExp(firstName)}\\b\\s+(?:${verbPat})\\b[^\n]{0,120}["\\u201c\\u2018]`,
    "i"
  ).test(text);
  const attributedAfterQuote = new RegExp(
    `["\\u201d\\u2019][^\n]{0,120}\\b(?:${verbPat})\\b\\s+\\b${escapeRegExp(firstName)}\\b`,
    "i"
  ).test(text);

  if (attributedBeforeQuote || attributedAfterQuote) {
    score += 70;
  }

  const hasDialogueMarkers = /["\u201c\u2018\u2019\u201d]|\b(?:shot back|said|replied|asked|insisted|responded|retorted|announced|whispered|shouted|murmured|exclaimed)\b/i.test(text);
  if (hasDialogueMarkers) {
    score += 20;
  }

  return score;
}

function buildAttributedFirstNameCandidates(text: string): string[] {
  const verbPat = ATTRIBUTION_VERBS.join("|");
  const patterns = [
    new RegExp(`(?:^|[\\n\\.!?]\\s*)([A-Z][a-zA-Z'-]+)\\s+(?:${verbPat})\\b`, "g"),
    new RegExp(`\\b(?:${verbPat})\\b\\s+([A-Z][a-zA-Z'-]+)`, "g"),
    new RegExp(`["\\u201d\\u2019][^\\n]{0,120}\\b(?:${verbPat})\\b\\s+([A-Z][a-zA-Z'-]+)`, "g"),
  ];

  const candidates: string[] = [];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const firstName = getFirstName(match[1] ?? "");
      if (firstName) candidates.push(firstName);
    }
  }

  return candidates;
}

function findAttributedCharacterByFirstName(text: string, characters: Character[]): Character | null {
  const candidates = buildAttributedFirstNameCandidates(text);
  if (!candidates.length) return null;

  // Prioritize the latest attribution in the block so the currently speaking
  // line wins over earlier mentions in the same paragraph.
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const candidate = candidates[i];
    const exact = characters.filter((character) => getFirstName(character.name) === candidate);
    if (exact.length === 1) return exact[0];
  }

  return null;
}

function findBestCharacterMatchInText(text: string, characters: Character[]): { character: Character; score: number } | null {
  let best: { character: Character; score: number } | null = null;

  for (const character of characters) {
    const score = scoreTextMentionMatch(text, character);
    if (score < 55) continue;
    if (!best || score > best.score) {
      best = { character, score };
    }
  }

  return best;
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
  const verbPat = ATTRIBUTION_VERBS.join("|");
  const hasAttributedName = new RegExp(
    `(?:^|[\n\.!?]\s*)([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)\s+(?:${verbPat})\\b`,
    "i"
  ).test(trimmed) || new RegExp(
    `(?:${verbPat})\s+([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)`,
    "i"
  ).test(trimmed);

  return hasQuotes || hasEmDash || hasAttributedName;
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

export function buildAutoCharacterAssignments(blocks: TextBlock[], characters: Character[]): AutoAssignmentMatch[] {
  if (!blocks.length || !characters.length) return [];

  const detection = detectDialogue(blocks);
  const assignments: AutoAssignmentMatch[] = [];
  const seenBlocks = new Set<string>();

  for (const [speakerName, blockIds] of detection.speakerGroups.entries()) {
    const match = findBestCharacterMatch(speakerName, characters);
    if (!match) continue;

    for (const blockId of blockIds) {
      if (seenBlocks.has(blockId)) continue;
      seenBlocks.add(blockId);
      assignments.push({
        blockId,
        characterId: match.character.id,
        speakerName,
        score: match.score,
      });
    }
  }

  for (const block of blocks) {
    if (seenBlocks.has(block.id)) continue;
    if (detection.detections.find((item) => item.blockId === block.id)?.isDialogue !== true) continue;

    const attributedCharacter = findAttributedCharacterByFirstName(block.text, characters);
    if (attributedCharacter) {
      seenBlocks.add(block.id);
      assignments.push({
        blockId: block.id,
        characterId: attributedCharacter.id,
        speakerName: attributedCharacter.name,
        score: 140,
      });
      continue;
    }

    const match = findBestCharacterMatchInText(block.text, characters);
    if (!match) continue;

    seenBlocks.add(block.id);
    assignments.push({
      blockId: block.id,
      characterId: match.character.id,
      speakerName: match.character.name,
      score: match.score,
    });
  }

  return assignments;
}
