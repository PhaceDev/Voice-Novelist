import { createContext, useContext, useEffect, useState, ReactNode } from "react";

import { VoiceCategory } from "@/data/voiceProfiles";

import { storeVoiceBlob, deleteVoiceBlob } from "@/lib/voice-storage";



export interface Character {

  id: string;

  name: string;

  voiceProfileId: string;

  color: string;

  avatarDataUrl?: string;

  fullImageDataUrl?: string;

}



export interface TextBlock {

  id: string;

  text: string;

  sentences: string[];

  characterId?: string;

}



export interface ActiveFile {

  name: string;

  type: "text" | "comic";

  text: string;

  pages?: string[];

  totalPages?: number;

  comicLoader?: any; // ComicPageLoader instance

  blocks: TextBlock[];

}



export interface ReadingSession {

  id: string;

  fileName: string;

  fileType: "text" | "comic";

  storedText: string | null;

  totalBlocks: number;

  lastBlockIndex: number;

  progressPercent: number;

  blockAssignmentsByIndex: Record<number, string>;

  characterSnapshot: Character[];

  narratorVoiceId: string;

  startedAt: string;

  lastReadAt: string;

}



export interface CustomVoice {

  id: string;

  name: string;

  category: VoiceCategory;

  description: string;

  fileName: string;

  fileType: string;

  duration: number;

  createdAt: string;

}



interface StoryStore {

  characters: Character[];

  addCharacter: (char: Omit<Character, "id">) => void;

  removeCharacter: (id: string) => void;

  updateCharacter: (id: string, updates: Partial<Pick<Character, "voiceProfileId" | "color" | "avatarDataUrl" | "fullImageDataUrl" | "name">>) => void;

  updateCharacterAvatar: (id: string, avatarDataUrl: string, fullImageDataUrl?: string) => void;



  narratorVoiceId: string;

  setNarratorVoice: (id: string) => void;



  activeFile: ActiveFile | null;

  setActiveFile: (file: ActiveFile | null) => void;

  updateBlockCharacter: (blockId: string, characterId: string) => void;

  bulkUpdateBlockCharacters: (updates: { blockId: string; characterId: string }[]) => void;



  isPlaying: boolean;

  isPaused: boolean;

  currentBlockIndex: number;

  currentSentenceIndex: number;



  play: () => void;

  pause: () => void;

  stop: () => void;

  setSpeed: (speed: number) => void;

  speed: number;



  setCurrentPosition: (blockIdx: number, sentenceIdx: number) => void;



  sessions: ReadingSession[];

  saveProgress: () => void;

  resumeSession: (session: ReadingSession) => ActiveFile | null;

  restoreSessionForFile: (file: ActiveFile) => ActiveFile | null;

  deleteSession: (id: string) => void;



  customVoices: CustomVoice[];

  addCustomVoice: (voice: Omit<CustomVoice, "id" | "createdAt"> & { blob: Blob }) => Promise<void>;

  deleteCustomVoice: (id: string) => Promise<void>;

}



const StoryContext = createContext<StoryStore | null>(null);



const MAX_STORED_TEXT_BYTES = 400_000;
const DEFAULT_NARRATOR_VOICE_ID = "narrator_neutral";

function safeSetLocalStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota failures to avoid crashing the app.
  }
}

function toSessionCharacterSnapshot(character: Character): Character {
  return {
    id: character.id,
    name: character.name,
    voiceProfileId: character.voiceProfileId,
    color: character.color,
  };
}

function sanitizeSession(session: ReadingSession): ReadingSession {
  return {
    ...session,
    characterSnapshot: (session.characterSnapshot ?? []).map(toSessionCharacterSnapshot),
  };
}

function normalizeNarratorVoiceId(value: string | null): string {
  const raw = (value ?? "").trim();
  if (!raw) return DEFAULT_NARRATOR_VOICE_ID;

  const fishUrlMatch = raw.match(/\/m\/([a-f0-9]{32})/i);
  return fishUrlMatch ? fishUrlMatch[1] : raw;
}



