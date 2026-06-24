import { useStory } from "@/hooks/use-story-store";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Trash2, Mic } from "lucide-react";

const PRESET_COLORS = [
  "#e53e3e", "#dd6b20", "#d69e2e", "#38a169",
  "#3182ce", "#805ad5", "#d53f8c", "#00b5d8",
];

export default function Characters() {
  const { characters, addCharacter, removeCharacter, customVoices } = useStory();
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
    if (voiceProfileId.startsWith("custom-")) {
      return customVoices.find((v) => v.id === voiceProfileId)?.name ?? "Custom Voice";
    }
    return VOICE_PROFILES.find((v) => v.id === voiceProfileId)?.name ?? "Unknown";
  };

  const getVoiceTag = (voiceProfileId: string) => {
    if (voiceProfileId.startsWith("custom-")) return "Custom";
    return VOICE_PROFILES.find((v) => v.id === voiceProfileId)?.archetype ?? "";
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-3xl font-serif font-bold mb-2">Characters</h1>
      <p className="text-muted-foreground mb-8">Create named characters and assign them a voice profile.</p>

      <Card className="mb-10 border-border bg-card">
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Name */}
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

            {/* Voice */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Voice Profile</label>
              <Select value={voiceId} onValueChange={setVoiceId}>
                <SelectTrigger className="bg-input border-border" data-testid="select-voice">
                  <SelectValue placeholder="Select a voice..." />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {/* Custom voices first */}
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
                  {/* Built-in voices grouped by category */}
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
            </div>
          </div>

          {/* Color */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform ${color === c ? "scale-125 ring-2 ring-white/40 ring-offset-1 ring-offset-card" : "hover:scale-110"}`}
                  style={{ backgroundColor: c }}
                  data-testid={`color-${c}`}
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

      <div className="space-y-4">
        <h2 className="text-xl font-serif font-semibold">Your Cast</h2>
        {characters.length === 0 ? (
          <p className="text-muted-foreground italic">No characters created yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map((c) => {
              const isCustom = c.voiceProfileId.startsWith("custom-");
              return (
                <Card key={c.id} className="bg-card border-border" data-testid={`character-card-${c.id}`}>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{c.name}</p>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                          {isCustom && <Mic className="w-3 h-3 text-primary shrink-0" />}
                          {getVoiceName(c.voiceProfileId)}
                          {getVoiceTag(c.voiceProfileId) && (
                            <span className="text-muted-foreground/60">· {getVoiceTag(c.voiceProfileId)}</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeCharacter(c.id)}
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
