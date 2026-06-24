import { createContext, useContext, useEffect, useState, ReactNode, useRef } from "react";

export interface Character {
  id: string;
  name: string;
  voiceProfileId: string;
  color: string;
}

export interface TextBlock {
  id: string;
  text: string;
  sentences: string[];
  characterId?: string; // which character speaks this block
}

export interface ActiveFile {
  name: string;
  type: "text" | "comic";
  text: string;
  pages?: string[]; // object URLs for comic pages
  blocks: TextBlock[];
}

interface StoryStore {
  characters: Character[];
  addCharacter: (char: Omit<Character, "id">) => void;
  removeCharacter: (id: string) => void;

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
}

const StoryContext = createContext<StoryStore | null>(null);

export function StoryProvider({ children }: { children: ReactNode }) {
  const [characters, setCharacters] = useState<Character[]>(() => {
    const saved = localStorage.getItem("story-characters");
    return saved ? JSON.parse(saved) : [];
  });

  const [activeFile, setActiveFile] = useState<ActiveFile | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    localStorage.setItem("story-characters", JSON.stringify(characters));
  }, [characters]);

  const addCharacter = (char: Omit<Character, "id">) => {
    setCharacters((prev) => [...prev, { ...char, id: crypto.randomUUID() }]);
  };

  const removeCharacter = (id: string) => {
    setCharacters((prev) => prev.filter((c) => c.id !== id));
  };

  const updateBlockCharacter = (blockId: string, characterId: string) => {
    if (!activeFile) return;
    setActiveFile({
      ...activeFile,
      blocks: activeFile.blocks.map(b =>
        b.id === blockId ? { ...b, characterId } : b
      ),
    });
  };

  const bulkUpdateBlockCharacters = (updates: { blockId: string; characterId: string }[]) => {
    if (!activeFile) return;
    const updateMap = new Map(updates.map(u => [u.blockId, u.characterId]));
    setActiveFile({
      ...activeFile,
      blocks: activeFile.blocks.map(b =>
        updateMap.has(b.id) ? { ...b, characterId: updateMap.get(b.id) } : b
      ),
    });
  };

  const play = () => {
    setIsPlaying(true);
    setIsPaused(false);
  };

  const pause = () => {
    setIsPaused(true);
    setIsPlaying(false); // conceptually it's paused, so we stop active reading loop
    window.speechSynthesis.pause();
  };

  const stop = () => {
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentBlockIndex(0);
    setCurrentSentenceIndex(0);
    window.speechSynthesis.cancel();
  };

  const setCurrentPosition = (blockIdx: number, sentenceIdx: number) => {
    setCurrentBlockIndex(blockIdx);
    setCurrentSentenceIndex(sentenceIdx);
  };

  return (
    <StoryContext.Provider value={{
      characters, addCharacter, removeCharacter,
      activeFile, setActiveFile, updateBlockCharacter, bulkUpdateBlockCharacters,
      isPlaying, isPaused, currentBlockIndex, currentSentenceIndex,
      play, pause, stop, setSpeed, speed, setCurrentPosition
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
