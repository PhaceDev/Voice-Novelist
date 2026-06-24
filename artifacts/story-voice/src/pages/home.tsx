import { useStory } from "@/hooks/use-story-store";
import { Button } from "@/components/ui/button";
import { Upload, Play, Square, Pause, Sparkles, Mic } from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { parseFile } from "@/lib/file-parser";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { getVoiceObjectURL } from "@/lib/voice-storage";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import AutoDetectPanel from "@/components/auto-detect-panel";

export default function Home() {
  const {
    activeFile, setActiveFile, updateBlockCharacter, characters, customVoices,
    isPlaying, isPaused, play, pause, stop,
    currentBlockIndex, currentSentenceIndex, setCurrentPosition,
    speed, setSpeed, saveProgress,
  } = useStory();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const isReadingRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const [detectPanelOpen, setDetectPanelOpen] = useState(false);

  // Sync playback state
  useEffect(() => {
    isReadingRef.current = isPlaying;
    if (isPlaying) {
      window.speechSynthesis.resume();
      if (customAudioRef.current?.paused) customAudioRef.current.play();
      readNext();
    } else if (isPaused) {
      window.speechSynthesis.pause();
      if (customAudioRef.current && !customAudioRef.current.paused) {
        customAudioRef.current.pause();
      }
    } else {
      window.speechSynthesis.cancel();
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current.currentTime = 0;
        customAudioRef.current = null;
      }
    }
  }, [isPlaying, isPaused]);

  // Debounced auto-save whenever reading position advances
  useEffect(() => {
    if (!activeFile || activeFile.type === "comic") return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => { saveProgress(); }, 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [currentBlockIndex, activeFile]);

  // Save + cleanup on unmount
  useEffect(() => {
    return () => {
      window.speechSynthesis.cancel();
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current = null;
      }
      saveProgress();
    };
  }, []);

  const readNext = async () => {
    if (!isReadingRef.current || !activeFile || activeFile.type === "comic") return;

    if (currentBlockIndex >= activeFile.blocks.length) {
      stop();
      return;
    }

    const currentBlock = activeFile.blocks[currentBlockIndex];

    // Scroll active block into view
    const blockEl = document.getElementById(`block-${currentBlock.id}`);
    if (blockEl) blockEl.scrollIntoView({ behavior: "smooth", block: "center" });

    const character = characters.find((c) => c.id === currentBlock.characterId);
    const voiceProfileId = character?.voiceProfileId ?? "";

    // ── Custom uploaded voice: play the audio file for the whole block ──
    if (voiceProfileId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(voiceProfileId);
      if (url) {
        const audio = new Audio(url);
        audio.playbackRate = Math.max(0.5, Math.min(speed, 4));
        customAudioRef.current = audio;
        audio.play().catch(() => {});
        audio.onended = () => {
          customAudioRef.current = null;
          if (isReadingRef.current) {
            setCurrentPosition(currentBlockIndex + 1, 0);
            setTimeout(readNext, 80);
          }
        };
        audio.onerror = () => {
          customAudioRef.current = null;
          if (isReadingRef.current) {
            setCurrentPosition(currentBlockIndex + 1, 0);
            setTimeout(readNext, 80);
          }
        };
      } else {
        // Audio not found — skip block
        setCurrentPosition(currentBlockIndex + 1, 0);
        setTimeout(readNext, 10);
      }
      return;
    }

    // ── Built-in TTS voice: sentence by sentence ──
    if (currentSentenceIndex >= currentBlock.sentences.length) {
      setCurrentPosition(currentBlockIndex + 1, 0);
      setTimeout(readNext, 10);
      return;
    }

    const sentence = currentBlock.sentences[currentSentenceIndex];
    let voiceProfile = VOICE_PROFILES.find((v) => v.id === voiceProfileId);
    if (!voiceProfile) {
      voiceProfile = VOICE_PROFILES.find(
        (v) => v.category === "neutral-male" || v.category === "neutral-female"
      )!;
    }

    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.pitch = voiceProfile?.pitch ?? 1;
    utterance.rate = (voiceProfile?.rate ?? 1) * speed;
    utterance.volume = voiceProfile?.volume ?? 1;

    const voices = window.speechSynthesis.getVoices();
    const genderMatch = voices.find(
      (v) =>
        v.lang.startsWith("en") &&
        (voiceProfile?.preferredGender === "male"
          ? /david|mark|daniel|james|male/i.test(v.name)
          : /samantha|victoria|karen|female|woman/i.test(v.name))
    );
    utterance.voice = genderMatch ?? voices.find((v) => v.lang.startsWith("en")) ?? null;

    utterance.onend = () => {
      if (isReadingRef.current) {
        setCurrentPosition(currentBlockIndex, currentSentenceIndex + 1);
        setTimeout(readNext, 10);
      }
    };
    utterance.onerror = (e) => {
      if (isReadingRef.current && e.error !== "canceled") {
        setCurrentPosition(currentBlockIndex, currentSentenceIndex + 1);
        setTimeout(readNext, 10);
      }
    };

    window.speechSynthesis.speak(utterance);
  };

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

  // ── Upload screen ──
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
          <Button
            size="lg"
            className="text-lg px-8 py-6 h-auto shadow-xl shadow-primary/20"
            data-testid="btn-upload"
          >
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

  // ── Reader screen ──
  return (
    <div className="flex flex-col h-screen max-h-screen overflow-hidden">
      {/* Toolbar */}
      <header className="shrink-0 h-16 border-b border-border bg-sidebar/80 backdrop-blur-md flex items-center justify-between px-6 z-10">
        <div className="flex items-center gap-4">
          <h2 className="text-xl font-serif text-primary font-medium truncate max-w-[280px]">
            {activeFile.name}
          </h2>
          {activeFile.type === "text" && (
            <span className="text-xs text-muted-foreground px-2 py-1 rounded bg-muted">
              {activeFile.blocks.length} blocks
            </span>
          )}
        </div>

        {activeFile.type === "text" && (
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetectPanelOpen(true)}
              className="gap-2 border-primary/30 text-primary hover:bg-primary/10 hover:text-primary"
              data-testid="btn-auto-detect"
            >
              <Sparkles className="w-4 h-4" />
              Auto-detect
            </Button>
            <div className="flex items-center gap-3 w-44">
              <span className="text-xs text-muted-foreground">Speed {speed.toFixed(1)}x</span>
              <Slider
                value={[speed]}
                min={0.5} max={2.5} step={0.1}
                onValueChange={(v) => setSpeed(v[0])}
                className="flex-1"
              />
            </div>
            <div className="flex items-center gap-2 bg-background p-1 rounded-lg border border-border shadow-sm">
              {!isPlaying ? (
                <Button variant="ghost" size="icon" onClick={play} data-testid="btn-play">
                  <Play className="w-5 h-5 text-primary fill-primary" />
                </Button>
              ) : (
                <Button variant="ghost" size="icon" onClick={pause} data-testid="btn-pause">
                  <Pause className="w-5 h-5 text-primary fill-primary" />
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={stop} data-testid="btn-stop">
                <Square className="w-4 h-4 text-muted-foreground hover:text-destructive fill-current" />
              </Button>
            </div>
          </div>
        )}
      </header>

      {/* Content */}
      <div className="flex-1 overflow-auto bg-[#0a0908] relative scroll-smooth" ref={readerRef}>
        {activeFile.type === "comic" ? (
          <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col items-center gap-8">
            {activeFile.pages?.map((page, i) => (
              <img
                key={i}
                src={page}
                alt={`Page ${i + 1}`}
                className="max-w-full h-auto rounded shadow-2xl"
                loading="lazy"
              />
            ))}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto py-16 px-8 md:px-12 font-serif text-lg leading-[1.8] text-[#d4c8b8] selection:bg-primary/30">
            {activeFile.blocks.map((block, bIdx) => {
              const isBlockActive = currentBlockIndex === bIdx;
              const assignedChar = characters.find((c) => c.id === block.characterId);
              const isCustomVoice = assignedChar?.voiceProfileId.startsWith("custom-");

              return (
                <div
                  key={block.id}
                  id={`block-${block.id}`}
                  className={`group relative mb-8 rounded-lg transition-colors p-4 -mx-4 ${
                    isBlockActive
                      ? "bg-[#151210] shadow-xl border border-[#2a231f]"
                      : "hover:bg-[#12100e]"
                  }`}
                >
                  {/* Character assignment — appears on hover or when active */}
                  <div
                    className={`absolute -left-48 top-4 w-40 opacity-0 group-hover:opacity-100 transition-opacity ${
                      isBlockActive ? "opacity-100" : ""
                    }`}
                  >
                    <Select
                      value={block.characterId || "narrator"}
                      onValueChange={(val) =>
                        updateBlockCharacter(block.id, val === "narrator" ? "" : val)
                      }
                    >
                      <SelectTrigger className="h-8 text-xs bg-sidebar border-border">
                        <div className="flex items-center gap-2 truncate">
                          {assignedChar ? (
                            <>
                              <div
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: assignedChar.color }}
                              />
                              <span className="truncate">{assignedChar.name}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Narrator</span>
                          )}
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="narrator">Narrator (Default)</SelectItem>
                        {characters.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            <div className="flex items-center gap-2">
                              <div
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: c.color }}
                              />
                              {c.name}
                              {c.voiceProfileId.startsWith("custom-") && (
                                <Mic className="w-3 h-3 text-primary" />
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Custom voice indicator */}
                  {isBlockActive && isCustomVoice && (
                    <div className="flex items-center gap-1.5 text-xs text-primary mb-2">
                      <Mic className="w-3 h-3" />
                      <span>Playing custom voice recording</span>
                    </div>
                  )}

                  {/* Text */}
                  <div
                    className="cursor-pointer"
                    onClick={() => {
                      if (!isPlaying) setCurrentPosition(bIdx, 0);
                    }}
                  >
                    {isCustomVoice ? (
                      // Custom voice: highlight the whole block at once
                      <span
                        className={`transition-colors duration-300 ${
                          isBlockActive ? "text-primary font-medium" : ""
                        }`}
                      >
                        {block.text}
                      </span>
                    ) : (
                      // TTS voice: sentence-level highlights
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

      <AutoDetectPanel
        open={detectPanelOpen}
        onClose={() => setDetectPanelOpen(false)}
      />
    </div>
  );
}
