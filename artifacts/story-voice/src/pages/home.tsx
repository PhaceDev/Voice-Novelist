import { useStory, ActiveFile } from "@/hooks/use-story-store";
import { Button } from "@/components/ui/button";
import {
  Upload, Play, Square, Pause, Sparkles,
  Mic, BookOpen, SkipBack, SkipForward,
} from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { parseFile } from "@/lib/file-parser";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { getVoiceObjectURL } from "@/lib/voice-storage";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import AutoDetectPanel from "@/components/auto-detect-panel";

export default function Home() {
  const {
    activeFile, setActiveFile, updateBlockCharacter,
    characters, customVoices, narratorVoiceId,
    isPlaying, isPaused, play, pause, stop,
    currentBlockIndex, currentSentenceIndex, setCurrentPosition,
    speed, setSpeed, saveProgress,
  } = useStory();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const [detectPanelOpen, setDetectPanelOpen] = useState(false);

  // ── Refs that mirror reactive state so async callbacks never go stale ────
  const isReadingRef = useRef(false);
  const blockIdxRef = useRef(0);
  const sentenceIdxRef = useRef(0);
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

  // Sync position refs FROM store (e.g. when user clicks a block to jump)
  useEffect(() => { blockIdxRef.current = currentBlockIndex; }, [currentBlockIndex]);
  useEffect(() => { sentenceIdxRef.current = currentSentenceIndex; }, [currentSentenceIndex]);

  // Advance helper — updates ref immediately (so readNext sees it) + store state (for render)
  const advanceTo = (bi: number, si: number) => {
    blockIdxRef.current = bi;
    sentenceIdxRef.current = si;
    setCurrentPosition(bi, si);
  };

  // Stop any in-flight audio/speech without resetting position
  const cancelCurrent = () => {
    window.speechSynthesis.cancel();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current = null;
    }
  };

  // ── Core reading loop — reads from refs, never from stale closure ─────────
  const readNext = async () => {
    if (!isReadingRef.current) return;

    const file = activeFileRef.current;
    if (!file || file.type === "comic") return;

    const bi = blockIdxRef.current;
    const si = sentenceIdxRef.current;

    if (bi >= file.blocks.length) {
      stop();
      return;
    }

    const block = file.blocks[bi];

    // Scroll into view
    document.getElementById(`block-${block.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });

    // Resolve effective voice
    const character = charactersRef.current.find((c) => c.id === block.characterId);
    const effectiveVoiceId = character?.voiceProfileId || narratorVoiceIdRef.current || "";

    // ── Custom uploaded audio ──────────────────────────────────────────────
    if (effectiveVoiceId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(effectiveVoiceId);
      if (url) {
        const audio = new Audio(url);
        audio.playbackRate = Math.max(0.5, Math.min(speedRef.current, 4));
        customAudioRef.current = audio;
        audio.play().catch(() => {});
        const advance = () => {
          customAudioRef.current = null;
          if (isReadingRef.current) {
            advanceTo(bi + 1, 0);
            setTimeout(readNext, 80);
          }
        };
        audio.onended = advance;
        audio.onerror = advance;
      } else {
        advanceTo(bi + 1, 0);
        setTimeout(readNext, 10);
      }
      return;
    }

    // ── Browser TTS — sentence by sentence ────────────────────────────────
    if (si >= block.sentences.length) {
      advanceTo(bi + 1, 0);
      setTimeout(readNext, 10);
      return;
    }

    const sentence = block.sentences[si];

    let profile = VOICE_PROFILES.find((v) => v.id === effectiveVoiceId);
    if (!profile) {
      profile = VOICE_PROFILES.find(
        (v) => v.category === "neutral-male" || v.category === "neutral-female"
      )!;
    }

    const utterance = new SpeechSynthesisUtterance(sentence);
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
      if (isReadingRef.current) {
        advanceTo(bi, si + 1);
        setTimeout(readNext, 10);
      }
    };
    utterance.onerror = (e) => {
      if (isReadingRef.current && e.error !== "canceled") {
        advanceTo(bi, si + 1);
        setTimeout(readNext, 10);
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  // ── Playback state changes ────────────────────────────────────────────────
  useEffect(() => {
    if (isPlaying) {
      readNext();
    } else if (isPaused) {
      window.speechSynthesis.pause();
      customAudioRef.current?.pause();
    } else {
      cancelCurrent();
    }
  }, [isPlaying, isPaused]);

  // ── Skip controls ─────────────────────────────────────────────────────────
  const skipForward = () => {
    cancelCurrent();
    const file = activeFileRef.current;
    if (!file) return;
    const next = Math.min(blockIdxRef.current + 1, file.blocks.length - 1);
    advanceTo(next, 0);
    if (isReadingRef.current) setTimeout(readNext, 50);
  };

  const skipBack = () => {
    cancelCurrent();
    const prev = Math.max(blockIdxRef.current - 1, 0);
    advanceTo(prev, 0);
    if (isReadingRef.current) setTimeout(readNext, 50);
  };

  // ── Auto-save ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!activeFile || activeFile.type === "comic") return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => { saveProgress(); }, 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [currentBlockIndex, activeFile]);

  useEffect(() => {
    return () => {
      cancelCurrent();
      saveProgress();
    };
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseFile(file);
      setActiveFile(parsed);
    } catch {
      alert("Failed to parse file. Please try a .txt, .pdf, or .cbz/.cbr file.");
    }
  };

  const narratorLabel = () => {
    if (!narratorVoiceId) return "Default TTS";
    if (narratorVoiceId.startsWith("custom-"))
      return customVoices.find((v) => v.id === narratorVoiceId)?.name ?? "Custom";
    return VOICE_PROFILES.find((v) => v.id === narratorVoiceId)?.name ?? "Custom";
  };

  // ── Upload screen ─────────────────────────────────────────────────────────
  if (!activeFile) {
    return (
      <div className="p-8 max-w-4xl mx-auto min-h-[80vh] flex flex-col items-center justify-center">
        <div
          className="flex flex-col items-center justify-center p-16 w-full border-2 border-dashed border-primary/20 rounded-xl bg-card/30 backdrop-blur-sm transition-all hover:bg-card/50 hover:border-primary/40 group cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
        >
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500">
            <Upload className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-3xl font-serif font-semibold mb-3 text-foreground">Upload a Story</h2>
          <p className="text-muted-foreground mb-8 text-center max-w-md text-lg">
            Support for .txt, .pdf, and .cbz/.cbr comics. Bring your library to life.
          </p>
          <Button size="lg" className="text-lg px-8 py-6 h-auto shadow-xl shadow-primary/20" data-testid="btn-upload">
            Select File
          </Button>
        </div>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          className="hidden"
          accept=".txt,.pdf,.cbz,.cbr"
        />
      </div>
    );
  }

  // ── Reader screen ─────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen max-h-screen overflow-hidden">
      {/* Top toolbar — info + secondary controls only */}
      <header className="shrink-0 h-14 border-b border-border bg-sidebar/80 backdrop-blur-md flex items-center justify-between px-5 z-10 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-base font-serif text-primary font-medium truncate max-w-[220px]">
            {activeFile.name}
          </h2>
          {activeFile.type === "text" && (
            <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted shrink-0">
              {activeFile.blocks.length} blocks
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

        {activeFile.type === "text" && (
          <div className="flex items-center gap-3 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetectPanelOpen(true)}
              className="gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:text-primary h-8"
              data-testid="btn-auto-detect"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Auto-detect
            </Button>
            <div className="flex items-center gap-2 w-36">
              <span className="text-xs text-muted-foreground whitespace-nowrap">{speed.toFixed(1)}x</span>
              <Slider
                value={[speed]}
                min={0.5} max={2.5} step={0.1}
                onValueChange={(v) => setSpeed(v[0])}
                className="flex-1"
              />
            </div>
          </div>
        )}
      </header>

      {/* Main content */}
      <div className="flex-1 overflow-auto bg-[#0a0908] relative scroll-smooth" ref={readerRef}>
        {activeFile.type === "comic" ? (
          <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col items-center gap-8">
            {activeFile.pages?.map((page, i) => (
              <img key={i} src={page} alt={`Page ${i + 1}`} className="max-w-full h-auto rounded shadow-2xl" loading="lazy" />
            ))}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto py-16 px-8 md:px-12 pb-32 font-serif text-lg leading-[1.8] text-[#d4c8b8] selection:bg-primary/30">
            {activeFile.blocks.map((block, bIdx) => {
              const isBlockActive = currentBlockIndex === bIdx;
              const assignedChar = characters.find((c) => c.id === block.characterId);
              const effectiveVoiceId = assignedChar?.voiceProfileId || narratorVoiceId || "";
              const isCustomVoice = effectiveVoiceId.startsWith("custom-");
              const isNarratorBlock = !assignedChar;
              const narratorVoiceName = narratorVoiceId
                ? narratorVoiceId.startsWith("custom-")
                  ? customVoices.find((v) => v.id === narratorVoiceId)?.name ?? "Custom"
                  : VOICE_PROFILES.find((v) => v.id === narratorVoiceId)?.name ?? "Narrator"
                : null;

              return (
                <div
                  key={block.id}
                  id={`block-${block.id}`}
                  className={`group relative mb-8 rounded-lg transition-colors p-4 -mx-4 ${
                    isBlockActive ? "bg-[#151210] shadow-xl border border-[#2a231f]" : "hover:bg-[#12100e]"
                  }`}
                >
                  {/* Character picker — on hover or when active */}
                  <div className={`absolute -left-48 top-4 w-40 opacity-0 group-hover:opacity-100 transition-opacity ${isBlockActive ? "opacity-100" : ""}`}>
                    <Select
                      value={block.characterId || "narrator"}
                      onValueChange={(val) => updateBlockCharacter(block.id, val === "narrator" ? "" : val)}
                    >
                      <SelectTrigger className="h-8 text-xs bg-sidebar border-border">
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

                  {/* Voice label when block is active */}
                  {isBlockActive && (isCustomVoice || (isNarratorBlock && narratorVoiceName)) && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                      {isNarratorBlock
                        ? <><BookOpen className="w-3 h-3" /> Narrator · {narratorVoiceName}</>
                        : <><Mic className="w-3 h-3 text-primary" /> {customVoices.find((v) => v.id === effectiveVoiceId)?.name ?? "Custom voice"}</>}
                    </div>
                  )}

                  {/* Text */}
                  <div
                    className="cursor-pointer"
                    onClick={() => { if (!isPlaying) advanceTo(bIdx, 0); }}
                  >
                    {isCustomVoice ? (
                      <span className={`transition-colors duration-300 ${isBlockActive ? "text-primary font-medium" : ""}`}>
                        {block.text}
                      </span>
                    ) : (
                      block.sentences.map((sentence, sIdx) => {
                        const isSentenceActive = isBlockActive && currentSentenceIndex === sIdx;
                        return (
                          <span
                            key={sIdx}
                            className={`transition-colors duration-300 ${
                              isSentenceActive
                                ? "text-primary font-medium bg-primary/10 rounded px-1"
                                : isBlockActive && sIdx < currentSentenceIndex
                                ? "text-[#8b7e71]"
                                : ""
                            }`}
                          >
                            {sentence}{" "}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Floating playback bar ────────────────────────────────────────── */}
      {activeFile.type === "text" && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 bg-sidebar/95 backdrop-blur-md border border-border/80 rounded-full px-3 py-2 shadow-2xl shadow-black/60">
          {/* Rewind */}
          <Button
            variant="ghost"
            size="icon"
            onClick={skipBack}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-foreground hover:bg-white/10"
            title="Previous block"
            data-testid="btn-rewind"
          >
            <SkipBack className="w-4 h-4" />
          </Button>

          {/* Play / Pause — bigger */}
          {!isPlaying ? (
            <Button
              size="icon"
              onClick={play}
              className="rounded-full w-12 h-12 shadow-lg shadow-primary/30 shrink-0"
              title="Play"
              data-testid="btn-play"
            >
              <Play className="w-5 h-5 fill-current" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={pause}
              className="rounded-full w-12 h-12 shadow-lg shadow-primary/30 shrink-0"
              title="Pause"
              data-testid="btn-pause"
            >
              <Pause className="w-5 h-5 fill-current" />
            </Button>
          )}

          {/* Stop */}
          <Button
            variant="ghost"
            size="icon"
            onClick={stop}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title="Stop"
            data-testid="btn-stop"
          >
            <Square className="w-4 h-4 fill-current" />
          </Button>

          {/* Fast-forward */}
          <Button
            variant="ghost"
            size="icon"
            onClick={skipForward}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-foreground hover:bg-white/10"
            title="Next block"
            data-testid="btn-forward"
          >
            <SkipForward className="w-4 h-4" />
          </Button>

          {/* Separator + progress */}
          <div className="w-px h-6 bg-border mx-1" />
          <span className="text-xs text-muted-foreground pr-2 tabular-nums">
            {currentBlockIndex + 1} / {activeFile.blocks.length}
          </span>
        </div>
      )}

      <AutoDetectPanel open={detectPanelOpen} onClose={() => setDetectPanelOpen(false)} />
    </div>
  );
}