export function StoryProvider({ children }: { children: ReactNode }) {

  const [characters, setCharacters] = useState<Character[]>(() => {

    try { return JSON.parse(localStorage.getItem("story-characters") ?? "[]"); } catch { return []; }

  });



  const [narratorVoiceId, setNarratorVoiceIdState] = useState<string>(() =>

    normalizeNarratorVoiceId(localStorage.getItem("story-narrator-voice"))

  );



  const [sessions, setSessions] = useState<ReadingSession[]>(() => {

    try {
      const parsed = JSON.parse(localStorage.getItem("story-sessions") ?? "[]") as ReadingSession[];
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeSession);
    } catch {
      return [];
    }

  });



  const [customVoices, setCustomVoices] = useState<CustomVoice[]>(() => {

    try { return JSON.parse(localStorage.getItem("story-custom-voices") ?? "[]"); } catch { return []; }

  });



  const [activeFile, setActiveFileState] = useState<ActiveFile | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);

  const [isPaused, setIsPaused] = useState(false);

  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);

  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);

  const [speed, setSpeed] = useState(1);



  useEffect(() => { safeSetLocalStorage("story-characters", JSON.stringify(characters)); }, [characters]);

  useEffect(() => { safeSetLocalStorage("story-narrator-voice", narratorVoiceId); }, [narratorVoiceId]);

  useEffect(() => {
    const sanitized = sessions.map(sanitizeSession);
    safeSetLocalStorage("story-sessions", JSON.stringify(sanitized));
  }, [sessions]);

  useEffect(() => { safeSetLocalStorage("story-custom-voices", JSON.stringify(customVoices)); }, [customVoices]);



  const addCharacter = (char: Omit<Character, "id">) =>

    setCharacters((prev) => [...prev, { ...char, id: crypto.randomUUID() }]);



  const removeCharacter = (id: string) =>

    setCharacters((prev) => prev.filter((c) => c.id !== id));



  const updateCharacter = (id: string, updates: Partial<Pick<Character, "voiceProfileId" | "color" | "avatarDataUrl" | "fullImageDataUrl" | "name">>) =>

    setCharacters((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));



  const updateCharacterAvatar = (id: string, avatarDataUrl: string, fullImageDataUrl?: string) =>

    setCharacters((prev) => prev.map((c) => (c.id === id ? { ...c, avatarDataUrl, ...(fullImageDataUrl && { fullImageDataUrl }) } : c)));



  const setNarratorVoice = (id: string) => setNarratorVoiceIdState(normalizeNarratorVoiceId(id));



  const setActiveFile = (file: ActiveFile | null) => {

    setActiveFileState(file);

    setIsPlaying(false);

    setIsPaused(false);

    setCurrentBlockIndex(0);

    setCurrentSentenceIndex(0);

    window.speechSynthesis.cancel();

  };



  const updateBlockCharacter = (blockId: string, characterId: string) => {

    if (!activeFile) return;

    setActiveFileState({

      ...activeFile,

      blocks: activeFile.blocks.map((b) => (b.id === blockId ? { ...b, characterId } : b)),

    });

  };



  const bulkUpdateBlockCharacters = (updates: { blockId: string; characterId: string }[]) => {

    if (!activeFile) return;

    const map = new Map(updates.map((u) => [u.blockId, u.characterId]));

    setActiveFileState({

      ...activeFile,

      blocks: activeFile.blocks.map((b) => (map.has(b.id) ? { ...b, characterId: map.get(b.id) } : b)),

    });

  };



  const play = () => { setIsPlaying(true); setIsPaused(false); };

  const pause = () => { setIsPaused(true); setIsPlaying(false); window.speechSynthesis.pause(); };

  const stop = () => {

    setIsPlaying(false); setIsPaused(false);

    setCurrentBlockIndex(0); setCurrentSentenceIndex(0);

    window.speechSynthesis.cancel();

  };

  const setCurrentPosition = (blockIdx: number, sentenceIdx: number) => {

    setCurrentBlockIndex(blockIdx);

    setCurrentSentenceIndex(sentenceIdx);

  };



  const saveProgress = () => {

    if (!activeFile || activeFile.type === "comic") return;

    const byIndex: Record<number, string> = {};

    activeFile.blocks.forEach((b, i) => { if (b.characterId) byIndex[i] = b.characterId; });

    const total = activeFile.blocks.length;

    const textToStore = new Blob([activeFile.text]).size <= MAX_STORED_TEXT_BYTES ? activeFile.text : null;

    setSessions((prev) => {

      const idx = prev.findIndex((s) => s.fileName === activeFile.name);

      const now = new Date().toISOString();

      const entry: ReadingSession = {

        id: idx >= 0 ? prev[idx].id : crypto.randomUUID(),

        fileName: activeFile.name,

        fileType: activeFile.type,

        storedText: textToStore,

        totalBlocks: total,

        lastBlockIndex: currentBlockIndex,

        progressPercent: total > 0 ? Math.round((currentBlockIndex / total) * 100) : 0,

        blockAssignmentsByIndex: byIndex,

        characterSnapshot: characters.map(toSessionCharacterSnapshot),

        narratorVoiceId,

        startedAt: idx >= 0 ? prev[idx].startedAt : now,

        lastReadAt: now,

      };

      if (idx >= 0) { const u = [...prev]; u[idx] = entry; return u; }

      return [entry, ...prev];

    });

  };



  const resumeSession = (session: ReadingSession): ActiveFile | null => {

    if (!session.storedText) return null;



    // ── Parse the stored text back into blocks ──────────────────────────────

    const rawBlocks = session.storedText.split(/\n\s*\n/).filter((b) => b.trim().length > 0);

    const blocks: TextBlock[] = rawBlocks.map((blockText, idx) => {

      const sentences = blockText.match(/[^.!?]+[.!?]+/g) ?? [blockText];

      return {

        id: crypto.randomUUID(),

        text: blockText.trim(),

        sentences: sentences.map((s) => s.trim()).filter((s) => s.length > 0),

        characterId: session.blockAssignmentsByIndex[idx],

      };

    });



    // ── Restore this book's characters in a SINGLE setCharacters call ───────

    // Characters from snapshot that don't exist in the global list are added back.

    // Characters that DO exist keep the user's current version (they may have

    // updated the avatar or voice since this session was saved).

    setCharacters((prev) => {

      const merged = [...prev];

      for (const snap of session.characterSnapshot) {

        if (!merged.find((c) => c.id === snap.id)) {

          merged.push(snap);

        }

      }

      return merged;

    });



    // ── Restore narrator voice for this book ────────────────────────────────

    if (session.narratorVoiceId !== undefined) {

      setNarratorVoiceIdState(session.narratorVoiceId);

      safeSetLocalStorage("story-narrator-voice", session.narratorVoiceId);

    }



    // ── Load the file and jump to saved position ────────────────────────────

    const file: ActiveFile = { name: session.fileName, type: "text", text: session.storedText, blocks };

    setActiveFile(file);

    setTimeout(() => {

      setCurrentBlockIndex(session.lastBlockIndex);

      setCurrentSentenceIndex(0);

    }, 50);

    return file;

  };



  const restoreSessionForFile = (parsedFile: ActiveFile): ActiveFile | null => {

    const session = sessions.find((s) => s.fileName === parsedFile.name);

    if (!session) return null;



    if (session.storedText) {

      // If we have the exact text already stored for this book, reuse it.

      return resumeSession(session);

    }



    // If text was too large to store, restore assignments by position index.

    const blocks = parsedFile.blocks.map((block, idx) => ({

      ...block,

      characterId: session.blockAssignmentsByIndex[idx],

    }));



    setCharacters((prev) => {

      const merged = [...prev];

      for (const snap of session.characterSnapshot) {

        if (!merged.find((c) => c.id === snap.id)) {

          merged.push(snap);

        }

      }

      return merged;

    });



    if (session.narratorVoiceId !== undefined) {

      setNarratorVoiceIdState(session.narratorVoiceId);

      safeSetLocalStorage("story-narrator-voice", session.narratorVoiceId);

    }



    const file: ActiveFile = { ...parsedFile, blocks };

    setActiveFile(file);

    setTimeout(() => {

      setCurrentBlockIndex(session.lastBlockIndex);

      setCurrentSentenceIndex(0);

    }, 50);

    return file;

  };



  const deleteSession = (id: string) => setSessions((prev) => prev.filter((s) => s.id !== id));



  const addCustomVoice = async (voice: Omit<CustomVoice, "id" | "createdAt"> & { blob: Blob }) => {

    const { blob, ...meta } = voice;

    const id = `custom-${crypto.randomUUID()}`;

    await storeVoiceBlob(id, blob);

    setCustomVoices((prev) => [{ ...meta, id, createdAt: new Date().toISOString() }, ...prev]);

  };



  const deleteCustomVoice = async (id: string) => {

    await deleteVoiceBlob(id);

    setCustomVoices((prev) => prev.filter((v) => v.id !== id));

    setCharacters((prev) => prev.map((c) => (c.voiceProfileId === id ? { ...c, voiceProfileId: "" } : c)));

    if (narratorVoiceId === id) setNarratorVoiceIdState("");

  };



  return (

    <StoryContext.Provider value={{

      characters, addCharacter, removeCharacter, updateCharacter, updateCharacterAvatar,

      narratorVoiceId, setNarratorVoice,

      activeFile, setActiveFile, updateBlockCharacter, bulkUpdateBlockCharacters,

      isPlaying, isPaused, currentBlockIndex, currentSentenceIndex,

      play, pause, stop, setSpeed, speed, setCurrentPosition,

      sessions, saveProgress, resumeSession, restoreSessionForFile, deleteSession,

      customVoices, addCustomVoice, deleteCustomVoice,

    }}>

      {children}

    </StoryContext.Provider>

  );

}



export function useStory() {

  const ctx = useContext(StoryContext);

  if (!ctx) throw new Error("useStory must be used within StoryProvider");

  return ctx;

} 

