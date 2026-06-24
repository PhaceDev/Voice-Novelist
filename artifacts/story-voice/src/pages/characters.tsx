import { useStory } from "@/hooks/use-story-store";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { useState, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Trash2, Mic, BookOpen, Play, Square } from "lucide-react";
import { getVoiceObjectURL } from "@/lib/voice-storage";

const PRESET_COLORS = [
  "#e53e3e", "#dd6b20", "#d69e2e", "#38a169",
  "#3182ce", "#805ad5", "#d53f8c", "#00b5d8",
];

const PREVIEW_PHRASE = "I am the voice you have chosen. Prepare yourself.";

function VoiceSelect({
  value,
  onValueChange,
  placeholder = "Select a voice...",
  testId,
}: {
  value: string;
  onValueChange: (v: string) => void;
  placeholder?: string;
  testId?: string;
}) {
  const { customVoices } = useStory();

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="bg-input border-border" data-testid={testId}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {customVoices.length > 0 && (
          <>
            <div className="px-2 py-1.5 text-xs font-semibold text-primary flex items-center gap-1.5">
              <Mic className="w-3 h-3" /> Your Custom Voices
            </div>
            {customVoices.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                <span className="flex items-center gap-2">
                  <Mic className="w-3 h-3 text-primary shrink-0" />
                  {v.name}
                </span>
              </SelectItem>
            ))}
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
              {group.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name} <span className="text-muted-foreground text-xs">({v.archetype})</span>
                </SelectItem>
              ))}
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
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  const preview = async (id: string, voiceProfileId: string) => {
    // Stop whatever is currently playing
    stop();

    if (playingId === id) return; // toggle off

    if (voiceProfileId.startsWith("custom-")) {
      const url = await getVoiceObjectURL(voiceProfileId);
      if (!url) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingId(id);
      audio.play();
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => setPlayingId(null);
    } else {
      const profile = VOICE_PROFILES.find((v) => v.id === voiceProfileId);
      if (!profile) return;
      const utterance = new SpeechSynthesisUtterance(PREVIEW_PHRASE);
      utterance.pitch = profile.pitch;
      utterance.rate = profile.rate;
      utterance.volume = profile.volume;
      const voices = window.speechSynthesis.getVoices();
      const genderMatch = voices.find(
        (v) =>
          v.lang.startsWith("en") &&
          (profile.preferredGender === "male"
            ? /david|mark|daniel|james|male/i.test(v.name)
            : /samantha|victoria|karen|female|woman/i.test(v.name))
      );
      utterance.voice = genderMatch ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
      utterance.onend = () => setPlayingId(null);
      utterance.onerror = () => setPlayingId(null);
      setPlayingId(id);
      window.speechSynthesis.speak(utterance);
    }
  };

  return { playingId, preview, stop };
}

