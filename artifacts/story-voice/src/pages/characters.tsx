import { useStory } from "@/hooks/use-story-store";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Trash2 } from "lucide-react";

export default function Characters() {
  const { characters, addCharacter, removeCharacter } = useStory();
  const [name, setName] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [color, setColor] = useState("#880000");

  const handleAdd = () => {
    if (name && voiceId) {
      addCharacter({ name, voiceProfileId: voiceId, color });
      setName("");
      setVoiceId("");
    }
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-3xl font-serif font-bold mb-2">Characters</h1>
      <p className="text-muted-foreground mb-8">Create named characters and assign them a voice profile.</p>

      <Card className="mb-10 border-border bg-card">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="space-y-2">
              <label className="text-sm font-medium">Character Name</label>
              <Input 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                placeholder="e.g. The Joker" 
                className="bg-input border-border"
                data-testid="input-character-name"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium">Voice Profile</label>
              <Select value={voiceId} onValueChange={setVoiceId}>
                <SelectTrigger className="bg-input border-border" data-testid="select-voice">
                  <SelectValue placeholder="Select a voice..." />
                </SelectTrigger>
                <SelectContent>
                  {VOICE_PROFILES.map((v) => (
                    <SelectItem key={v.id} value={v.id}>{v.name} ({v.archetype})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={handleAdd} disabled={!name || !voiceId} data-testid="btn-add-character">
              Add Character
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-xl font-serif font-semibold">Your Cast</h2>
        {characters.length === 0 ? (
          <p className="text-muted-foreground italic">No characters created yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map((c) => {
              const voice = VOICE_PROFILES.find((v) => v.id === c.voiceProfileId);
              return (
                <Card key={c.id} className="bg-card border-border">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: c.color }} />
                      <div>
                        <p className="font-semibold text-foreground">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{voice?.name}</p>
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => removeCharacter(c.id)} data-testid={`btn-remove-${c.id}`}>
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
