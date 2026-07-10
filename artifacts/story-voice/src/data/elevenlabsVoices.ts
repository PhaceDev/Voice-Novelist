export interface ElevenLabsVoiceOption {
  id: string;
  label: string;
  aliases?: string[];
}

export interface UserFishVoiceInput {
  url: string;
  label: string;
}

const USER_FISH_VOICES_STORAGE_KEY = "story-fish-voices";
const FISH_VOICE_ID_RE = /^[a-f0-9]{32}$/i;

export const ELEVENLABS_VOICES: ElevenLabsVoiceOption[] = [
  {
    id: "6ab4c6b0f37f4243a99046478647be94",
    label: "Jade",
    aliases: ["narrator_neutral", "IKne3meq5aSn9XLyUdCD", "https://fish.audio/m/6ab4c6b0f37f4243a99046478647be94"],
  },
  {
    id: "e5dbe6ceee53479c90d930fb2bffc70a",
    label: "John Doe",
    aliases: ["expressive_female", "fish_character_default", "21m00Tcm4TlvDq8ikWAM", "https://fish.audio/m/e5dbe6ceee53479c90d930fb2bffc70a"],
  },
  {
    id: "9d9c98c6f0b0473d90e43cc30c1205d5",
    label: "Geto",
    aliases: ["https://fish.audio/m/9d9c98c6f0b0473d90e43cc30c1205d5"],
  },
  {
    id: "15de564cdb23420c8dc945c9e988ac00",
    label: "Yumeko Jabami",
    aliases: ["https://fish.audio/m/15de564cdb23420c8dc945c9e988ac00"],
  },
  {
    id: "7a18a1851d2649108c48ec9f2c80eb2c",
    label: "Dramatic Character Male",
    aliases: ["https://fish.audio/m/7a18a1851d2649108c48ec9f2c80eb2c"],
  },
  {
    id: "ab6d660ad9744e74a5bbe1edd3910de1",
    label: "White lily cookie",
    aliases: ["https://fish.audio/m/ab6d660ad9744e74a5bbe1edd3910de1"],
  },
  {
    id: "84aadb575ed74e9aa44ba7ab8619d1a1",
    label: "Ada wong",
    aliases: ["https://fish.audio/m/84aadb575ed74e9aa44ba7ab8619d1a1"],
  },
  {
    id: "9dabfe7b1fb54a24bded803a7b1ff5b4",
    label: "Anime boy",
    aliases: ["https://fish.audio/m/9dabfe7b1fb54a24bded803a7b1ff5b4"],
  },
  {
    id: "407e64a8ef084b71855854e032fc125a",
    label: "Ryoba Aishi",
    aliases: ["https://fish.audio/m/407e64a8ef084b71855854e032fc125a"],
  },
  {
    id: "94ec3857f2f64e1491182db665176d2d",
    label: "Garrand",
    aliases: ["https://fish.audio/m/94ec3857f2f64e1491182db665176d2d"],
  },
  {
    id: "7db42665c1b74dc5991f3d5f7428014b",
    label: "Angry Bull",
    aliases: ["https://fish.audio/m/7db42665c1b74dc5991f3d5f7428014b"],
  },
  {
    id: "073c358f3bd54cad836b9064626850e4",
    label: "Uther of Lightbringer",
    aliases: ["https://fish.audio/m/073c358f3bd54cad836b9064626850e4"],
  },
  {
    id: "e67757098a81402e8fd074fb494c6b72",
    label: "Max",
    aliases: ["https://fish.audio/m/e67757098a81402e8fd074fb494c6b72"],
  },
  {
    id: "845d084b54d548bdab0ad81f3e9a9757",
    label: "Dramatic Elder Narrator",
    aliases: ["https://fish.audio/m/845d084b54d548bdab0ad81f3e9a9757"],
  },
  {
    id: "32b86f5c1259470ca15be05636903646",
    label: "Theatrical British Narrator",
    aliases: ["https://fish.audio/m/32b86f5c1259470ca15be05636903646"],
  },
  {
    id: "57654b547c994e8fbbba8476f3567334",
    label: "Rei",
    aliases: ["https://fish.audio/m/57654b547c994e8fbbba8476f3567334"],
  },
  {
    id: "88bd1e6a9d5c4068ad05e8520880b9bc",
    label: "flins",
    aliases: ["https://fish.audio/m/88bd1e6a9d5c4068ad05e8520880b9bc"],
  },
  {
    id: "7be744d4c6bb404ab1e06ee1d8827f98",
    label: "Pain",
    aliases: ["https://fish.audio/m/7be744d4c6bb404ab1e06ee1d8827f98"],
  },
  {
    id: "a71f0b05f92b4b749b477f5b1001c95f",
    label: "Friendly Teen Voice",
    aliases: ["https://fish.audio/m/a71f0b05f92b4b749b477f5b1001c95f"],
  },
  {
    id: "45d4d67397e246beb08b8650f8289a68",
    label: "Dinin",
    aliases: ["https://fish.audio/m/45d4d67397e246beb08b8650f8289a68"],
  },
  {
    id: "d8d51873231146ae9495c276ca908802",
    label: "ThE ULTIMASTE TOVIE",
    aliases: ["https://fish.audio/m/d8d51873231146ae9495c276ca908802"],
  },
  {
    id: "cc0fd4ebc4404aa3800488038a2f6fca",
    label: "Ryuk",
    aliases: ["https://fish.audio/m/cc0fd4ebc4404aa3800488038a2f6fca"],
  },
  {
    id: "0770efda1e4f416898b65bc98661a4bd",
    label: "Itachi",
    aliases: ["https://fish.audio/m/0770efda1e4f416898b65bc98661a4bd"],
  },
  {
    id: "8ce2687fe9d6460ab2b03e56863ab156",
    label: "Howl",
    aliases: ["https://fish.audio/m/8ce2687fe9d6460ab2b03e56863ab156"],
  },
  {
    id: "382d497cd8d14cb4b0f17ba59c435ad7",
    label: "Madara",
    aliases: ["https://fish.audio/m/382d497cd8d14cb4b0f17ba59c435ad7"],
  },
  {
    id: "6376d51d169a4b3389b1d8471a31664e",
    label: "Playful Companion",
    aliases: ["https://fish.audio/m/6376d51d169a4b3389b1d8471a31664e"],
  },
  {
    id: "107bf0464e51429cbb78b00c928cb457",
    label: "Columbina",
    aliases: ["https://fish.audio/m/107bf0464e51429cbb78b00c928cb457"],
  },
  {
    id: "4cc0afccfc984584b7d67babe0b5ddaa",
    label: "Korekiyo shinguji",
    aliases: ["https://fish.audio/m/4cc0afccfc984584b7d67babe0b5ddaa"],
  },
  {
    id: "7ccb359748a048a38ae964fe05107602",
    label: "Melodic Male Voice",
    aliases: ["https://fish.audio/m/7ccb359748a048a38ae964fe05107602"],
  },
  {
    id: "03f25e5dc27b4c61bed25fab317c0a07",
    label: "Dramatic Storyteller",
    aliases: ["https://fish.audio/m/03f25e5dc27b4c61bed25fab317c0a07"],
  },
  {
    id: "d8284bccf41f4b8885305e43414286cf",
    label: "Boisterous Old Man",
    aliases: ["https://fish.audio/m/d8284bccf41f4b8885305e43414286cf"],
  },
  {
    id: "0271eb00552c40f6bbb1f9575ded861d",
    label: "Echidna",
    aliases: ["https://fish.audio/m/0271eb00552c40f6bbb1f9575ded861d"],
  },
  {
    id: "3b727fefc303425e8587ecd983260456",
    label: "Playful Dramatic Speaker",
    aliases: ["https://fish.audio/m/3b727fefc303425e8587ecd983260456"],
  },
  {
    id: "0d8eb7e79a5a4480bfccc5220967697a",
    label: "Dazai <3",
    aliases: ["https://fish.audio/m/0d8eb7e79a5a4480bfccc5220967697a"],
  },
  {
    id: "aad06b7f787441bdae7751eeba26567b",
    label: "Haunted Echo Voice",
    aliases: ["https://fish.audio/m/aad06b7f787441bdae7751eeba26567b"],
  },
  {
    id: "afa62f2c31d441978fdae2f083c2953b",
    label: "Mera",
    aliases: ["https://fish.audio/m/afa62f2c31d441978fdae2f083c2953b"],
  },
  {
    id: "a2c0b658bf7b4320b4fc3abf57d74a84",
    label: "Clear Conversational Female",
    aliases: ["https://fish.audio/m/a2c0b658bf7b4320b4fc3abf57d74a84"],
  },
  {
    id: "449c5ffce36845dea4d4d92fde051d8e",
    label: "Turbo Okarun",
    aliases: ["https://fish.audio/m/449c5ffce36845dea4d4d92fde051d8e"],
  },
  {
    id: "e88b928af5c24695b37d7d371f32b78b",
    label: "Pomni!!",
    aliases: ["https://fish.audio/m/e88b928af5c24695b37d7d371f32b78b"],
  },
  {
    id: "0f11dcf83d2e4779a27d46743ab7b8e7",
    label: "Xyqoosubw",
    aliases: ["https://fish.audio/m/0f11dcf83d2e4779a27d46743ab7b8e7"],
  },
  {
    id: "1fa7f806a1244f27ad64c629fa3b890c",
    label: "Energetic Female Host",
    aliases: ["https://fish.audio/m/1fa7f806a1244f27ad64c629fa3b890c"],
  },
  {
    id: "f58945c297e742de909d3131d3cf9556",
    label: "Enthusiastic Angler",
    aliases: ["https://fish.audio/m/f58945c297e742de909d3131d3cf9556"],
  },
  {
    id: "25d239f550944f79b5d08ff72d2953fa",
    label: "Mimimimino",
    aliases: ["https://fish.audio/m/25d239f550944f79b5d08ff72d2953fa"],
  },
  {
    id: "e9870582c24c4bf3b269183bcac24159",
    label: "Aya",
    aliases: ["https://fish.audio/m/e9870582c24c4bf3b269183bcac24159"],
  },
  {
    id: "fcea6a489b6c4c2885d63f8ecbd04b30",
    label: "Twilight Velvet (Fixed)",
    aliases: ["https://fish.audio/m/fcea6a489b6c4c2885d63f8ecbd04b30"],
  },
];