export default function Characters() {
  const {
    characters, addCharacter, removeCharacter,
    customVoices, narratorVoiceId, setNarratorVoice,
  } = useStory();
  const { playingId, preview, stop } = useVoicePreview();

  const [name, setName] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);

  const handleAdd = () => {
    if (name && voiceId) {
      addCharacter({ name, voiceProfileId: voiceId, color });
      setName("");
      setVoiceId("");
    }
  };

  const getVoiceName = (voiceProfileId: string) => {
    if (!voiceProfileId) return "Default TTS";
    if (voiceProfileId.startsWith("custom-"))
      return customVoices.find((v) => v.id === voiceProfileId)?.name ?? "Custom Voice";
    return VOICE_PROFILES.find((v) => v.id === voiceProfileId)?.name ?? "Unknown";
  };

  const getVoiceTag = (voiceProfileId: string) => {
    if (!voiceProfileId || voiceProfileId.startsWith("custom-")) return "";
    return VOICE_PROFILES.find((v) => v.id === voiceProfileId)?.archetype ?? "";
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-3xl font-serif font-bold mb-2">Characters</h1>
      <p className="text-muted-foreground mb-8">Create named characters and assign them a voice profile.</p>

      {/* Narrator row */}
      <div className="mb-8">
        <h2 className="text-xl font-serif font-semibold mb-3 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-muted-foreground" />
          Narrator Voice
        </h2>
        <Card className="border-border bg-card">
          <CardContent className="pt-5 pb-5">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1 space-y-1">
                <p className="text-sm font-medium text-foreground">Narrator</p>
                <p className="text-xs text-muted-foreground">
                  Voices all text not assigned to a specific character. Defaults to system TTS if unset.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {/* Narrator preview button */}
                {narratorVoiceId && (
                  <Button
                    variant="outline"
                    size="icon"
                    className={`border-border shrink-0 transition-colors ${
                      playingId === "narrator"
                        ? "border-primary text-primary bg-primary/10"
                        : "hover:border-primary/50 hover:text-primary"
                    }`}
                    onClick={() =>
                      playingId === "narrator"
                        ? stop()
                        : preview("narrator", narratorVoiceId)
                    }
                    title="Preview narrator voice"
                    data-testid="btn-preview-narrator"
                  >
                    {playingId === "narrator"
                      ? <Square className="w-4 h-4 fill-current" />
                      : <Play className="w-4 h-4" />}
                  </Button>
                )}
                <div className="md:w-64">
                  <Select
                    value={narratorVoiceId || "__default__"}
                    onValueChange={(v) => {
                      stop();
                      setNarratorVoice(v === "__default__" ? "" : v);
                    }}
                  >
                    <SelectTrigger className="bg-input border-border" data-testid="select-narrator-voice">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value="__default__">
                        <span className="text-muted-foreground">Default (system TTS)</span>
                      </SelectItem>
                      <Separator className="my-1" />
                      {customVoices.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-xs font-semibold text-primary flex items-center gap-1.5">
                            <Mic className="w-3 h-3" /> Your Custom Voices
                          </div>
                          {customVoices.map((v) => (
                            <SelectItem key={v.id} value={v.id}>
                              <span className="flex items-center gap-2">
                                <Mic className="w-3 h-3 text-primary shrink-0" />
                                {v.name}
                              </span>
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
                              <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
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
                <span>
                  Narrator using:{" "}
                  <span className="text-foreground font-medium">{getVoiceName(narratorVoiceId)}</span>
                  {getVoiceTag(narratorVoiceId) && (
                    <span className="text-muted-foreground/60"> · {getVoiceTag(narratorVoiceId)}</span>
                  )}
                </span>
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
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. The Joker"
                className="bg-input border-border"
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                data-testid="input-character-name"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Voice Profile</label>
              <VoiceSelect value={voiceId} onValueChange={setVoiceId} testId="select-voice" />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    color === c
                      ? "scale-125 ring-2 ring-white/40 ring-offset-1 ring-offset-card"
                      : "hover:scale-110"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <Button
            onClick={handleAdd}
            disabled={!name || !voiceId}
            className="w-full md:w-auto"
            data-testid="btn-add-character"
          >
            Add Character
          </Button>
        </CardContent>
      </Card>

      {/* Cast list */}
      <div className="space-y-4">
        <h2 className="text-xl font-serif font-semibold">Your Cast</h2>
        {characters.length === 0 ? (
          <p className="text-muted-foreground italic">No characters created yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map((c) => {
              const isCustom = c.voiceProfileId.startsWith("custom-");
              const isThisPlaying = playingId === c.id;
              const hasVoice = !!c.voiceProfileId;

              return (
                <Card
                  key={c.id}
                  className={`bg-card border-border transition-colors ${
                    isThisPlaying ? "border-primary/50 bg-[#151210]" : ""
                  }`}
                  data-testid={`character-card-${c.id}`}
                >
                  <CardContent className="p-4 flex items-center gap-3">
                    {/* Color dot */}
                    <div
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.color }}
                    />

                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                        {isCustom && <Mic className="w-3 h-3 text-primary shrink-0" />}
                        {getVoiceName(c.voiceProfileId)}
                        {getVoiceTag(c.voiceProfileId) && (
                          <span className="text-muted-foreground/60">
                            · {getVoiceTag(c.voiceProfileId)}
                          </span>
                        )}
                      </p>
                    </div>

                    {/* Preview button */}
                    {hasVoice && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`shrink-0 transition-colors ${
                          isThisPlaying
                            ? "text-primary bg-primary/10 hover:bg-primary/20"
                            : "text-muted-foreground hover:text-primary"
                        }`}
                        onClick={() =>
                          isThisPlaying ? stop() : preview(c.id, c.voiceProfileId)
                        }
                        title={isThisPlaying ? "Stop preview" : "Preview voice"}
                        data-testid={`btn-preview-char-${c.id}`}
                      >
                        {isThisPlaying
                          ? <Square className="w-4 h-4 fill-current" />
                          : <Play className="w-4 h-4" />}
                      </Button>
                    )}

                    {/* Delete button */}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0"
                      onClick={() => {
                        if (isThisPlaying) stop();
                        removeCharacter(c.id);
                      }}
                      data-testid={`btn-remove-${c.id}`}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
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
