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

// ── Quoted-segment parser ─────────────────────────────────────────────────────
// Splits a block of text into alternating non-quoted / quoted runs.
// Handles straight "…", curly "…" / "…", and 'guillemet-style' single quotes.
interface TextSegment {
  text: string;
  isQuoted: boolean;
}

function parseQuotedSegments(raw: string): TextSegment[] {
  const segments: TextSegment[] = [];
  // Matches anything wrapped in straight or curly double-quotes.
  // Single-quote / apostrophe is intentionally excluded to avoid
  // breaking contractions like "don't".
  const re = /[\u201C\u201E"]([\s\S]*?)[\u201D\u201F"]/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(raw)) !== null) {
    // Non-quoted text before this match
    if (m.index > lastIdx) {
      const non = raw.slice(lastIdx, m.index).trim();
      if (non) segments.push({ text: non, isQuoted: false });
    }
    // Quoted text (strip the quote characters, keep interior)
    const inner = m[1].trim();
    if (inner) segments.push({ text: inner, isQuoted: true });
    lastIdx = m.index + m[0].length;
  }

  // Remaining non-quoted tail
  if (lastIdx < raw.length) {
    const rem = raw.slice(lastIdx).trim();
    if (rem) segments.push({ text: rem, isQuoted: false });
  }

  // If there are no quote marks at all, treat the whole block as non-quoted narrator text
  if (segments.length === 0) segments.push({ text: raw.trim(), isQuoted: false });

  return segments.filter((s) => s.text.length > 0);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function getBlockSegments(blockText: string): TextSegment[] {
  return parseQuotedSegments(blockText);
}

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

  // ── Refs mirror reactive state so async callbacks never go stale ──────────
  const isReadingRef = useRef(false);
  const blockIdxRef = useRef(0);
  const segmentIdxRef = useRef(0);           // replaces sentenceIdx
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

  const cancelCurrent = () => {
    window.speechSynthesis.cancel();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current = null;
    }
  };

  // ── Resolve which voice to use for a given segment ────────────────────────
  // Rule: quoted text → character voice (if block has one assigned).
  //       everything else → narrator voice.
  const resolveVoiceId = (block: ActiveFile["blocks"][number], segment: TextSegment): string => {
    const character = charactersRef.current.find((c) => c.id === block.characterId);
    if (segment.isQuoted && character?.voiceProfileId) return character.voiceProfileId;
    return narratorVoiceIdRef.current || "";
  };

  // ── Core reading loop — reads from refs only ──────────────────────────────
  const readNext = async () => {
    if (!isReadingRef.current) return;
    const file = activeFileRef.current;
    if (!file || file.type === "comic") return;

    const bi = blockIdxRef.current;
    const si = segmentIdxRef.current;

    if (bi >= file.blocks.length) { stop(); return; }

    const block = file.blocks[bi];
    document.getElementById(`block-${block.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });

    const segments = getBlockSegments(block.text);

    if (si >= segments.length) {
      advanceTo(bi + 1, 0);
      setTimeout(readNext, 10);
      return;
    }

    const segment = segments[si];
    const voiceId = resolveVoiceId(block, segment);

    // ── Custom audio (plays the full recording for this segment) ──────────
    if (voiceId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(voiceId);
      if (url) {
        const audio = new Audio(url);
        audio.playbackRate = Math.max(0.5, Math.min(speedRef.current, 4));
        customAudioRef.current = audio;
        audio.play().catch(() => {});
        const advance = () => {
          customAudioRef.current = null;
          if (isReadingRef.current) { advanceTo(bi, si + 1); setTimeout(readNext, 80); }
        };
        audio.onended = advance;
        audio.onerror = advance;
      } else {
        advanceTo(bi, si + 1);
        setTimeout(readNext, 10);
      }
      return;
    }

    // ── Browser TTS ───────────────────────────────────────────────────────
    let profile = VOICE_PROFILES.find((v) => v.id === voiceId);
    // Fallback to any neutral profile when voice not found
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
      if (isReadingRef.current) { advanceTo(bi, si + 1); setTimeout(readNext, 10); }
    };
    utterance.onerror = (e) => {
      if (isReadingRef.current && e.error !== "canceled") { advanceTo(bi, si + 1); setTimeout(readNext, 10); }
    };

    window.speechSynthesis.speak(utterance);
  };

  // ── Playback state ────────────────────────────────────────────────────────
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
    saveTimerRef.current = setTimeout(() => saveProgress(), 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [currentBlockIndex, activeFile]);

  useEffect(() => () => { cancelCurrent(); saveProgress(); }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { const parsed = await parseFile(file); setActiveFile(parsed); }
    catch { alert("Failed to parse file. Please try a .txt, .pdf, or .cbz/.cbr file."); }
  };

  const narratorLabel = () => {
    if (!narratorVoiceId) return "Default TTS";
    if (narratorVoiceId.startsWith("custom-")) return customVoices.find((v) => v.id === narratorVoiceId)?.name ?? "Custom";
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
        <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".txt,.pdf,.cbz,.cbr" />
      </div>
    );
  }

  // ── Reader screen ─────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen max-h-screen overflow-hidden">
      {/* Top toolbar */}
      <header className="shrink-0 h-14 border-b border-border bg-sidebar/80 backdrop-blur-md flex items-center justify-between px-5 z-10 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-base font-serif text-primary font-medium truncate max-w-[220px]">{activeFile.name}</h2>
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
            <Button variant="outline" size="sm" onClick={() => setDetectPanelOpen(true)}
              className="gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:text-primary h-8" data-testid="btn-auto-detect">
              <Sparkles className="w-3.5 h-3.5" /> Auto-detect
            </Button>
            <div className="flex items-center gap-2 w-36">
              <span className="text-xs text-muted-foreground whitespace-nowrap">{speed.toFixed(1)}x</span>
              <Slider value={[speed]} min={0.5} max={2.5} step={0.1} onValueChange={(v) => setSpeed(v[0])} className="flex-1" />
            </div>
          </div>
        )}
      </header>

      {/* Content */}
      <div className="flex-1 overflow-auto bg-[#0a0908] relative scroll-smooth" ref={readerRef}>
        {activeFile.type === "comic" ? (
          <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col items-center gap-8">
            {activeFile.pages?.map((page, i) => (
              <img key={i} src={page} alt={`Page ${i + 1}`} className="max-w-full h-auto rounded shadow-2xl" loading="lazy" />
            ))}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto py-16 px-8 md:px-16 pb-32 font-serif text-lg leading-[1.8] text-[#d4c8b8] selection:bg-primary/30">
            {activeFile.blocks.map((block, bIdx) => {
              const isBlockActive = currentBlockIndex === bIdx;
              const assignedChar = characters.find((c) => c.id === block.characterId);
              const segments = getBlockSegments(block.text);

              return (
                <div
                  key={block.id}
                  id={`block-${block.id}`}
                  className={`group relative mb-8 rounded-r-lg transition-all duration-200 p-4 pr-4 -mr-4 ${
                    isBlockActive ? "bg-[#151210] shadow-xl" : "hover:bg-[#12100e]"
                  }`}
                  style={assignedChar
                    ? { borderLeft: `3px solid ${assignedChar.color}`, paddingLeft: "1.25rem", marginLeft: "-3px" }
                    : { borderLeft: "3px solid transparent", paddingLeft: "1.25rem", marginLeft: "-3px" }
                  }
                >
                  {/* Character avatar — floats left on hover / active */}
                  {assignedChar?.avatarDataUrl && (
                    <div className={`absolute top-3 transition-all duration-200 ${
                      isBlockActive ? "opacity-100 -left-12" : "opacity-0 group-hover:opacity-100 -left-12"
                    }`}>
                      <div className="w-8 h-8 rounded-full overflow-hidden"
                        style={{ boxShadow: `0 0 0 2px ${assignedChar.color}` }}>
                        <img src={assignedChar.avatarDataUrl} alt={assignedChar.name} className="w-full h-full object-cover" />
                      </div>
                    </div>
                  )}

                  {/* Character picker */}
                  <div className={`absolute top-3 w-40 transition-opacity ${
                    assignedChar?.avatarDataUrl ? "-left-56" : "-left-44"
                  } opacity-0 group-hover:opacity-100 ${isBlockActive ? "opacity-100" : ""}`}>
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

                  {/* Block text rendered as segments */}
                  <div className="cursor-pointer" onClick={() => { if (!isPlaying) advanceTo(bIdx, 0); }}>
                    {segments.map((seg, sIdx) => {
                      const isActive = isBlockActive && currentSentenceIndex === sIdx;
                      const isPast  = isBlockActive && sIdx < currentSentenceIndex;

                      if (seg.isQuoted && assignedChar) {
                        // Quoted — character voice: highlight in character color
                        return (
                          <span
                            key={sIdx}
                            className={`transition-colors duration-200 rounded-sm ${isActive ? "font-medium" : ""} ${isPast ? "opacity-50" : ""}`}
                            style={isActive
                              ? { color: assignedChar.color, backgroundColor: `${assignedChar.color}18`, paddingLeft: "2px", paddingRight: "2px" }
                              : { color: assignedChar.color + "cc" }
                            }
                          >
                            &ldquo;{seg.text}&rdquo;{" "}
                          </span>
                        );
                      }

                      // Non-quoted — narrator voice
                      return (
                        <span
                          key={sIdx}
                          className={`transition-colors duration-300 ${
                            isActive ? "text-primary font-medium bg-primary/10 rounded px-1"
                              : isPast ? "text-[#8b7e71]" : ""
                          }`}
                        >
                          {seg.text}{" "}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Floating playback bar ─────────────────────────────────────────── */}
      {activeFile.type === "text" && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 bg-sidebar/95 backdrop-blur-md border border-border/80 rounded-full px-3 py-2 shadow-2xl shadow-black/60">
          <Button variant="ghost" size="icon" onClick={skipBack}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-foreground hover:bg-white/10"
            title="Previous block" data-testid="btn-rewind">
            <SkipBack className="w-4 h-4" />
          </Button>

          {!isPlaying ? (
            <Button size="icon" onClick={play}
              className="rounded-full w-12 h-12 shadow-lg shadow-primary/30 shrink-0"
              title="Play" data-testid="btn-play">
              <Play className="w-5 h-5 fill-current" />
            </Button>
          ) : (
            <Button size="icon" onClick={pause}
              className="rounded-full w-12 h-12 shadow-lg shadow-primary/30 shrink-0"
              title="Pause" data-testid="btn-pause">
              <Pause className="w-5 h-5 fill-current" />
            </Button>
          )}

          <Button variant="ghost" size="icon" onClick={stop}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title="Stop" data-testid="btn-stop">
            <Square className="w-4 h-4 fill-current" />
          </Button>

          <Button variant="ghost" size="icon" onClick={skipForward}
            className="rounded-full w-9 h-9 text-muted-foreground hover:text-foreground hover:bg-white/10"
            title="Next block" data-testid="btn-forward">
            <SkipForward className="w-4 h-4" />
          </Button>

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
