import { useRef, useState, type ReactNode } from "react";
import { useStory, ReadingSession, Character } from "@/hooks/use-story-store";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { getFishVoices, isElevenLabsVoice, getElevenLabsVoiceLabel, resolveElevenLabsVoiceId } from "@/data/elevenlabsVoices";
import { resizeAvatarToDataUrl } from "@/lib/avatar-utils";
import { getVoiceObjectURL } from "@/lib/voice-storage";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Trash2, Mic, BookOpen, Play, Square, Camera, ChevronDown, Plus, Book } from "lucide-react";

const PRESET_COLORS = [
  "#e53e3e", "#dd6b20", "#d69e2e", "#38a169",
  "#3182ce", "#805ad5", "#d53f8c", "#00b5d8",
  "#2b6cb0", "#38b2ac", "#f6ad55", "#6b46c1",
  "#d2b48c", "#808080", "#ffffff" // Added new colors here
];

const PREVIEW_PHRASE = "I am the voice you have chosen. Prepare yourself.";

function VoiceSelect({ value, onValueChange, onPreviewVoice, placeholder = "Select a voice...", testId }: {
  value: string; onValueChange: (v: string) => void; onPreviewVoice?: (voiceProfileId: string) => void; placeholder?: string; testId?: string;
}) {
  const { customVoices } = useStory();
  const fishVoices = getFishVoices();

  const renderVoiceRow = (id: string, label: React.ReactNode) => (
    <SelectItem key={id} value={id}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm leading-tight">{label}</span>
        {onPreviewVoice && (
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground transition hover:border-border hover:text-primary"
            onClick={(event) => {
              event.stopPropagation();
              event.preventDefault();
              onPreviewVoice(id);
            }}
            title={`Preview ${typeof label === "string" ? label : "voice"}`}
          >
            <Play className="w-4 h-4" />
          </button>
        )}
      </div>
    </SelectItem>
  );

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="bg-input border-border" data-testid={testId}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {fishVoices.length > 0 && (
          <>
            <div className="px-2 py-1.5 text-xs font-semibold text-amber-500">Fish Audio Voices</div>
            {fishVoices.map((voice) => renderVoiceRow(voice.id, voice.label))}
            <Separator className="my-1" />
          </>
        )}
        {customVoices.length > 0 && (
          <>
            <div className="px-2 py-1.5 text-xs font-semibold text-primary flex items-center gap-1.5">
              <Mic className="w-3 h-3" /> Your Custom Voices
            </div>
            {customVoices.map((v) => renderVoiceRow(v.id, <><Mic className="w-3 h-3 text-primary shrink-0" />{v.name}</>))}
            <Separator className="my-1" />
          </>
        )}
        {(["villain-male","villain-female","hero-male","hero-female","neutral-male","neutral-female"] as const).map((cat) => {
          const group = VOICE_PROFILES.filter((v) => v.category === cat);
          if (!group.length) return null;
          const label = cat.replace("-", " — ").replace(/\b\w/g, (c) => c.toUpperCase());
          return (
            <div key={cat}>
              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{label}</div>
              {group.map((v) => renderVoiceRow(v.id, <>{v.name} <span className="text-muted-foreground text-xs">({v.archetype})</span></>))}
            </div>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function useVoicePreview() {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    window.speechSynthesis.cancel();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setPlayingId(null);
  };

  const preview = async (id: string, voiceProfileId: string) => {
    stop();
    if (playingId === id) return;
    if (voiceProfileId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(voiceProfileId);
      if (!url) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingId(id);
      audio.play();
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => setPlayingId(null);
      return;
    }

    if (isElevenLabsVoice(voiceProfileId)) {
      try {
        const referenceId = resolveElevenLabsVoiceId(voiceProfileId) ?? voiceProfileId;
        const resp = await fetch("/api/tts/fish-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: PREVIEW_PHRASE, reference_id: referenceId }),
        });
        if (!resp.ok) {
          console.error("ElevenLabs preview failed", await resp.text());
          return;
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        setPlayingId(id);
        audio.play().catch(() => {});
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPlayingId(null);
        };
        audio.onerror = () => setPlayingId(null);
      } catch (err) {
        console.error("Failed to preview ElevenLabs voice", err);
      }
      return;
    }

    const profile = VOICE_PROFILES.find((v) => v.id === voiceProfileId);
    if (!profile) return;
    const utterance = new SpeechSynthesisUtterance(PREVIEW_PHRASE);
    utterance.pitch = profile.pitch;
    utterance.rate = profile.rate;
    utterance.volume = profile.volume;
    const voices = window.speechSynthesis.getVoices();
    const genderMatch = voices.find(
      (v) => v.lang.startsWith("en") &&
        (profile.preferredGender === "male"
          ? /david|mark|daniel|james|male/i.test(v.name)
          : /samantha|victoria|karen|female|woman/i.test(v.name))
    );
    utterance.voice = genderMatch ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
    utterance.onend = () => setPlayingId(null);
    utterance.onerror = () => setPlayingId(null);
    setPlayingId(id);
    window.speechSynthesis.speak(utterance);
  };

  return { playingId, preview, stop };
}

export default function Characters() {
  const { 
    characters, addCharacter, removeCharacter, updateCharacter, updateCharacterAvatar, 
    customVoices, narratorVoiceId, setNarratorVoice, sessions, activeFile, resumeSession 
  } = useStory();
  const { playingId, preview, stop } = useVoicePreview();

  const [name, setName] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);
  
  // Book filtering logic states
  const [selectedSessionId, setSelectedSessionId] = useState<string>(() => {
    if (activeFile) {
      const currentSes = sessions.find(s => s.fileName === activeFile.name);
      if (currentSes) return currentSes.id;
    }
    return sessions[0]?.id || "global";
  });
  const [newBookName, setNewBookName] = useState("");
  const fishVoices = getFishVoices();

  // Avatar upload references
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const pendingAvatarCharId = useRef<string | null>(null);

  const handleAvatarClick = (charId: string) => {
    pendingAvatarCharId.current = charId;
    avatarInputRef.current?.click();
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingAvatarCharId.current) return;
    try {
      const { small, full } = await resizeAvatarToDataUrl(file);
      updateCharacterAvatar(pendingAvatarCharId.current, small, full);
    } catch { /* ignore */ }
    e.target.value = "";
    pendingAvatarCharId.current = null;
  };

  const handleAdd = () => {
    if (name && voiceId) {
      addCharacter({ name, voiceProfileId: voiceId, color });
      setName(""); setVoiceId("");
    }
  };

  const handleAddBook = () => {
    if (!newBookName.trim()) return;
    
    // Create a mock active session frame via local injection array or save engine
    const targetSessionId = crypto.randomUUID();
    const mockSession: ReadingSession = {
      id: targetSessionId,
      fileName: `${newBookName.trim()}.txt`,
      fileType: "text",
      storedText: "Start writing here...",
      totalBlocks: 1,
      lastBlockIndex: 0,
      progressPercent: 0,
      blockAssignmentsByIndex: {},
      characterSnapshot: [],
      narratorVoiceId: "",
      startedAt: new Date().toISOString(),
      lastReadAt: new Date().toISOString()
    };

    // Inject via existing local engine context array hook mapping or assign active file directly
    resumeSession(mockSession);
    setSelectedSessionId(targetSessionId);
    setNewBookName("");
  };

  // Determine active dynamic filtering scope
  const currentSession = sessions.find(s => s.id === selectedSessionId);
  
  const displayedCharacters = characters.filter((char) => {
    if (selectedSessionId === "global") return true;
    if (!currentSession) return false;
    
    // Character is visible if assigned in a reading frame block or pre-configured in snapshot array structure
    const isAssignedInBlocks = Object.values(currentSession.blockAssignmentsByIndex).includes(char.id);
    const isInSnapshot = currentSession.characterSnapshot.some(snap => snap.id === char.id);
    return isAssignedInBlocks || isInSnapshot || currentSession.characterSnapshot.length === 0;
  });

  const getVoiceName = (vpId: string) => {
    if (!vpId) return "Default TTS";
    if (vpId.startsWith("custom-")) return customVoices.find((v) => v.id === vpId)?.name ?? "Custom Voice";
    if (isElevenLabsVoice(vpId)) return getElevenLabsVoiceLabel(vpId) ?? "ElevenLabs Voice";
    return VOICE_PROFILES.find((v) => v.id === vpId)?.name ?? "Unknown";
  };

  const getVoiceTag = (vpId: string) => {
    if (!vpId || vpId.startsWith("custom-")) return "";
    if (isElevenLabsVoice(vpId)) return "Fish Audio";
    return VOICE_PROFILES.find((v) => v.id === vpId)?.archetype ?? "";
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Hidden avatar input shared across all characters */}
      <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFile} />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-serif font-bold mb-2">Characters & Books</h1>
          <p className="text-muted-foreground">Manage character casting scopes organized cleanly by your book lines.</p>
        </div>
      </div>

      {/* Book Context Controller Row */}
      <Card className="mb-8 border-border bg-card/60 backdrop-blur">
        <CardContent className="p-4 flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 space-y-2 w-full">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Book className="w-3.5 h-3.5" /> Select Active Book Target
            </label>
            <Select value={selectedSessionId} onValueChange={(val) => {
              setSelectedSessionId(val);
              const targetSes = sessions.find(s => s.id === val);
              if (targetSes) resumeSession(targetSes);
            }}>
              <SelectTrigger className="bg-input border-border">
                <SelectValue placeholder="Select active book view scope..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="global">All Universal Profiles (Unfiltered pool)</SelectItem>
                <Separator className="my-1" />
                {sessions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.fileName.replace(/\.(txt|comic|md)$/i, '')} ({s.progressPercent}% read)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          <div className="flex-1 space-y-2 w-full">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> Start New Book Line
            </label>
            <div className="flex gap-2">
              <Input 
                value={newBookName} 
                onChange={(e) => setNewBookName(e.target.value)} 
                placeholder="e.g. Jamal & Shanice Vol 2"
                className="bg-input border-border"
                onKeyDown={(e) => e.key === "Enter" && handleAddBook()}
              />
              <Button onClick={handleAddBook} disabled={!newBookName.trim()} variant="secondary">
                Create
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Narrator row */}
      <div className="mb-8">
        <h2 className="text-xl font-serif font-semibold mb-3 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-muted-foreground" /> Narrator Voice
        </h2>
        <Card className="border-border bg-card">
          <CardContent className="pt-5 pb-5">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1 space-y-1">
                <p className="text-sm font-medium text-foreground">Narrator</p>
                <p className="text-xs text-muted-foreground">Voices all text not assigned to a specific character inside this project scope.</p>
              </div>
              <div className="flex items-center gap-2">
                {narratorVoiceId && (
                  <Button
                    variant="outline" size="icon"
                    className={`border-border shrink-0 transition-colors ${playingId === "narrator" ? "border-primary text-primary bg-primary/10" : "hover:border-primary/50 hover:text-primary"}`}
                    onClick={() => playingId === "narrator" ? stop() : preview("narrator", narratorVoiceId)}
                    title="Preview narrator voice" data-testid="btn-preview-narrator"
                  >
                    {playingId === "narrator" ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4" />}
                  </Button>
                )}
                <div className="md:w-64">
                  <Select value={narratorVoiceId || "__default__"} onValueChange={(v) => { stop(); setNarratorVoice(v === "__default__" ? "" : v); }}>
                    <SelectTrigger className="bg-input border-border" data-testid="select-narrator-voice">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value="__default__"><span className="text-muted-foreground">Default (system TTS)</span></SelectItem>
                      <Separator className="my-1" />
                      {fishVoices.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-xs font-semibold text-amber-500">Fish Audio Voices</div>
                          {fishVoices.map((voice) => (
                            <SelectItem key={voice.id} value={voice.id}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">{voice.label}</span>
                                <button
                                  type="button"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground transition hover:border-border hover:text-primary"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    event.preventDefault();
                                    preview(voice.id, voice.id);
                                  }}
                                  title={`Preview ${voice.label}`}
                                >
                                  <Play className="w-4 h-4" />
                                </button>
                              </div>
                            </SelectItem>
                          ))}
                          <Separator className="my-1" />
                        </>
                      )}
                      {customVoices.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-xs font-semibold text-primary flex items-center gap-1.5">
                            <Mic className="w-3 h-3" /> Your Custom Voices
                          </div>
                          {customVoices.map((v) => (
                            <SelectItem key={v.id} value={v.id}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 truncate"><Mic className="w-3 h-3 text-primary shrink-0" />{v.name}</span>
                                <button
                                  type="button"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground transition hover:border-border hover:text-primary"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    event.preventDefault();
                                    preview(v.id, v.id);
                                  }}
                                  title={`Preview ${v.name}`}
                                >
                                  <Play className="w-4 h-4" />
                                </button>
                              </div>
                            </SelectItem>
                          ))}
                          <Separator className="my-1" />
                        </>
                      )}
                      {(["neutral-male","neutral-female","hero-male","hero-female","villain-male","villain-female"] as const).map((cat) => {
                        const group = VOICE_PROFILES.filter((v) => v.category === cat);
                        if (!group.length) return null;
                        const label = cat.replace("-", " — ").replace(/\b\w/g, (c) => c.toUpperCase());
                        return (
                          <div key={cat}>
                            <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{label}</div>
                            {group.map((v) => (
                              <SelectItem key={v.id} value={v.id}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate">{v.name} <span className="text-muted-foreground text-xs">({v.archetype})</span></span>
                                  <button
                                    type="button"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground transition hover:border-border hover:text-primary"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      event.preventDefault();
                                      preview(v.id, v.id);
                                    }}
                                    title={`Preview ${v.name}`}
                                  >
                                    <Play className="w-4 h-4" />
                                  </button>
                                </div>
                              </SelectItem>
                            ))}
                          </div>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            {narratorVoiceId && (
              <div className="mt-3 pt-3 border-t border-border flex items-center gap-2 text-xs text-muted-foreground">
                {narratorVoiceId.startsWith("custom-") && <Mic className="w-3 h-3 text-primary" />}
                Narrator using: <span className="text-foreground font-medium">{getVoiceName(narratorVoiceId)}</span>
                {getVoiceTag(narratorVoiceId) && <span className="text-muted-foreground/60">· {getVoiceTag(narratorVoiceId)}</span>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add character form */}
      <Card className="mb-10 border-border bg-card">
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Character Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. The Joker"
                className="bg-input border-border" onKeyDown={(e) => e.key === "Enter" && handleAdd()} data-testid="input-character-name" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Voice Profile</label>
              <VoiceSelect
                value={voiceId}
                onValueChange={setVoiceId}
                onPreviewVoice={(voiceProfileId) => void preview(voiceProfileId, voiceProfileId)}
                testId="select-voice"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform ${color === c ? "scale-125 ring-2 ring-white/40 ring-offset-1 ring-offset-card" : "hover:scale-110"}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
          <Button onClick={handleAdd} disabled={!name || !voiceId} className="w-full md:w-auto" data-testid="btn-add-character">
            Add Character to Cast
          </Button>
        </CardContent>
      </Card>

      {/* Cast list */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-xl font-serif font-semibold">
            {selectedSessionId === "global" ? "Universal Cast" : "Active Book Cast List"}
          </h2>
          <span className="text-xs font-mono text-muted-foreground bg-input/50 px-2 py-0.5 rounded border border-border">
            Showing: {displayedCharacters.length}
          </span>
        </div>
        
        {displayedCharacters.length === 0 ? (
          <p className="text-muted-foreground italic bg-input/10 border border-dashed border-border rounded-lg p-6 text-center">
            No characters mapped inside this specific book line context yet. Choose another book scope or insert a new member above!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedCharacters.map((c) => {
              const isCustom = c.voiceProfileId.startsWith("custom-");
              const isThisPlaying = playingId === c.id;

              return (
                <Card key={c.id}
                  className={`bg-card border-border transition-colors ${isThisPlaying ? "border-primary/50 bg-[#151210]" : ""}`}
                  data-testid={`character-card-${c.id}`}>
                  <CardContent className="p-4 flex items-center gap-3">

                    {/* Avatar circle */}
                    <div className="relative shrink-0 group/avatar cursor-pointer" onClick={() => handleAvatarClick(c.id)} title="Click to change photo">
                      <div
                        className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center text-sm font-bold text-white select-none"
                        style={{ backgroundColor: c.avatarDataUrl ? "transparent" : c.color, boxShadow: `0 0 0 2px ${c.color}` }}
                      >
                        {c.avatarDataUrl
                          ? <img src={c.avatarDataUrl} alt={c.name} className="w-full h-full object-cover" />
                          : c.name.charAt(0).toUpperCase()
                        }
                      </div>
                      {/* Camera overlay on hover */}
                      <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity">
                        <Camera className="w-4 h-4 text-white" />
                      </div>
                    </div>

                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                        {isCustom && <Mic className="w-3 h-3 text-primary shrink-0" />}
                        {getVoiceName(c.voiceProfileId)}
                        {getVoiceTag(c.voiceProfileId) && <span className="text-muted-foreground/60">· {getVoiceTag(c.voiceProfileId)}</span>}
                      </p>
                    </div>

                    {/* Preview */}
                    {c.voiceProfileId && (
                      <Button variant="ghost" size="icon"
                        className={`shrink-0 transition-colors ${isThisPlaying ? "text-primary bg-primary/10 hover:bg-primary/20" : "text-muted-foreground hover:text-primary"}`}
                        onClick={() => isThisPlaying ? stop() : preview(c.id, c.voiceProfileId)}
                        title={isThisPlaying ? "Stop preview" : "Preview voice"} data-testid={`btn-preview-char-${c.id}`}>
                        {isThisPlaying ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4" />}
                      </Button>
                    )}

                    {/* Delete */}
                    <Button variant="ghost" size="icon" className="shrink-0"
                      onClick={() => { if (isThisPlaying) stop(); removeCharacter(c.id); }}
                      data-testid={`btn-remove-${c.id}`}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </CardContent>
                  <CardContent className="pt-2 pb-4 border-t border-border">
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Voice</label>
                        <VoiceSelect
                          value={c.voiceProfileId}
                          onValueChange={(value) => updateCharacter(c.id, { voiceProfileId: value })}
                          onPreviewVoice={(voiceProfileId) => void preview(c.id, voiceProfileId)}
                          placeholder="Choose a voice"
                          testId={`select-voice-${c.id}`}
                        />
                      </div>
                      
                      {/* Collapsible Color Palette Menu */}
                      <div>
                        <details className="group border border-border rounded-md bg-input/20 overflow-hidden transition-all duration-200">
                          <summary className="flex items-center justify-between p-2 text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground list-none select-none">
                            <div className="flex items-center gap-2">
                              <span 
                                className="w-3 h-3 rounded-full border border-white/10" 
                                style={{ backgroundColor: c.color || '#e53e3e' }} 
                              />
                              <span className="uppercase tracking-wider">Theme Color</span>
                            </div>
                            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/70 transition-transform duration-200 group-open:rotate-180" />
                          </summary>
                          
                          <div className="p-3 border-t border-border bg-black/10">
                            <div className="flex flex-wrap gap-2">
                              {PRESET_COLORS.map((swatch) => (
                                <button
                                  key={swatch}
                                  type="button"
                                  onClick={() => updateCharacter(c.id, { color: swatch })}
                                  className={`w-7 h-7 rounded-full border-2 transition ${c.color === swatch ? "border-white/80 scale-110 shadow-md" : "border-transparent hover:scale-105 hover:border-white/20"}`}
                                  style={{ backgroundColor: swatch }}
                                  aria-label={`Set ${c.name} color to ${swatch}`}
                                />
                              ))}
                            </div>
                          </div>
                        </details>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}