const BUILT_IN_FISH_VOICE_IDS = new Set(ELEVENLABS_VOICES.map((voice) => voice.id));

const normalizeVoiceKey = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const extractFishModelId = (value: string): string => {
  const trimmed = value.trim();
  const match = trimmed.match(/\/m\/([a-f0-9]{32})/i);
  if (match) return match[1].toLowerCase();

  const modelMatch = trimmed.match(/(?:modelid|reference_id|voice(?:_id)?)[=:\/\s]+([a-f0-9]{32})/i);
  if (modelMatch) return modelMatch[1].toLowerCase();

  if (FISH_VOICE_ID_RE.test(trimmed)) return trimmed.toLowerCase();

  return trimmed;
};

const parseStoredUserFishVoices = (): ElevenLabsVoiceOption[] => {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(USER_FISH_VOICES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ id?: string; label?: string; aliases?: string[] }>;
    if (!Array.isArray(parsed)) return [];

    const voices: ElevenLabsVoiceOption[] = [];
    for (const voice of parsed) {
      const id = extractFishModelId(typeof voice.id === "string" ? voice.id : "");
      const label = typeof voice.label === "string" ? voice.label.trim() : "";
      if (!FISH_VOICE_ID_RE.test(id) || !label) continue;
      const aliases = Array.isArray(voice.aliases)
        ? voice.aliases.filter((item) => typeof item === "string")
        : [];
      voices.push({ id, label, aliases });
    }

    return voices;
  } catch {
    return [];
  }
};

