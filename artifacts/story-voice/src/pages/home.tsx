import { useStory, ActiveFile } from "@/hooks/use-story-store";
import { Button } from "@/components/ui/button";
import {
  Upload, Play, Square, Pause, Sparkles,
  Mic, BookOpen, SkipBack, SkipForward, Music2, Trash2, Volume2, ImagePlus,
} from "lucide-react";
import { useRef, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { cleanOcrText, parseFile } from "@/lib/file-parser";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { isElevenLabsVoice, resolveElevenLabsVoiceId } from "@/data/elevenlabsVoices";
import { deleteVoiceBlob, getVoiceObjectURL, revokeVoiceObjectURL, storeVoiceBlob } from "@/lib/voice-storage";
import { buildAutoCharacterAssignments } from "@/lib/dialogue-detector";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import AutoDetectPanel from "@/components/auto-detect-panel";
import { LazyComicPage } from "@/components/lazy-comic-page";

// ── Quoted-segment parser ─────────────────────────────────────────────────────
interface TextSegment {
  text: string;
  isQuoted: boolean;
}

const NARRATOR_BLOCK_ID = "__narrator__";

function parseQuotedSegments(raw: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const re = /[\u201C\u201E"]([\s\S]*?)[\u201D\u201F"]/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(raw)) !== null) {
    if (m.index > lastIdx) {
      const non = raw.slice(lastIdx, m.index).trim();
      if (non) segments.push({ text: non, isQuoted: false });
    }
    const inner = m[1].trim();
    if (inner) segments.push({ text: inner, isQuoted: true });
    lastIdx = m.index + m[0].length;
  }

  if (lastIdx < raw.length) {
    const rem = raw.slice(lastIdx).trim();
    if (rem) segments.push({ text: rem, isQuoted: false });
  }

  if (segments.length === 0) segments.push({ text: raw.trim(), isQuoted: false });

  return segments.filter((s) => s.text.length > 0);
}

function getBlockSegments(blockText: string): TextSegment[] {
  return parseQuotedSegments(blockText);
}

function buildBlocksFromText(text: string): ActiveFile["blocks"] {
  const normalized = text.trim();
  if (!normalized) return [];

  const rawBlocks = normalized.split(/\n\s*\n/).filter((block) => block.trim().length > 0);
  return rawBlocks.map((blockText) => {
    const sentences = blockText.match(/[^.!?]+[.!?]+/g) || [blockText];
    return {
      id: crypto.randomUUID(),
      text: blockText.trim(),
      sentences: sentences.map((segment) => segment.trim()).filter((segment) => segment.length > 0),
    };
  });
}

interface ChapterInfo {
  id: string;
  title: string;
  startBlock: number;
  endBlock: number;
}

interface ChapterMusicTrack {
  blobId: string;
  fileName: string;
  fileType: string;
}

interface ChapterPageBackground {
  blockTrigger: number;
  imageSrc: string;
  blobId?: string;
  fileName?: string;
  fileType?: string;
}

const MUSIC_ACCEPT = "audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm";
const CHAPTER_REGEX = /^(chapter|ch\.?|book|part|prologue|epilogue)\b[\s:\-]*(\d+|[ivxlcdm]+)?/i;
const READER_BACKGROUND_URL = "/twins%20book%20bg1.png";
const CHAPTER_MUSIC_FADE_IN_MS = 1500;
const DEFAULT_EQ = { low: 0, mid: 0, high: 0 };
const VOICE_EQ_STORAGE_KEY = "story-voice-eq";
const EQ_PRESETS: Record<string, { low: number; mid: number; high: number }> = {
  "Narration Warmth": { low: 4, mid: 1, high: -2 },
  "Bright Dialog": { low: -2, mid: 2, high: 4 },
  "Dark Villain": { low: 5, mid: -3, high: -4 },
};

function normalizeChapterTitle(input: string) {
  return input.replace(/\s+/g, " ").replace(/[\-_=]{2,}/g, "-").trim();
}

function buildChapters(blocks: ActiveFile["blocks"]): ChapterInfo[] {
  if (!blocks.length) {
    return [{ id: "chapter-0", title: "Chapter 1", startBlock: 0, endBlock: 0 }];
  }

  const starts: Array<{ startBlock: number; title: string }> = [];
  blocks.forEach((block, idx) => {
    const firstLine = block.text.split("\n")[0]?.trim() ?? "";
    if (!firstLine) return;
    if (CHAPTER_REGEX.test(firstLine)) {
      starts.push({ startBlock: idx, title: normalizeChapterTitle(firstLine) });
    }
  });

  if (starts.length === 0 || starts[0].startBlock !== 0) {
    starts.unshift({ startBlock: 0, title: "Chapter 1" });
  }

  return starts.map((start, idx) => {
    const endBlock = idx + 1 < starts.length ? starts[idx + 1].startBlock - 1 : blocks.length - 1;
    return {
      id: `chapter-${idx}-${start.startBlock}`,
      title: start.title,
      startBlock: start.startBlock,
      endBlock: Math.max(start.startBlock, endBlock),
    };
  });
}

function getChapterForBlock(chapters: ChapterInfo[], blockIndex: number): ChapterInfo | null {
  if (!chapters.length) return null;
  return chapters.find((chapter) => blockIndex >= chapter.startBlock && blockIndex <= chapter.endBlock) ?? chapters[chapters.length - 1];
}

function chapterMusicStorageKey(fileName: string) {
  return `story-chapter-music:${fileName}`;
}

function chapterPageBackgroundStorageKey(fileName: string) {
  return `story-chapter-page-backgrounds:${fileName}`;
}

function normalizeImageSrc(src: string) {
  if (!src) return "";
  if (src.startsWith("blob:")) return src;
  if (src.startsWith("/")) return src;
  return `/${src}`;
}

async function deleteStoredBlobAndUrl(id: string) {
  await deleteVoiceBlob(id).catch(() => {});
  revokeVoiceObjectURL(id);
}