const persistUserFishVoices = (voices: ElevenLabsVoiceOption[]): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(USER_FISH_VOICES_STORAGE_KEY, JSON.stringify(voices));
  window.dispatchEvent(new Event("fish-voices-updated"));
};

export const getFishVoices = (): ElevenLabsVoiceOption[] => {
  const merged: ElevenLabsVoiceOption[] = [...ELEVENLABS_VOICES];
  const seen = new Set(ELEVENLABS_VOICES.map((voice) => voice.id));

  for (const voice of parseStoredUserFishVoices()) {
    if (seen.has(voice.id)) continue;
    seen.add(voice.id);
    merged.push(voice);
  }

  return merged;
};

export const addUserFishVoice = ({ url, label }: UserFishVoiceInput): ElevenLabsVoiceOption => {
  const id = extractFishModelId(url);
  const cleanLabel = label.trim();

  if (!FISH_VOICE_ID_RE.test(id)) {
    throw new Error("Could not find a valid Fish voice ID in that URL.");
  }

  if (!cleanLabel) {
    throw new Error("Voice name is required.");
  }

  const existing = parseStoredUserFishVoices();
  const existingIndex = existing.findIndex((voice) => voice.id === id);
  const nextVoice: ElevenLabsVoiceOption = {
    id,
    label: cleanLabel,
    aliases: [url.trim()],
  };

  if (existingIndex >= 0) {
    existing[existingIndex] = {
      ...existing[existingIndex],
      label: cleanLabel,
      aliases: Array.from(new Set([...(existing[existingIndex].aliases ?? []), url.trim()])),
    };
    persistUserFishVoices(existing);
    return existing[existingIndex];
  }

  const next = [nextVoice, ...existing];
  persistUserFishVoices(next);
  return nextVoice;
};

export const removeUserFishVoice = (voiceId: string): void => {
  const id = extractFishModelId(voiceId);
  const next = parseStoredUserFishVoices().filter((voice) => voice.id !== id);
  persistUserFishVoices(next);
};

export const isBuiltInFishVoice = (voiceId: string): boolean =>
  BUILT_IN_FISH_VOICE_IDS.has(extractFishModelId(voiceId));

const buildVoiceKeyMap = (): Map<string, string> => {
  const map = new Map<string, string>();
  for (const voice of getFishVoices()) {
    map.set(normalizeVoiceKey(voice.id), voice.id);
    map.set(normalizeVoiceKey(voice.label), voice.id);

    for (const alias of voice.aliases ?? []) {
      map.set(normalizeVoiceKey(alias), voice.id);
    }
  }
  return map;
};

export const resolveElevenLabsVoiceId = (voiceId: string): string | undefined => {
  const extracted = extractFishModelId(voiceId ?? "");
  if (FISH_VOICE_ID_RE.test(extracted)) return extracted.toLowerCase();

  const normalized = normalizeVoiceKey(extracted);
  if (!normalized) return undefined;
  return buildVoiceKeyMap().get(normalized);
};

export const isElevenLabsVoice = (voiceId: string): boolean =>
  Boolean(resolveElevenLabsVoiceId(voiceId));

export const getElevenLabsVoiceLabel = (voiceId: string): string | undefined =>
  getFishVoices().find((voice) => voice.id === resolveElevenLabsVoiceId(voiceId))?.label;