export default function Home() {
  const {
    activeFile, setActiveFile, restoreSessionForFile, updateBlockCharacter, bulkUpdateBlockCharacters,
    characters, customVoices, narratorVoiceId,
    isPlaying, isPaused, play, pause, stop,
    currentBlockIndex, currentSentenceIndex, setCurrentPosition,
    speed, setSpeed, saveProgress,
  } = useStory();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const chapterImageInputRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const backgroundAudioRef = useRef<HTMLAudioElement | null>(null);
  const backgroundFadeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backgroundSyncTokenRef = useRef(0);
  const activeBackgroundBlobIdRef = useRef<string | null>(null);
  const [detectPanelOpen, setDetectPanelOpen] = useState(false);
  const [trackVolumes, setTrackVolumes] = useState<Record<string, number>>({ narrator: 1 });
  const [voiceEq, setVoiceEq] = useState<Record<string, { low: number; mid: number; high: number }>>(() => {
    try {
      const raw = localStorage.getItem(VOICE_EQ_STORAGE_KEY);
      if (!raw) return { narrator: { ...DEFAULT_EQ } };
      const parsed = JSON.parse(raw) as Record<string, { low?: number; mid?: number; high?: number }>;
      if (!parsed || typeof parsed !== "object") return { narrator: { ...DEFAULT_EQ } };

      const normalized: Record<string, { low: number; mid: number; high: number }> = {};
      for (const [speakerId, eq] of Object.entries(parsed)) {
        if (!eq || typeof eq !== "object") continue;
        normalized[speakerId] = {
          low: Number.isFinite(eq.low) ? Math.max(-12, Math.min(12, Number(eq.low))) : 0,
          mid: Number.isFinite(eq.mid) ? Math.max(-12, Math.min(12, Number(eq.mid))) : 0,
          high: Number.isFinite(eq.high) ? Math.max(-12, Math.min(12, Number(eq.high))) : 0,
        };
      }

      if (!normalized.narrator) normalized.narrator = { ...DEFAULT_EQ };
      return normalized;
    } catch {
      return { narrator: { ...DEFAULT_EQ } };
    }
  });
  const [selectedTrackParticipantId, setSelectedTrackParticipantId] = useState<string>("narrator");
  const [mixerViewMode, setMixerViewMode] = useState<"single" | "all">("single");
  const [chapterMusicById, setChapterMusicById] = useState<Record<string, ChapterMusicTrack>>({});
  const [chapterPageBackgroundsById, setChapterPageBackgroundsById] = useState<Record<string, ChapterPageBackground[]>>({});
  const [chapterMusicVolume, setChapterMusicVolume] = useState<number>(() => {
    const raw = localStorage.getItem("story-chapter-music-volume");
    const parsed = raw ? Number(raw) : 0.35;
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.35;
  });
  const [selectedChapterId, setSelectedChapterId] = useState<string>("");
  const [chapterBackgroundTriggerInput, setChapterBackgroundTriggerInput] = useState<string>("1");
  const [chapterBackgroundUploadTrigger, setChapterBackgroundUploadTrigger] = useState<number>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [loadingPercent, setLoadingPercent] = useState(0);
  const [limitComicOcr, setLimitComicOcr] = useState(true);
  const [comicOcrPageLimit, setComicOcrPageLimit] = useState(20);
  const [ocrPreviewOpen, setOcrPreviewOpen] = useState(false);
  const [ocrOriginalText, setOcrOriginalText] = useState('');
  const [ocrDraftText, setOcrDraftText] = useState('');
  const preloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingReadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackTokenRef = useRef(0);
  const backgroundTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backgroundTransitionTokenRef = useRef(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioEqNodesRef = useRef<WeakMap<HTMLAudioElement, { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode }>>(new WeakMap());
  const [readerBackgroundFront, setReaderBackgroundFront] = useState<string>(READER_BACKGROUND_URL);
  const [readerBackgroundBack, setReaderBackgroundBack] = useState<string | null>(null);
  const [isReaderBackgroundCrossfading, setIsReaderBackgroundCrossfading] = useState(false);
  const [readerBackgroundSourceKey, setReaderBackgroundSourceKey] = useState<string>("__default__");

  const chapters = useMemo(() => buildChapters(activeFile?.blocks ?? []), [activeFile?.blocks]);
  const autoAssignmentMetaByBlockId = useMemo(() => {
    if (!activeFile || activeFile.type !== "text") return new Map<string, { characterId: string; score: number }>();

    const assignments = buildAutoCharacterAssignments(activeFile.blocks, characters);
    return new Map(assignments.map((item) => [item.blockId, { characterId: item.characterId, score: item.score }]));
  }, [activeFile, characters]);
  const currentChapter = useMemo(
    () => getChapterForBlock(chapters, currentBlockIndex),
    [chapters, currentBlockIndex],
  );
  const selectedChapterIdSafe = selectedChapterId || currentChapter?.id || chapters[0]?.id || "";
  const selectedChapter = chapters.find((chapter) => chapter.id === selectedChapterIdSafe) ?? null;
  const selectedChapterTrack = selectedChapter ? chapterMusicById[selectedChapter.id] : undefined;
  const selectedChapterBlockCount = selectedChapter ? (selectedChapter.endBlock - selectedChapter.startBlock + 1) : 1;
  const selectedChapterBackgrounds = selectedChapter ? (chapterPageBackgroundsById[selectedChapter.id] ?? []) : [];
  const selectedChapterBackgroundsSorted = useMemo(
    () => selectedChapterBackgrounds.slice().sort((a, b) => a.blockTrigger - b.blockTrigger),
    [selectedChapterBackgrounds],
  );
  const selectedChapterStartBackground = selectedChapterBackgroundsSorted
    .find((entry) => entry.blockTrigger <= 1) ?? selectedChapterBackgrounds[0];
  const activeChapterBackgroundEntry = useMemo(() => {
    if (!currentChapter) return null;
    const chapterBackgrounds = chapterPageBackgroundsById[currentChapter.id] ?? [];
    if (!chapterBackgrounds.length) return null;

    const chapterRelativeBlock = Math.max(1, currentBlockIndex - currentChapter.startBlock + 1);
    const sorted = chapterBackgrounds.slice().sort((a, b) => a.blockTrigger - b.blockTrigger);
    let selected: ChapterPageBackground | null = null;

    for (const entry of sorted) {
      if (entry.blockTrigger <= chapterRelativeBlock) {
        selected = entry;
      } else {
        break;
      }
    }

    return selected ?? sorted[0] ?? null;
  }, [chapterPageBackgroundsById, currentChapter, currentBlockIndex]);

  const handlePreloadPages = (indices: number[]) => {
    if (!activeFile?.comicLoader) return;
    
    // Debounce preloading to avoid excessive concurrent loads
    if (preloadTimerRef.current) clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = setTimeout(() => {
      activeFile.comicLoader.preloadPages(indices).catch((err: any) => {
        console.error('Failed to preload pages:', err);
      });
    }, 100);
  };

  const getSpeakerId = (block: ActiveFile["blocks"][number]) =>
    !block.characterId || block.characterId === NARRATOR_BLOCK_ID ? "narrator" : block.characterId;

  const trackParticipants = useMemo(() => {
    if (!activeFile || (activeFile.type === "comic" && !activeFile.text)) {
      return [{ id: "narrator", label: "Narrator", color: "#94a3b8" }];
    }

    const order = Array.from(new Set(["narrator", ...activeFile.blocks.map((block) => getSpeakerId(block))]));
    return order.map((speakerId) => {
      const character = characters.find((c) => c.id === speakerId);
      return {
        id: speakerId,
        label: speakerId === "narrator" ? "Narrator" : character?.name ?? "Character",
        color: speakerId === "narrator" ? "#94a3b8" : character?.color ?? "#8b5cf6",
      };
    });
  }, [activeFile, characters]);

  const selectedTrackParticipant = useMemo(
    () => trackParticipants.find((participant) => participant.id === selectedTrackParticipantId) ?? trackParticipants[0],
    [trackParticipants, selectedTrackParticipantId],
  );

  useEffect(() => {
    if (!activeFile || (activeFile.type === "comic" && !activeFile.text)) return;

    setTrackVolumes((prev) => {
      const next = { ...prev };
      const speakerIds = new Set(["narrator", ...activeFile.blocks.map((block) => getSpeakerId(block))]);
      let changed = false;
      speakerIds.forEach((id) => {
        if (!(id in next)) {
          next[id] = 1;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [activeFile]);

  useEffect(() => {
    if (!activeFile || (activeFile.type === "comic" && !activeFile.text)) return;

    setVoiceEq((prev) => {
      const next = { ...prev };
      const speakerIds = new Set(["narrator", ...activeFile.blocks.map((block) => getSpeakerId(block))]);
      let changed = false;
      speakerIds.forEach((id) => {
        if (!(id in next)) {
          next[id] = { ...DEFAULT_EQ };
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [activeFile]);

  useEffect(() => {
    if (!trackParticipants.length) return;
    if (!trackParticipants.some((participant) => participant.id === selectedTrackParticipantId)) {
      setSelectedTrackParticipantId(trackParticipants[0].id);
    }
  }, [trackParticipants, selectedTrackParticipantId]);

  const getTrackVolume = (block: ActiveFile["blocks"][number]) => trackVolumes[getSpeakerId(block)] ?? 1;
  const getSpeakerEq = (speakerId: string) => voiceEq[speakerId] ?? DEFAULT_EQ;
  const setEqBand = (speakerId: string, band: "low" | "mid" | "high", value: number) => {
    setVoiceEq((prev) => ({
      ...prev,
      [speakerId]: {
        ...(prev[speakerId] ?? DEFAULT_EQ),
        [band]: value,
      },
    }));
  };
  const applyEqPreset = (speakerId: string, preset: { low: number; mid: number; high: number }) => {
    setVoiceEq((prev) => ({
      ...prev,
      [speakerId]: { ...preset },
    }));
  };

  const applyEqToAudio = (audio: HTMLAudioElement, speakerId: string) => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContext();
      }

      const audioContext = audioContextRef.current;
      if (audioContext.state === "suspended") {
        void audioContext.resume();
      }

      let chain = audioEqNodesRef.current.get(audio);
      if (!chain) {
        const source = audioContext.createMediaElementSource(audio);
        const low = audioContext.createBiquadFilter();
        const mid = audioContext.createBiquadFilter();
        const high = audioContext.createBiquadFilter();

        low.type = "lowshelf";
        low.frequency.value = 120;

        mid.type = "peaking";
        mid.frequency.value = 1000;
        mid.Q.value = 0.9;

        high.type = "highshelf";
        high.frequency.value = 4500;

        source.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(audioContext.destination);

        chain = { low, mid, high };
        audioEqNodesRef.current.set(audio, chain);
      }

      const eq = getSpeakerEq(speakerId);
      chain.low.gain.value = eq.low;
      chain.mid.gain.value = eq.mid;
      chain.high.gain.value = eq.high;
    } catch {
      // Non-fatal: playback falls back without EQ if browser blocks media node setup.
    }
  };

  const getSpeakerSide = (block: ActiveFile["blocks"][number]) => {
    const speakerId = getSpeakerId(block);
    if (speakerId === "narrator") return "left";
    const index = trackParticipants.findIndex((item) => item.id === speakerId);
    return index % 2 === 0 ? "left" : "right";
  };

  useEffect(() => {
    localStorage.setItem("story-chapter-music-volume", String(chapterMusicVolume));
  }, [chapterMusicVolume]);

  useEffect(() => {
    localStorage.setItem(VOICE_EQ_STORAGE_KEY, JSON.stringify(voiceEq));
  }, [voiceEq]);

  useEffect(() => {
    if (!activeFile?.name) {
      setChapterMusicById({});
      setChapterPageBackgroundsById({});
      setSelectedChapterId("");
      return;
    }

    try {
      const raw = localStorage.getItem(chapterMusicStorageKey(activeFile.name));
      const parsed = raw ? (JSON.parse(raw) as Record<string, ChapterMusicTrack>) : {};
      setChapterMusicById(parsed && typeof parsed === "object" ? parsed : {});
    } catch {
      setChapterMusicById({});
    }

    try {
      const rawBackgrounds = localStorage.getItem(chapterPageBackgroundStorageKey(activeFile.name));
      const parsedBackgrounds = rawBackgrounds ? (JSON.parse(rawBackgrounds) as Record<string, ChapterPageBackground[]>) : {};
      setChapterPageBackgroundsById(parsedBackgrounds && typeof parsedBackgrounds === "object" ? parsedBackgrounds : {});
    } catch {
      setChapterPageBackgroundsById({});
    }

    setSelectedChapterId("");
  }, [activeFile?.name]);

  useEffect(() => {
    setChapterBackgroundTriggerInput("1");
    setChapterBackgroundUploadTrigger(1);
  }, [selectedChapterIdSafe]);

  useEffect(() => {
    if (!activeFile?.name) return;

    const valid = new Set(chapters.map((chapter) => chapter.id));
    setChapterMusicById((prev) => {
      const next: Record<string, ChapterMusicTrack> = {};
      let changed = false;
      Object.entries(prev).forEach(([id, track]) => {
        if (valid.has(id)) {
          next[id] = track;
        } else {
          changed = true;
          void deleteStoredBlobAndUrl(track.blobId);
        }
      });
      return changed ? next : prev;
    });

    setChapterPageBackgroundsById((prev) => {
      const next: Record<string, ChapterPageBackground[]> = {};
      let changed = false;

      Object.entries(prev).forEach(([id, entries]) => {
        if (!valid.has(id)) {
          changed = true;
          for (const entry of entries) {
            if (entry.blobId) {
              void deleteStoredBlobAndUrl(entry.blobId);
            }
          }
          return;
        }

        next[id] = entries;
      });

      return changed ? next : prev;
    });

    setSelectedChapterId((prev) => {
      if (!chapters.length) return "";
      if (prev && valid.has(prev)) return prev;
      return currentChapter?.id ?? chapters[0].id;
    });
  }, [activeFile?.name, chapters, currentChapter?.id]);

  useEffect(() => {
    if (!activeFile?.name) return;
    localStorage.setItem(chapterMusicStorageKey(activeFile.name), JSON.stringify(chapterMusicById));
  }, [activeFile?.name, chapterMusicById]);

  useEffect(() => {
    if (!activeFile?.name) return;
    localStorage.setItem(chapterPageBackgroundStorageKey(activeFile.name), JSON.stringify(chapterPageBackgroundsById));
  }, [activeFile?.name, chapterPageBackgroundsById]);

  useEffect(() => {
    const resolveActiveBackgroundUrl = async () => {
      const token = backgroundTransitionTokenRef.current + 1;
      backgroundTransitionTokenRef.current = token;

      const nextSourceKey = activeChapterBackgroundEntry
        ? (activeChapterBackgroundEntry.blobId ?? activeChapterBackgroundEntry.imageSrc)
        : "__default__";
      if (nextSourceKey === readerBackgroundSourceKey) return;

      let nextUrl = READER_BACKGROUND_URL;
      const entry = activeChapterBackgroundEntry;
      if (entry) {
        if (entry.blobId || entry.imageSrc.startsWith("blob:")) {
          const blobId = entry.blobId ?? entry.imageSrc.replace(/^blob:/, "");
          const objectUrl = await getVoiceObjectURL(blobId);
          if (token !== backgroundTransitionTokenRef.current) return;
          if (objectUrl) nextUrl = objectUrl;
        } else {
          nextUrl = normalizeImageSrc(entry.imageSrc);
        }
      }

      if (token !== backgroundTransitionTokenRef.current) return;

      if (backgroundTransitionTimerRef.current) {
        clearTimeout(backgroundTransitionTimerRef.current);
        backgroundTransitionTimerRef.current = null;
      }

      setReaderBackgroundBack(nextUrl);
      setIsReaderBackgroundCrossfading(true);

      backgroundTransitionTimerRef.current = setTimeout(() => {
        setReaderBackgroundFront(nextUrl);
        setReaderBackgroundSourceKey(nextSourceKey);
        setReaderBackgroundBack(null);
        setIsReaderBackgroundCrossfading(false);
        backgroundTransitionTimerRef.current = null;
      }, 500);
    };

    void resolveActiveBackgroundUrl();
  }, [activeChapterBackgroundEntry, readerBackgroundSourceKey]);

  // ── Refs mirror reactive state so async callbacks never go stale ──────────
  const isReadingRef = useRef(false);
  const blockIdxRef = useRef(0);
  const segmentIdxRef = useRef(0);
  const activeFileRef = useRef<ActiveFile | null>(null);
  const charactersRef = useRef(characters);
  const customVoicesRef = useRef(customVoices);
  const narratorVoiceIdRef = useRef(narratorVoiceId);
  const speedRef = useRef(speed);

  useEffect(() => { isReadingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { activeFileRef.current = activeFile; }, [activeFile]);
  useEffect(() => { charactersRef.current = characters; }, [characters]);
  useEffect(() => { customVoicesRef.current = customVoices; }, [customVoices]);
  useEffect(() => { narratorVoiceIdRef.current = narratorVoiceId; }, [narratorVoiceId]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { blockIdxRef.current = currentBlockIndex; }, [currentBlockIndex]);
  useEffect(() => { segmentIdxRef.current = currentSentenceIndex; }, [currentSentenceIndex]);

  const advanceTo = (bi: number, si: number) => {
    blockIdxRef.current = bi;
    segmentIdxRef.current = si;
    setCurrentPosition(bi, si);
  };

  const restartPlaybackFromCurrentPosition = () => {
    if (!isReadingRef.current) return;
    playbackTokenRef.current += 1;
    clearPendingReadTimer();
    cancelCurrent();
    const token = playbackTokenRef.current;
    scheduleReadNext(10, token);
  };

  const jumpToPosition = (bi: number, si = 0) => {
    advanceTo(bi, si);
    restartPlaybackFromCurrentPosition();
  };

  const cancelCurrent = () => {
    window.speechSynthesis.cancel();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current = null;
    }
  };

  const clearBackgroundAudio = (resetTime = true) => {
    if (backgroundFadeTimerRef.current) {
      clearInterval(backgroundFadeTimerRef.current);
      backgroundFadeTimerRef.current = null;
    }
    if (backgroundAudioRef.current) {
      backgroundAudioRef.current.pause();
      if (resetTime) backgroundAudioRef.current.currentTime = 0;
    }
    if (resetTime) {
      backgroundAudioRef.current = null;
      activeBackgroundBlobIdRef.current = null;
    }
  };

  const fadeBackgroundVolume = (
    audio: HTMLAudioElement,
    to: number,
    durationMs: number,
    onDone?: () => void,
  ) => {
    if (backgroundFadeTimerRef.current) {
      clearInterval(backgroundFadeTimerRef.current);
      backgroundFadeTimerRef.current = null;
    }

    const start = audio.volume;
    const clampedTo = Math.max(0, Math.min(1, to));
    if (durationMs <= 0 || Math.abs(start - clampedTo) < 0.001) {
      audio.volume = clampedTo;
      onDone?.();
      return;
    }

    const stepMs = 40;
    const totalSteps = Math.max(1, Math.round(durationMs / stepMs));
    let step = 0;
    backgroundFadeTimerRef.current = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      audio.volume = start + (clampedTo - start) * t;
      if (t >= 1) {
        if (backgroundFadeTimerRef.current) {
          clearInterval(backgroundFadeTimerRef.current);
          backgroundFadeTimerRef.current = null;
        }
        onDone?.();
      }
    }, stepMs);
  };

  const clearPendingReadTimer = () => {
    if (pendingReadTimerRef.current) {
      clearTimeout(pendingReadTimerRef.current);
      pendingReadTimerRef.current = null;
    }
  };

  const scheduleReadNext = (delayMs: number, token: number) => {
    clearPendingReadTimer();
    pendingReadTimerRef.current = setTimeout(() => {
      if (token !== playbackTokenRef.current) return;
      readNext(token);
    }, delayMs);
  };

  const resolveVoiceId = (block: ActiveFile["blocks"][number], segment: TextSegment): string => {
    const character = block.characterId === NARRATOR_BLOCK_ID ? undefined : charactersRef.current.find((c) => c.id === block.characterId);
    if (segment.isQuoted && character?.voiceProfileId) return character.voiceProfileId;
    return narratorVoiceIdRef.current || "";
  };

  const readNext = async (token = playbackTokenRef.current) => {
    if (token !== playbackTokenRef.current) return;
    if (!isReadingRef.current) return;
    const file = activeFileRef.current;
    if (!file) return;
    // Skip reading if it's a comic without extracted text
    if (file.type === "comic" && !file.text) return;

    const bi = blockIdxRef.current;
    const si = segmentIdxRef.current;

    if (bi >= file.blocks.length) { stop(); return; }

    const block = file.blocks[bi];
    document.getElementById(`block-${block.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });

    const segments = getBlockSegments(block.text);

    if (si >= segments.length) {
      advanceTo(bi + 1, 0);
      scheduleReadNext(10, token);
      return;
    }

    const segment = segments[si];
    const voiceId = resolveVoiceId(block, segment);
    const speakerId = getSpeakerId(block);

    if (voiceId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(voiceId);
      if (token !== playbackTokenRef.current) return;
      if (url) {
        const audio = new Audio(url);
        audio.playbackRate = Math.max(0.5, Math.min(speedRef.current, 4));
        audio.volume = Math.max(0, Math.min(1, getTrackVolume(block)));
        applyEqToAudio(audio, speakerId);
        customAudioRef.current = audio;
        audio.play().catch(() => {});
        const advance = () => {
          customAudioRef.current = null;
          if (token !== playbackTokenRef.current) return;
          if (isReadingRef.current) { advanceTo(bi, si + 1); scheduleReadNext(80, token); }
        };
        audio.onended = advance;
        audio.onerror = advance;
      } else {
        advanceTo(bi, si + 1);
        scheduleReadNext(10, token);
      }
      return;
    }

    if (isElevenLabsVoice(voiceId)) {
      try {
        const referenceId = resolveElevenLabsVoiceId(voiceId) ?? voiceId;
        const resp = await fetch("/api/tts/fish-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: segment.text, reference_id: referenceId }),
        });

        if (!resp.ok) {
          console.error("ElevenLabs playback failed", await resp.text());
          if (isReadingRef.current) { advanceTo(bi, si + 1); setTimeout(readNext, 10); }
          return;
        }

        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        if (token !== playbackTokenRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        audio.volume = Math.max(0, Math.min(1, getTrackVolume(block)));
        customAudioRef.current = audio;
        audio.playbackRate = Math.max(0.5, Math.min(speedRef.current, 4));
        applyEqToAudio(audio, speakerId);
        setTimeout(() => { if (customAudioRef.current === audio) audio.play(); }, 0);
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (token !== playbackTokenRef.current) return;
          if (isReadingRef.current) { advanceTo(bi, si + 1); scheduleReadNext(10, token); }
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (token !== playbackTokenRef.current) return;
          if (isReadingRef.current) { advanceTo(bi, si + 1); scheduleReadNext(10, token); }
        };
      } catch (err) {
        console.error("ElevenLabs playback error", err);
        if (token !== playbackTokenRef.current) return;
        if (isReadingRef.current) { advanceTo(bi, si + 1); scheduleReadNext(10, token); }
      }
      return;
    }

    let profile = VOICE_PROFILES.find((v) => v.id === voiceId);
    if (!profile) profile = VOICE_PROFILES.find((v) => v.category === "neutral-male");

    const utterance = new SpeechSynthesisUtterance(segment.text);
    utterance.pitch = profile?.pitch ?? 1;
    utterance.rate = (profile?.rate ?? 1) * speedRef.current;
    utterance.volume = profile?.volume ?? 1;

    const voices = window.speechSynthesis.getVoices();
    const genderMatch = voices.find(
      (v) =>
        v.lang.startsWith("en") &&
        (profile?.preferredGender === "male"
          ? /david|mark|daniel|james|male/i.test(v.name)
          : /samantha|victoria|karen|female|woman/i.test(v.name))
    );
    utterance.voice = genderMatch ?? voices.find((v) => v.lang.startsWith("en")) ?? null;

    utterance.onend = () => {
      if (token !== playbackTokenRef.current) return;
      if (isReadingRef.current) { advanceTo(bi, si + 1); scheduleReadNext(10, token); }
    };
    utterance.onerror = (e) => {
      if (token !== playbackTokenRef.current) return;
      if (isReadingRef.current && e.error !== "canceled") { advanceTo(bi, si + 1); scheduleReadNext(10, token); }
    };

    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (isPlaying) {
      const token = playbackTokenRef.current + 1;
      playbackTokenRef.current = token;
      clearPendingReadTimer();
      readNext(token);
    } else if (isPaused) {
      clearPendingReadTimer();
      window.speechSynthesis.pause();
      customAudioRef.current?.pause();
    } else {
      clearPendingReadTimer();
      playbackTokenRef.current += 1;
      cancelCurrent();
    }
  }, [isPlaying, isPaused]);

  useEffect(() => {
    if (!activeFile || !currentChapter) {
      const existing = backgroundAudioRef.current;
      if (!existing) {
        clearBackgroundAudio();
        return;
      }
      fadeBackgroundVolume(existing, 0, 650, () => {
        if (backgroundAudioRef.current === existing) {
          clearBackgroundAudio();
        } else {
          existing.pause();
          existing.currentTime = 0;
        }
      });
      return;
    }

    const track = chapterMusicById[currentChapter.id];
    if (!track) {
      const existing = backgroundAudioRef.current;
      if (!existing) {
        clearBackgroundAudio();
        return;
      }
      // End of chapter with no next chapter track: fade out smoothly.
      fadeBackgroundVolume(existing, 0, 650, () => {
        if (backgroundAudioRef.current === existing) {
          clearBackgroundAudio();
        } else {
          existing.pause();
          existing.currentTime = 0;
        }
      });
      return;
    }

    if (isPaused) {
      backgroundAudioRef.current?.pause();
      return;
    }

    if (!isPlaying) {
      const existing = backgroundAudioRef.current;
      if (!existing) {
        clearBackgroundAudio();
        return;
      }
      fadeBackgroundVolume(existing, 0, 350, () => {
        if (backgroundAudioRef.current === existing) {
          clearBackgroundAudio();
        } else {
          existing.pause();
          existing.currentTime = 0;
        }
      });
      return;
    }

    if (activeBackgroundBlobIdRef.current === track.blobId && backgroundAudioRef.current) {
      fadeBackgroundVolume(backgroundAudioRef.current, chapterMusicVolume, 220);
      void backgroundAudioRef.current.play().catch(() => {});
      return;
    }

    const token = backgroundSyncTokenRef.current + 1;
    backgroundSyncTokenRef.current = token;
    const previousAudio = backgroundAudioRef.current;

    void (async () => {
      const url = await getVoiceObjectURL(track.blobId);
      if (token !== backgroundSyncTokenRef.current) return;
      if (!url) {
        if (previousAudio) {
          fadeBackgroundVolume(previousAudio, 0, 500, () => {
            if (backgroundAudioRef.current === previousAudio) {
              clearBackgroundAudio();
            } else {
              previousAudio.pause();
              previousAudio.currentTime = 0;
            }
          });
        } else {
          clearBackgroundAudio();
        }
        return;
      }

      const audio = new Audio(url);
      audio.loop = true;
      audio.volume = 0;
      backgroundAudioRef.current = audio;
      activeBackgroundBlobIdRef.current = track.blobId;

      const fadeOutPrevious = () => {
        if (!previousAudio || previousAudio === audio) return;
        const previousStartVolume = previousAudio.volume;
        const stepMs = 40;
        const durationMs = CHAPTER_MUSIC_FADE_IN_MS;
        const totalSteps = Math.max(1, Math.round(durationMs / stepMs));
        let step = 0;
        const timer = setInterval(() => {
          step += 1;
          const t = Math.min(1, step / totalSteps);
          previousAudio.volume = previousStartVolume * (1 - t);
          if (t >= 1) {
            clearInterval(timer);
            previousAudio.pause();
            previousAudio.currentTime = 0;
          }
        }, stepMs);
      };

      void audio.play().then(() => {
        // Start-of-chapter fade in.
        fadeBackgroundVolume(audio, chapterMusicVolume, CHAPTER_MUSIC_FADE_IN_MS);
        fadeOutPrevious();
      }).catch(() => {});
    })();
  }, [activeFile, currentChapter, chapterMusicById, chapterMusicVolume, isPlaying, isPaused]);

  const skipForward = () => {
    playbackTokenRef.current += 1;
    clearPendingReadTimer();
    cancelCurrent();
    const file = activeFileRef.current;
    if (!file) return;
    const next = Math.min(blockIdxRef.current + 1, file.blocks.length - 1);
    advanceTo(next, 0);
    if (isReadingRef.current) {
      const token = playbackTokenRef.current;
      scheduleReadNext(50, token);
    }
  };

  const skipBack = () => {
    playbackTokenRef.current += 1;
    clearPendingReadTimer();
    cancelCurrent();
    const prev = Math.max(blockIdxRef.current - 1, 0);
    advanceTo(prev, 0);
    if (isReadingRef.current) {
      const token = playbackTokenRef.current;
      scheduleReadNext(50, token);
    }
  };

  useEffect(() => {
    if (!activeFile || (activeFile.type === "comic" && !activeFile.text)) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => saveProgress(), 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [currentBlockIndex, activeFile]);

  useEffect(() => {
    if (!activeFile || activeFile.type !== "text") return;

    const assignments = buildAutoCharacterAssignments(activeFile.blocks, characters);
    const updates = assignments.filter((assignment) => {
      const block = activeFile.blocks.find((item) => item.id === assignment.blockId);
      return block && !block.characterId;
    });

    if (!updates.length) return;

    bulkUpdateBlockCharacters(
      updates.map((assignment) => ({
        blockId: assignment.blockId,
        characterId: assignment.characterId,
      }))
    );
  }, [activeFile, characters, bulkUpdateBlockCharacters]);

  useEffect(() => () => {
    clearPendingReadTimer();
    if (backgroundTransitionTimerRef.current) {
      clearTimeout(backgroundTransitionTimerRef.current);
      backgroundTransitionTimerRef.current = null;
    }
    playbackTokenRef.current += 1;
    cancelCurrent();
    clearBackgroundAudio();
    saveProgress();
  }, []);

  const handleChapterMusicUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = "";
    if (!file || !selectedChapter) return;

    const blobId = `music-${crypto.randomUUID()}`;
    const previousTrack = chapterMusicById[selectedChapter.id];
    try {
      await storeVoiceBlob(blobId, file);
      setChapterMusicById((prev) => ({
        ...prev,
        [selectedChapter.id]: {
          blobId,
          fileName: file.name,
          fileType: file.type || "audio/mpeg",
        },
      }));
      if (previousTrack?.blobId) {
        await deleteStoredBlobAndUrl(previousTrack.blobId);
      }
    } catch (err) {
      console.error("Failed to store chapter music", err);
      alert("Could not save this track. Try a smaller audio file or another format.");
    }
  };

  const handleChapterBackgroundUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = "";
    if (!file || !selectedChapter) return;

    const targetTrigger = Math.max(1, Math.min(chapterBackgroundUploadTrigger, selectedChapterBlockCount));
    const blobId = `pagebg-${crypto.randomUUID()}`;
    const previousEntries = chapterPageBackgroundsById[selectedChapter.id] ?? [];
    const previousAtTrigger = previousEntries.find((entry) => entry.blockTrigger === targetTrigger);

    try {
      await storeVoiceBlob(blobId, file);
      setChapterPageBackgroundsById((prev) => {
        const chapterEntries = prev[selectedChapter.id] ?? [];
        const retained = chapterEntries.filter((entry) => entry.blockTrigger !== targetTrigger);
        const nextEntry: ChapterPageBackground = {
          blockTrigger: targetTrigger,
          imageSrc: `blob:${blobId}`,
          blobId,
          fileName: file.name,
          fileType: file.type || "image/png",
        };

        return {
          ...prev,
          [selectedChapter.id]: [nextEntry, ...retained].sort((a, b) => a.blockTrigger - b.blockTrigger),
        };
      });

      if (previousAtTrigger?.blobId) {
        await deleteStoredBlobAndUrl(previousAtTrigger.blobId);
      }
    } catch (err) {
      console.error("Failed to store chapter background", err);
      alert("Could not save this chapter picture. Try a smaller image format.");
    }
  };

  const removeChapterBackgroundTrigger = async (blockTrigger: number) => {
    if (!selectedChapter) return;
    const chapterEntries = chapterPageBackgroundsById[selectedChapter.id] ?? [];
    const target = chapterEntries.find((entry) => entry.blockTrigger === blockTrigger);
    if (!target) return;

    setChapterPageBackgroundsById((prev) => {
      const current = prev[selectedChapter.id] ?? [];
      const nextChapterEntries = current.filter((entry) => entry.blockTrigger !== blockTrigger);
      if (nextChapterEntries.length === 0) {
        const next = { ...prev };
        delete next[selectedChapter.id];
        return next;
      }

      return {
        ...prev,
        [selectedChapter.id]: nextChapterEntries,
      };
    });

    if (target.blobId) {
      await deleteStoredBlobAndUrl(target.blobId);
    }
  };

  const removeChapterMedia = async () => {
    if (!selectedChapter) return;
    const track = chapterMusicById[selectedChapter.id];
    const chapterBackgrounds = chapterPageBackgroundsById[selectedChapter.id] ?? [];
    if (!track && chapterBackgrounds.length === 0) return;

    if (track && activeBackgroundBlobIdRef.current === track.blobId) {
      clearBackgroundAudio();
    }

    if (track) {
      setChapterMusicById((prev) => {
        const next = { ...prev };
        delete next[selectedChapter.id];
        return next;
      });
    }

    if (chapterBackgrounds.length > 0) {
      setChapterPageBackgroundsById((prev) => {
        const next = { ...prev };
        delete next[selectedChapter.id];
        return next;
      });
    }

    if (track) {
      await deleteStoredBlobAndUrl(track.blobId);
    }

    for (const entry of chapterBackgrounds) {
      if (entry.blobId) {
        await deleteStoredBlobAndUrl(entry.blobId);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsLoading(true);
    setLoadingPercent(0);
    try {
      const parsed = await parseFile(file, (message, percent) => {
        setLoadingMessage(message);
        setLoadingPercent(percent);
      }, {
        comicOcrMaxPages: limitComicOcr ? comicOcrPageLimit : undefined,
      });
      const restored = restoreSessionForFile(parsed);
      if (!restored) setActiveFile(parsed);
    } catch (err) {
      console.error(err);
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      
      // Check if it's a RAR compression error
      if (errorMsg.includes('RAR-compressed')) {
        alert(
          "⚠️ RAR-Compressed CBR File\n\n" +
          "Your CBR file is compressed with RAR, which isn't supported in the browser.\n\n" +
          "To use this file, you need to:\n" +
          "1. Extract the CBR file using 7-Zip, WinRAR, or similar\n" +
          "2. Re-compress as ZIP (create CBZ, or ZIP-based CBR)\n" +
          "3. Upload the converted file\n\n" +
          "We support ZIP-compressed CBR/CBZ files only."
        );
      } else {
        alert(`Failed to parse file: ${errorMsg}\n\nPlease try a .txt, .pdf, or ZIP-compressed .cbz/.cbr file.`);
      }
    } finally {
      setIsLoading(false);
      setLoadingPercent(0);
      setLoadingMessage('');
    }
  };

  const handleUploadCardClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isLoading) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, button, label, textarea, select')) return;
    fileInputRef.current?.click();
  };

  // Cleanup comic loader when file changes or component unmounts
  useEffect(() => {
    return () => {
      if (activeFile?.comicLoader?.clearCache) {
        activeFile.comicLoader.clearCache();
      }
      if (preloadTimerRef.current) {
        clearTimeout(preloadTimerRef.current);
      }
    };
  }, [activeFile?.comicLoader]);

  const narratorLabel = () => {
    if (!narratorVoiceId) return "Default TTS";
    if (narratorVoiceId.startsWith("custom-")) return customVoices.find((v) => v.id === narratorVoiceId)?.name ?? "Custom";
    return VOICE_PROFILES.find((v) => v.id === narratorVoiceId)?.name ?? "Custom";
  };

  const canPlayActiveFile = Boolean(activeFile?.blocks?.length);
  const ocrDraftBlockCount = useMemo(() => buildBlocksFromText(ocrDraftText).length, [ocrDraftText]);
  const normalizedDraft = useMemo(() => ocrDraftText.trim(), [ocrDraftText]);
  const fixedDraft = useMemo(() => cleanOcrText(ocrDraftText).trim(), [ocrDraftText]);
  const canRunFix = normalizedDraft.length > 0;
  const fixWouldChangeDraft = canRunFix && fixedDraft !== normalizedDraft;

  useEffect(() => {
    if (activeFile?.type === "comic") {
      const sourceText = activeFile.text ?? '';
      setOcrOriginalText(sourceText);
      setOcrDraftText(sourceText);
      setOcrPreviewOpen(true);
      return;
    }

    setOcrOriginalText('');
    setOcrDraftText('');
    setOcrPreviewOpen(false);
  }, [activeFile?.name, activeFile?.type, activeFile?.text]);

  const applyOcrDraft = () => {
    if (!activeFile || activeFile.type !== "comic") return;

    const cleaned = cleanOcrText(ocrDraftText).trim();
    setOcrDraftText(cleaned);
    const nextBlocks = buildBlocksFromText(cleaned);

    setActiveFile({
      ...activeFile,
      text: cleaned,
      blocks: nextBlocks,
    });

    if (nextBlocks.length === 0) {
      stop();
      return;
    }

    setCurrentPosition(0, 0);
  };

  const resetOcrDraft = () => {
    setOcrDraftText(ocrOriginalText);
  };

  const cleanOcrDraft = () => {
    setOcrDraftText((prev) => cleanOcrText(prev));
  };

  if (!activeFile) {
    return (
      <div className="relative isolate min-h-screen overflow-hidden bg-[#080807]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-20"
          style={{ backgroundImage: `url('${READER_BACKGROUND_URL}')` }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/80" />

        <div className="relative z-10 p-8 mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center">
        {isLoading && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm">
            <div className="bg-sidebar border border-border rounded-lg p-8 max-w-sm shadow-2xl">
              <h3 className="text-lg font-semibold text-foreground mb-4">Processing File</h3>
              <p className="text-sm text-muted-foreground mb-4">{loadingMessage}</p>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${loadingPercent}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-2 text-center">{Math.round(loadingPercent)}%</p>
            </div>
          </div>
        )}
        <div
          className="flex flex-col items-center justify-center p-16 w-full border-2 border-dashed border-primary/20 rounded-xl bg-card/30 backdrop-blur-sm transition-all hover:bg-card/50 hover:border-primary/40 group cursor-pointer"
          onClick={handleUploadCardClick}
        >
          <h2 className="text-3xl font-serif font-semibold mb-3 text-foreground">Upload a Story</h2>
          <p className="text-muted-foreground mb-8 text-center max-w-md text-lg">
            Support for .txt, .pdf, and <span className="font-semibold">.cbz/.cbr comics (ZIP-compressed only)</span>. Bring your library to life.
          </p>
          <div className="w-full max-w-md mb-6 rounded-lg border border-border bg-background/60 p-4 text-left">
            <p className="text-sm font-medium text-foreground mb-3">Comic OCR Mode</p>
            <label className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
              <input
                type="checkbox"
                checked={limitComicOcr}
                onChange={(event) => setLimitComicOcr(event.target.checked)}
                className="h-4 w-4"
              />
              Fast startup (OCR first N pages)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={500}
                value={comicOcrPageLimit}
                disabled={!limitComicOcr}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next) && next >= 1) {
                    setComicOcrPageLimit(Math.min(500, Math.floor(next)));
                  }
                }}
                className="h-9 w-24 rounded border border-input bg-background px-2 text-sm"
              />
              <span className="text-xs text-muted-foreground">pages (turn off to OCR all pages)</span>
            </div>
          </div>
          <Button
            type="button"
            size="lg"
            className="text-lg px-8 py-6 h-auto shadow-xl shadow-primary/20 gap-2"
            data-testid="btn-upload"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-5 h-5" /> Upload Story
          </Button>
        </div>
        <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".txt,.pdf,.cbz,.cbr" />
        </div>
      </div>
    );
  }

  const sidebarTimelineHost = typeof document !== "undefined"
    ? document.getElementById("sidebar-reader-panel")
    : null;

  const audioTimelinePanel = (
    <div className="rounded-xl border border-border bg-[#12100e]/75 p-3 shadow-lg backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Audio Timeline</p>
          <h3 className="text-sm font-semibold text-foreground">Mixing Console</h3>
        </div>
        <div className="rounded-full border border-border bg-muted/80 px-2 py-1 text-[10px] text-muted-foreground">
          {currentBlockIndex + 1}/{activeFile.blocks.length}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant={mixerViewMode === "single" ? "default" : "outline"}
            size="sm"
            onClick={() => setMixerViewMode("single")}
            className="h-7 text-[11px]"
          >
            Single
          </Button>
          <Button
            type="button"
            variant={mixerViewMode === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setMixerViewMode("all")}
            className="h-7 text-[11px]"
          >
            All
          </Button>
        </div>

        {mixerViewMode === "single" ? (
          <div className="space-y-2">
            <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Character Track</p>
            <Select
              value={selectedTrackParticipant?.id}
              onValueChange={setSelectedTrackParticipantId}
            >
              <SelectTrigger className="h-8 bg-sidebar border-border text-xs">
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: selectedTrackParticipant?.color ?? "#94a3b8" }}
                  />
                  <span className="truncate">{selectedTrackParticipant?.label ?? "Narrator"}</span>
                </div>
              </SelectTrigger>
              <SelectContent>
                {trackParticipants.map((participant) => (
                  <SelectItem key={participant.id} value={participant.id}>
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: participant.color }} />
                      {participant.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2 w-full">
              <Slider
                value={[trackVolumes[selectedTrackParticipant?.id ?? "narrator"] ?? 1]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={(value) => {
                  const participantId = selectedTrackParticipant?.id ?? "narrator";
                  setTrackVolumes((prev) => ({
                    ...prev,
                    [participantId]: value[0],
                  }));
                }}
                className="flex-1"
              />
              <span className="text-[11px] text-muted-foreground tabular-nums min-w-9 text-right">
                {Math.round((trackVolumes[selectedTrackParticipant?.id ?? "narrator"] ?? 1) * 100)}%
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {trackParticipants.map((participant) => (
              <div key={participant.id} className="grid grid-cols-[1fr_auto] items-center gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: participant.color }} />
                  <span className="text-xs font-medium text-foreground truncate">{participant.label}</span>
                </div>
                <div className="flex items-center gap-2 w-full max-w-[140px]">
                  <Slider
                    value={[trackVolumes[participant.id] ?? 1]}
                    min={0}
                    max={1}
                    step={0.05}
                    onValueChange={(value) => setTrackVolumes((prev) => ({
                      ...prev,
                      [participant.id]: value[0],
                    }))}
                    className="flex-1"
                  />
                  <span className="text-[10px] text-muted-foreground tabular-nums min-w-8 text-right">
                    {Math.round((trackVolumes[participant.id] ?? 1) * 100)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 rounded-lg border border-border bg-black/15 p-2.5">
        <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground mb-2">Voice EQ</p>
        <div className="space-y-2">
          <Select value={selectedTrackParticipant?.id} onValueChange={setSelectedTrackParticipantId}>
            <SelectTrigger className="h-8 bg-sidebar border-border text-xs">
              <SelectValue placeholder="Select voice" />
            </SelectTrigger>
            <SelectContent>
              {trackParticipants.map((participant) => (
                <SelectItem key={`eq-${participant.id}`} value={participant.id}>
                  {participant.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="space-y-1.5">
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Presets</p>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(EQ_PRESETS).map(([name, preset]) => {
                const participantId = selectedTrackParticipant?.id ?? "narrator";
                return (
                  <Button
                    key={name}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[10px]"
                    onClick={() => applyEqPreset(participantId, preset)}
                  >
                    {name}
                  </Button>
                );
              })}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[10px] col-span-2 text-muted-foreground hover:text-foreground"
                onClick={() => applyEqPreset(selectedTrackParticipant?.id ?? "narrator", DEFAULT_EQ)}
              >
                Reset EQ
              </Button>
            </div>
          </div>

          {(["low", "mid", "high"] as const).map((band) => {
            const participantId = selectedTrackParticipant?.id ?? "narrator";
            const value = getSpeakerEq(participantId)[band];
            return (
              <div key={band} className="grid grid-cols-[40px_1fr_34px] items-center gap-2">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{band}</span>
                <Slider
                  value={[value]}
                  min={-12}
                  max={12}
                  step={1}
                  onValueChange={(next) => setEqBand(participantId, band, next[0])}
                />
                <span className="text-[10px] tabular-nums text-muted-foreground text-right">{value > 0 ? `+${value}` : value}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-border bg-black/15 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Chapter Music & Pic</p>
          <span className="text-[10px] text-muted-foreground">{chapters.length}</span>
        </div>

        <div className="mt-2 space-y-2">
          <Select value={selectedChapterIdSafe || undefined} onValueChange={setSelectedChapterId}>
            <SelectTrigger className="h-8 bg-sidebar border-border text-xs">
              <SelectValue placeholder="Select chapter" />
            </SelectTrigger>
            <SelectContent className="max-h-[45vh]">
              {chapters.map((chapter) => (
                <SelectItem key={chapter.id} value={chapter.id}>
                  {chapter.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="grid grid-cols-3 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1 h-8 text-[11px]"
              onClick={() => musicInputRef.current?.click()}
              disabled={!selectedChapter}
            >
              <Music2 className="w-3 h-3" />
              {selectedChapterTrack ? "Replace" : "Add"}
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="gap-1 h-8 text-[11px]"
              onClick={() => {
                const parsed = Number(chapterBackgroundTriggerInput);
                const nextTrigger = Number.isFinite(parsed)
                  ? Math.max(1, Math.min(Math.floor(parsed), selectedChapterBlockCount))
                  : 1;
                setChapterBackgroundUploadTrigger(nextTrigger);
                setChapterBackgroundTriggerInput(String(nextTrigger));
                chapterImageInputRef.current?.click();
              }}
              disabled={!selectedChapter}
            >
              <ImagePlus className="w-3 h-3" />
              Upload Pic
            </Button>

            <Button
              variant="ghost"
              size="sm"
              className="gap-1 h-8 text-[11px] text-muted-foreground hover:text-destructive"
              onClick={removeChapterMedia}
              disabled={!selectedChapterTrack && selectedChapterBackgrounds.length === 0}
            >
              <Trash2 className="w-3 h-3" /> Remove
            </Button>
          </div>

          <div className="grid grid-cols-[1fr_auto] items-center gap-2">
            <div className="flex items-center gap-2 rounded-md border border-border bg-background/40 px-2 py-1">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Trigger</span>
              <input
                type="number"
                min={1}
                max={selectedChapterBlockCount}
                value={chapterBackgroundTriggerInput}
                onChange={(event) => setChapterBackgroundTriggerInput(event.target.value)}
                className="h-6 w-20 rounded border border-input bg-background px-1.5 text-[11px]"
              />
              <span className="text-[10px] text-muted-foreground">of {selectedChapterBlockCount}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[10px]"
              disabled={!selectedChapter}
              onClick={() => {
                const parsed = Number(chapterBackgroundTriggerInput);
                const nextTrigger = Number.isFinite(parsed)
                  ? Math.max(1, Math.min(Math.floor(parsed), selectedChapterBlockCount))
                  : 1;
                setChapterBackgroundUploadTrigger(nextTrigger);
                setChapterBackgroundTriggerInput(String(nextTrigger));
                chapterImageInputRef.current?.click();
              }}
            >
              Set Image
            </Button>
          </div>

          <div className="rounded-md border border-border bg-background/40 px-2 py-1 text-[11px] text-muted-foreground">
            {selectedChapterTrack
              ? `${selectedChapter?.title}: ${selectedChapterTrack.fileName}`
              : `${selectedChapter?.title ?? "Selected chapter"}: no track assigned`}
          </div>

          <div className="rounded-md border border-border bg-background/40 px-2 py-1 text-[11px] text-muted-foreground">
            {selectedChapterStartBackground?.fileName
              ? `${selectedChapter?.title}: ${selectedChapterStartBackground.fileName}`
              : `${selectedChapter?.title ?? "Selected chapter"}: no pic assigned`}
          </div>

          <div className="text-[10px] text-muted-foreground/90">
            Page triggers: {(selectedChapterBackgrounds.length || 0)}
          </div>

          {selectedChapterBackgroundsSorted.length > 0 && (
            <div className="max-h-28 space-y-1 overflow-auto rounded-md border border-border bg-background/30 p-1.5">
              {selectedChapterBackgroundsSorted.map((entry) => (
                <div key={`bg-trigger-${entry.blockTrigger}-${entry.fileName ?? entry.imageSrc}`} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded border border-border/60 bg-black/15 px-2 py-1">
                  <div className="min-w-0 text-[10px] text-muted-foreground">
                    <span className="font-medium text-foreground">Block {entry.blockTrigger}</span>
                    <span className="ml-1 truncate">{entry.fileName ?? entry.imageSrc}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[10px] text-muted-foreground hover:text-destructive"
                    onClick={() => removeChapterBackgroundTrigger(entry.blockTrigger)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Volume2 className="w-3.5 h-3.5 text-muted-foreground" />
            <Slider
              value={[chapterMusicVolume]}
              min={0}
              max={1}
              step={0.05}
              onValueChange={(value) => setChapterMusicVolume(value[0])}
              className="flex-1"
            />
            <span className="text-[10px] text-muted-foreground tabular-nums min-w-8 text-right">
              {Math.round(chapterMusicVolume * 100)}%
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Conversation Mix</div>
          <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
            <span className="inline-block h-2 w-2 rounded-full bg-primary/80" />
            <span>Now</span>
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-[#0f0d0b]/45 p-2">
          <div className="relative h-12 rounded-lg bg-[#171513]/45">
            <div
              className="absolute inset-y-0 w-0.5 bg-primary/80"
              style={{ left: `${Math.min(100, Math.max(0, ((currentBlockIndex + 0.5) / activeFile.blocks.length) * 100))}%` }}
            />
            {chapters.slice(1).map((chapter) => {
              const left = Math.min(100, Math.max(0, (chapter.startBlock / activeFile.blocks.length) * 100));
              return (
                <div
                  key={chapter.id}
                  className="pointer-events-none absolute inset-y-1 w-px bg-amber-300/70"
                  style={{ left: `${left}%` }}
                  aria-hidden
                />
              );
            })}
            <div className="grid h-full grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1 px-1.5">
              {activeFile.blocks.map((block, idx) => {
                const speakerId = getSpeakerId(block);
                const participant = trackParticipants.find((item) => item.id === speakerId);
                const isActiveBlock = idx === currentBlockIndex;
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => jumpToPosition(idx, 0)}
                    className={`h-full rounded transition ${isActiveBlock ? "ring-1 ring-primary/70" : "hover:bg-white/5"}`}
                    style={{
                      backgroundColor: participant?.color ? `${participant.color}44` : "rgba(148,163,184,0.2)",
                      minHeight: 0,
                    }}
                    aria-label={`Jump to block ${idx + 1} from ${participant?.label}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative isolate flex flex-col h-screen max-h-screen overflow-hidden bg-[#080807]">
      {sidebarTimelineHost ? createPortal(audioTimelinePanel, sidebarTimelineHost) : null}

      <div className="relative z-10 flex flex-col h-screen max-h-screen overflow-hidden">
        {/* Top toolbar */}
        <header className="shrink-0 h-14 border-b border-border bg-sidebar/80 backdrop-blur-md flex items-center justify-between px-5 z-10 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-base font-serif text-primary font-medium truncate max-w-[220px]">{activeFile.name}</h2>
            {activeFile.type === "text" && (
              <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted shrink-0">
                {currentBlockIndex + 1}/{activeFile.blocks.length}
              </span>
            )}
            {activeFile.type === "comic" && (
              <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted shrink-0">
                {activeFile.totalPages || activeFile.pages?.length || 0} pages
              </span>
            )}
            {activeFile.type === "text" && (
              <div className="hidden lg:flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
                <BookOpen className="w-3 h-3 shrink-0" />
                <span>Narrator: <span className={narratorVoiceId ? "text-foreground font-medium" : ""}>{narratorLabel()}</span></span>
                {narratorVoiceId.startsWith("custom-") && <Mic className="w-3 h-3 text-primary" />}
              </div>
            )}
          </div>

          {/* Inline Audio Transport Controls in the Header */}
          {canPlayActiveFile ? (
            <div className="flex items-center gap-1.5 bg-background/50 border border-border/60 rounded-full px-2 py-1 shadow-sm">
              <Button variant="ghost" size="icon" onClick={skipBack}
                className="rounded-full w-8 h-8 text-muted-foreground hover:text-foreground hover:bg-white/5"
                title="Previous block" data-testid="btn-rewind">
                <SkipBack className="w-3.5 h-3.5" />
              </Button>

              {!isPlaying ? (
                <Button size="icon" onClick={play}
                  className="rounded-full w-9 h-9 shadow-md shrink-0"
                  title="Play" data-testid="btn-play">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </Button>
              ) : (
                <Button size="icon" onClick={pause}
                  className="rounded-full w-9 h-9 shadow-md shrink-0"
                  title="Pause" data-testid="btn-pause">
                  <Pause className="w-4 h-4 fill-current" />
                </Button>
              )}

              <Button variant="ghost" size="icon" onClick={stop}
                className="rounded-full w-8 h-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                title="Stop" data-testid="btn-stop">
                <Square className="w-3.5 h-3.5 fill-current" />
              </Button>

              <Button variant="ghost" size="icon" onClick={skipForward}
                className="rounded-full w-8 h-8 text-muted-foreground hover:text-foreground hover:bg-white/5"
                title="Next block" data-testid="btn-forward">
                <SkipForward className="w-3.5 h-3.5" />
              </Button>

              <div className="w-px h-4 bg-border mx-1" />
              <span className="text-xs text-muted-foreground pr-2 tabular-nums">
                {currentBlockIndex + 1}/{activeFile.blocks.length}
              </span>
            </div>
          ) : null}

          {/* Right side controls - with new Upload button replacing the old dropdown */}
          {activeFile.type === "text" ? (
            <div className="flex items-center gap-3 shrink-0">
              <Button variant="outline" size="sm" onClick={() => setDetectPanelOpen(true)}
                className="gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:text-primary h-8" data-testid="btn-auto-detect">
                <Sparkles className="w-3.5 h-3.5" /> Auto-detect
              </Button>

              {/* NEW UPLOAD NEW BOOK BUTTON */}
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} className="gap-1.5 h-8">
                <Upload className="w-3.5 h-3.5" /> Upload New Book
              </Button>

              <div className="flex items-center gap-2 w-36">
                <span className="text-xs text-muted-foreground whitespace-nowrap">{speed.toFixed(1)}x</span>
                <Slider value={[speed]} min={0.5} max={2.5} step={0.1} onValueChange={(v) => setSpeed(v[0])} className="flex-1" />
              </div>
            </div>
          ) : activeFile.type === "comic" ? (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOcrPreviewOpen((prev) => !prev)}
                className="h-8"
              >
                {ocrPreviewOpen ? "Hide OCR Text" : "Review OCR Text"}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} className="gap-1.5 h-8">
                <Upload className="w-3.5 h-3.5" /> Upload New Book
              </Button>
            </div>
          ) : null}
        </header>

      {/* Hidden layout file browser element */}
      <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".txt,.pdf,.cbz,.cbr" />
      <input type="file" ref={musicInputRef} onChange={handleChapterMusicUpload} className="hidden" accept={MUSIC_ACCEPT} />
      <input type="file" ref={chapterImageInputRef} onChange={handleChapterBackgroundUpload} className="hidden" accept="image/*,.png,.jpg,.jpeg,.webp" />

      {/* Content Area */}
      <div className="relative flex-1 overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage: `url('${readerBackgroundFront}')`,
            opacity: isReaderBackgroundCrossfading ? 0 : 0.9,
            transition: "opacity 0.5s ease",
          }}
        />
        {readerBackgroundBack && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
            style={{
              backgroundImage: `url('${readerBackgroundBack}')`,
              opacity: isReaderBackgroundCrossfading ? 0.9 : 0,
              transition: "opacity 0.5s ease",
            }}
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/8 via-black/5 to-black/12" />

        <div className="relative z-10 h-full overflow-auto bg-transparent scroll-smooth" ref={readerRef}>
        {activeFile.type === "comic" ? (
          <div className="mx-auto py-8 px-4 flex flex-col items-center gap-8 max-w-5xl">
            <div className="text-center mb-4">
              <p className="text-muted-foreground">Comic Reader</p>
              <p className="text-sm text-muted-foreground mt-1">{activeFile.totalPages || activeFile.pages?.length || 0} pages</p>
            </div>
            {ocrPreviewOpen && (
              <div className="w-full rounded-xl border border-border bg-[#12100e]/65 p-4 md:p-5 backdrop-blur-sm">
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">OCR Text Preview</h3>
                    <p className="text-xs text-muted-foreground">
                      Edit extracted text before narration. Current draft: {ocrDraftBlockCount} blocks.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={resetOcrDraft}>Reset</Button>
                    <Button
                      variant={fixWouldChangeDraft ? "default" : "outline"}
                      size="sm"
                      onClick={cleanOcrDraft}
                      disabled={!canRunFix}
                    >
                      /fix OCR
                    </Button>
                    <Button size="sm" onClick={applyOcrDraft}>Apply to Narration</Button>
                  </div>
                </div>
                <textarea
                  value={ocrDraftText}
                  onChange={(event) => setOcrDraftText(event.target.value)}
                  className="w-full min-h-[220px] rounded-md border border-border bg-[#0f0d0b]/70 p-3 text-sm leading-6 text-[#e7ddd0] focus:outline-none focus:ring-2 focus:ring-primary/50"
                  placeholder="OCR text will appear here after comic upload..."
                />
              </div>
            )}
            {activeFile.comicLoader ? (
              // Lazy-loading mode: use individual page loaders
              Array.from({ length: activeFile.totalPages || 0 }).map((_, i) => (
                <LazyComicPage
                  key={i}
                  index={i}
                  pageLoader={activeFile.comicLoader}
                  totalPages={activeFile.totalPages || 0}
                  onPreload={handlePreloadPages}
                />
              ))
            ) : activeFile.pages ? (
              // Fallback: use pre-loaded pages (backward compatibility)
              activeFile.pages.map((page, i) => (
                <img key={i} src={page} alt={`Page ${i + 1}`} className="max-w-full h-auto rounded shadow-2xl" loading="lazy" />
              ))
            ) : null}
          </div>
        ) : (
          <>
            <div className="max-w-3xl mx-auto py-16 px-8 md:px-16 pb-32 font-serif text-lg leading-[1.8] text-[#d4c8b8] selection:bg-primary/30">
            {activeFile.blocks.map((block, bIdx) => {
              const isBlockActive = currentBlockIndex === bIdx;
              const assignedChar = block.characterId === NARRATOR_BLOCK_ID ? undefined : characters.find((c) => c.id === block.characterId);
              const segments = getBlockSegments(block.text);
              const blockSide = getSpeakerSide(block);
              const speakerColor = assignedChar?.color ?? "#94a3b8";
              const autoMeta = autoAssignmentMetaByBlockId.get(block.id);
              const showAutoMatchBadge = Boolean(block.characterId) && autoMeta?.characterId === block.characterId;
              const confidenceLabel = autoMeta
                ? (autoMeta.score >= 120 ? "high" : autoMeta.score >= 90 ? "medium" : "low")
                : null;
              const badgeClassName = confidenceLabel === "high"
                ? "border-emerald-400/40 text-emerald-200 bg-emerald-500/10"
                : confidenceLabel === "medium"
                  ? "border-amber-400/40 text-amber-200 bg-amber-500/10"
                  : "border-rose-400/40 text-rose-200 bg-rose-500/10";

              return (
                <div
                  key={block.id}
                  id={`block-${block.id}`}
                  className={`group relative mb-10 flex flex-col ${blockSide === "right" ? "items-end" : "items-start"}`}
                >
                  {/* Large Character Image - shown above the text bubble when active */}
                  {isBlockActive && assignedChar?.fullImageDataUrl && (
                    <div
                      className="relative mb-6 h-[384px] w-full max-w-[640px] rounded-2xl border-4 border-[#0c0b0a] bg-[#0c0b0a] shadow-2xl"
                      style={{ boxShadow: `0 0 0 8px ${speakerColor}` }}
                    >
                      <div className="h-full w-full overflow-hidden rounded-xl">
                        <img src={assignedChar.fullImageDataUrl} alt={assignedChar.name} className="h-full w-full object-cover" />
                      </div>

                      <div
                        className="pointer-events-none absolute -bottom-7 h-6 w-12"
                        style={blockSide === "right" ? { right: "0.75rem" } : { left: "0.75rem" }}
                      >
                        <span
                          className="absolute h-0 w-0"
                          style={blockSide === "right"
                            ? {
                                right: "0.15rem",
                                borderLeft: "18px solid transparent",
                                borderRight: "4px solid transparent",
                                borderTop: `28px solid ${speakerColor}`,
                              }
                            : {
                                left: "0.15rem",
                                borderLeft: "4px solid transparent",
                                borderRight: "18px solid transparent",
                                borderTop: `28px solid ${speakerColor}`,
                              }
                          }
                        />
                        <span
                          className="absolute h-0 w-0"
                          style={blockSide === "right"
                            ? {
                                right: "0.45rem",
                                borderLeft: "14px solid transparent",
                                borderRight: "3px solid transparent",
                                borderTop: "24px solid #171513",
                              }
                            : {
                                left: "0.45rem",
                                borderLeft: "3px solid transparent",
                                borderRight: "14px solid transparent",
                                borderTop: "24px solid #171513",
                              }
                          }
                        />
                      </div>
                    </div>
                  )}

                  <div
                    className={`relative w-full max-w-[900px] rounded-3xl transition-all duration-200 ${isBlockActive && assignedChar ? "p-3" : "p-5"} ${isBlockActive ? "bg-[#171513]/68 shadow-xl shadow-primary/20 ring-2 ring-primary/70 backdrop-blur-sm" : "bg-[#100f0e]/44 hover:bg-[#12100e]/52 backdrop-blur-sm"}`}
                    style={blockSide === "right"
                      ? { borderRight: `4px solid ${speakerColor}`, paddingRight: isBlockActive && assignedChar ? "1rem" : "1.5rem" }
                      : { borderLeft: `4px solid ${speakerColor}`, paddingLeft: isBlockActive && assignedChar ? "1rem" : "1.5rem" }
                    }
                  >
                    {isBlockActive && (
                      <div className="pointer-events-none absolute inset-x-4 top-2 h-1 rounded-full bg-primary/20">
                        <div className="h-full w-full rounded-full bg-primary/60" />
                      </div>
                    )}
                    {assignedChar?.avatarDataUrl && (
                      <div
                        className={`absolute top-4 overflow-hidden rounded-full border-2 border-[#0c0b0a] bg-[#0c0b0a] shadow-[0_0_0_4px_rgba(0,0,0,0.16)] transition-all duration-200 ${isBlockActive && assignedChar.fullImageDataUrl ? "hidden" : isBlockActive ? "w-24 h-24" : "w-16 h-16"} ${blockSide === "right" ? "-right-10" : "-left-10"}`}
                        style={{ boxShadow: `0 0 0 4px ${speakerColor}` }}
                      >
                        <img src={assignedChar.avatarDataUrl} alt={assignedChar.name} className="h-full w-full object-cover" />
                      </div>
                    )}

                    <div className={`mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${isBlockActive && assignedChar ? "mb-2" : ""}`}>
                      <div className={`flex items-center gap-3 font-semibold text-foreground ${isBlockActive && assignedChar ? "text-xs" : "text-sm"}`}>
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: speakerColor }} />
                        <span>{assignedChar?.name ?? "Narrator"}</span>
                        {isBlockActive && (
                          <Badge variant="outline" className="text-[10px] uppercase tracking-wider border-primary/40 text-primary bg-primary/10 animate-pulse">
                            Now Reading
                          </Badge>
                        )}
                        {showAutoMatchBadge && confidenceLabel && (
                          <Badge variant="outline" className={`text-[10px] uppercase tracking-wider ${badgeClassName}`}>
                            Auto {confidenceLabel}
                          </Badge>
                        )}
                        {assignedChar?.voiceProfileId.startsWith("custom-") && <Mic className={isBlockActive && assignedChar ? "w-3 h-3" : "w-4 h-4"} style={{color: "currentColor"}} />}
                      </div>
                      <div className="min-w-[180px]">
                        <Select
                          value={block.characterId === NARRATOR_BLOCK_ID || !block.characterId ? "narrator" : block.characterId}
                          onValueChange={(val) => updateBlockCharacter(block.id, val === "narrator" ? NARRATOR_BLOCK_ID : val)}
                        >
                          <SelectTrigger className="h-9 w-full text-xs bg-sidebar border-border">
                            <div className="flex items-center gap-2 truncate">
                              {assignedChar ? (
                                <>
                                  <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: assignedChar.color }} />
                                  <span className="truncate">{assignedChar.name}</span>
                                </>
                              ) : (
                                <span className="text-muted-foreground flex items-center gap-1">
                                  <BookOpen className="w-3 h-3" /> Narrator
                                </span>
                              )}
                            </div>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="narrator">
                              <span className="flex items-center gap-2"><BookOpen className="w-3 h-3" /> Narrator</span>
                            </SelectItem>
                            {characters.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                                  {c.name}
                                  {c.voiceProfileId.startsWith("custom-") && <Mic className="w-3 h-3 text-primary" />}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className={`cursor-pointer ${isBlockActive && assignedChar ? "text-sm" : "text-base"}`} onClick={() => jumpToPosition(bIdx, 0)}>
                      {segments.map((seg, sIdx) => {
                        const isActive = isBlockActive && currentSentenceIndex === sIdx;
                        const isPast = isBlockActive && sIdx < currentSentenceIndex;

                        if (seg.isQuoted && assignedChar) {
                          return (
                            <span
                              key={sIdx}
                              className={`transition-colors duration-200 rounded-sm ${isActive ? "font-medium" : ""} ${isPast ? "opacity-50" : ""}`}
                              style={isActive
                                ? { color: speakerColor, backgroundColor: `${speakerColor}18`, paddingLeft: "2px", paddingRight: "2px" }
                                : { color: `${speakerColor}cc` }
                              }
                            >
                              &ldquo;{seg.text}&rdquo;{" "}
                            </span>
                          );
                        }

                        return (
                          <span
                            key={sIdx}
                            className={`transition-colors duration-300 ${
                              isActive ? "text-foreground font-semibold bg-foreground/10 ring-1 ring-border rounded px-1"
                                : isPast ? "text-[#8b7e71]" : ""
                            }`}
                          >
                            {seg.text}{" "}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          </>
        )}
        </div>
      </div>

      <AutoDetectPanel open={detectPanelOpen} onClose={() => setDetectPanelOpen(false)} />
      </div>
    </div>
  );
}