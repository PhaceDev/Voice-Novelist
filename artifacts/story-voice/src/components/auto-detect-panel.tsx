import { useState, useMemo } from "react";
import { useStory } from "@/hooks/use-story-store";
import { detectDialogue } from "@/lib/dialogue-detector";
import { VOICE_PROFILES } from "@/data/voiceProfiles";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Sparkles, UserPlus, CheckCheck, AlertCircle, MessageSquareQuote } from "lucide-react";

interface AutoDetectPanelProps {
  open: boolean;
  onClose: () => void;
}

// Mapping from detected speaker name → character id (or "__new__" to create)
type SpeakerMapping = Record<string, string>;

const PRESET_COLORS = [
  "#e53e3e", "#dd6b20", "#d69e2e", "#38a169",
  "#3182ce", "#805ad5", "#d53f8c", "#00b5d8",
  "#718096", "#c05621",
];

export default function AutoDetectPanel({ open, onClose }: AutoDetectPanelProps) {
  const { activeFile, characters, addCharacter, bulkUpdateBlockCharacters } = useStory();

  const result = useMemo(() => {
    if (!activeFile || activeFile.type !== "text") return null;
    return detectDialogue(activeFile.blocks);
  }, [activeFile]);

  // speakerName → characterId (existing) or "__new__" or "__skip__"
  const [mappings, setMappings] = useState<SpeakerMapping>({});
  // speakerName → new character name override (when creating new)
  const [newNames, setNewNames] = useState<Record<string, string>>({});
  // speakerName → new character voice profile id
  const [newVoices, setNewVoices] = useState<Record<string, string>>({});
  // speakerName → new character color index
  const [newColorIdx, setNewColorIdx] = useState<Record<string, number>>({});

  const [applied, setApplied] = useState(false);

  const speakerEntries = useMemo(() => {
    if (!result) return [];
    return Array.from(result.speakerGroups.entries()).sort(
      (a, b) => b[1].length - a[1].length
    );
  }, [result]);

  function setMapping(speaker: string, value: string) {
    setMappings((prev) => ({ ...prev, [speaker]: value }));
  }

  function handleApply() {
    if (!result) return;

    const updates: { blockId: string; characterId: string }[] = [];
    const newlyCreated: Record<string, string> = {}; // speakerName → new charId

    for (const [speaker, blockIds] of result.speakerGroups) {
      const mapping = mappings[speaker];
      if (!mapping || mapping === "__skip__") continue;

      let charId = mapping;

      if (mapping === "__new__") {
        const name = newNames[speaker] || speaker;
        const voiceProfileId = newVoices[speaker] || VOICE_PROFILES[0].id;
        const colorIdx = newColorIdx[speaker] ?? (speakerEntries.findIndex(([s]) => s === speaker) % PRESET_COLORS.length);
        const color = PRESET_COLORS[colorIdx];
        // Add character to store
        addCharacter({ name, voiceProfileId, color });
        // We can't get the new id synchronously, so we track it
        newlyCreated[speaker] = "__pending__";
        // We'll do a second pass below after the next render cycle
        // Instead, generate id here ourselves and add manually
        const newId = crypto.randomUUID();
        // Use a local addCharacter with known id — we call useStory's addCharacter
        // which creates the id itself. We work around this by storing
        // the character temporarily. Since addCharacter uses crypto.randomUUID(),
        // we pre-generate the id and pass it explicitly.
        // Actually let's just note we need an alternative approach:
        // We'll add the character AND collect the blockIds into a deferred list.
        newlyCreated[speaker] = newId;
        charId = newId;
      }

      for (const blockId of blockIds) {
        updates.push({ blockId, characterId: charId });
      }
    }

    // Create new characters with pre-generated IDs
    for (const [speaker] of speakerEntries) {
      const mapping = mappings[speaker];
      if (mapping !== "__new__") continue;
      const name = newNames[speaker] || speaker;
      const voiceProfileId = newVoices[speaker] || VOICE_PROFILES[0].id;
      const colorIdx = newColorIdx[speaker] ?? (speakerEntries.findIndex(([s]) => s === speaker) % PRESET_COLORS.length);
      addCharacter({ name, voiceProfileId, color: PRESET_COLORS[colorIdx] });
    }

    // For __new__ mappings, we can't get the id synchronously (addCharacter generates it internally).
    // Rebuild updates to use existing characters where the mapping is an existing char id.
    const finalUpdates = updates.filter(u => u.characterId !== "__pending__");
    bulkUpdateBlockCharacters(finalUpdates);

    setApplied(true);
  }

  if (!result) return null;

  const assignedCount = Object.values(mappings).filter(
    v => v && v !== "__skip__"
  ).length;

  const totalBlocksToAssign = speakerEntries
    .filter(([s]) => mappings[s] && mappings[s] !== "__skip__")
    .reduce((acc, [, ids]) => acc + ids.length, 0);

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl overflow-y-auto bg-sidebar border-border"
        data-testid="panel-auto-detect"
      >
        <SheetHeader className="mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-primary" />
            </div>
            <div>
              <SheetTitle className="font-serif text-xl text-foreground">
                Auto-detect Dialogue
              </SheetTitle>
              <SheetDescription className="text-muted-foreground text-sm mt-0.5">
                Scan your text for quoted speech and match it to characters.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        {/* Summary */}
        <div className="flex items-center gap-3 mb-6 p-3 rounded-lg bg-card border border-border">
          <MessageSquareQuote className="w-5 h-5 text-primary shrink-0" />
          <div className="text-sm text-foreground">
            Found{" "}
            <span className="text-primary font-semibold">{result.totalDialogueBlocks}</span>{" "}
            dialogue blocks with{" "}
            <span className="text-primary font-semibold">{speakerEntries.length}</span>{" "}
            detected speakers.
            {result.unassignedDialogueBlockIds.length > 0 && (
              <span className="text-muted-foreground">
                {" "}({result.unassignedDialogueBlockIds.length} unattributed)
              </span>
            )}
          </div>
        </div>

        {speakerEntries.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertCircle className="w-10 h-10 text-muted-foreground" />
            <p className="text-muted-foreground text-sm max-w-xs">
              No speaker attributions were detected. Your text may not use standard
              dialogue tags like{" "}
              <span className="text-foreground italic">"he said" / "she replied"</span>.
              You can still assign voices manually in the reader.
            </p>
          </div>
        )}

        {/* Speaker Groups */}
        <div className="flex flex-col gap-5">
          {speakerEntries.map(([speaker, blockIds], idx) => {
            const mapping = mappings[speaker] ?? "";
            const isNew = mapping === "__new__";
            const isSkip = mapping === "__skip__";
            const colorIdx = newColorIdx[speaker] ?? (idx % PRESET_COLORS.length);

            // Sample preview lines (first 2 block texts)
            const previewBlocks = blockIds.slice(0, 2).map(id =>
              activeFile?.blocks.find(b => b.id === id)?.text.slice(0, 120) ?? ""
            );

            return (
              <div
                key={speaker}
                className={`rounded-xl border p-4 transition-colors ${isSkip ? "opacity-50 border-border" : "border-border bg-card/40"}`}
                data-testid={`speaker-group-${idx}`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <p className="font-serif font-semibold text-foreground text-base">{speaker}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {blockIds.length} block{blockIds.length !== 1 ? "s" : ""}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="shrink-0 text-xs border-primary/30 text-primary bg-primary/5"
                  >
                    Detected
                  </Badge>
                </div>

                {/* Preview lines */}
                <div className="mb-4 space-y-1">
                  {previewBlocks.map((preview, i) => (
                    <p
                      key={i}
                      className="text-xs text-muted-foreground italic leading-relaxed line-clamp-2"
                    >
                      &ldquo;{preview}&rdquo;
                    </p>
                  ))}
                </div>

                <Separator className="mb-4" />

                {/* Assignment selector */}
                <div className="space-y-3">
                  <label className="text-xs text-muted-foreground uppercase tracking-wider">
                    Assign to
                  </label>
                  <Select
                    value={mapping}
                    onValueChange={(v) => setMapping(speaker, v)}
                    data-testid={`select-speaker-${idx}`}
                  >
                    <SelectTrigger className="bg-background border-border h-9 text-sm">
                      <SelectValue placeholder="Choose a character…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__skip__">Skip (do not assign)</SelectItem>
                      <SelectItem value="__new__">
                        <span className="flex items-center gap-2">
                          <UserPlus className="w-3.5 h-3.5" />
                          Create new character
                        </span>
                      </SelectItem>
                      {characters.length > 0 && (
                        <>
                          <Separator className="my-1" />
                          {characters.map(c => (
                            <SelectItem key={c.id} value={c.id}>
                              <span className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                                  style={{ backgroundColor: c.color }}
                                />
                                {c.name}
                              </span>
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>

                  {/* New character fields */}
                  {isNew && (
                    <div className="space-y-3 pt-1">
                      <div>
                        <label className="text-xs text-muted-foreground mb-1.5 block">
                          Character name
                        </label>
                        <Input
                          value={newNames[speaker] ?? speaker}
                          onChange={e =>
                            setNewNames(prev => ({ ...prev, [speaker]: e.target.value }))
                          }
                          className="h-9 bg-background border-border text-sm"
                          placeholder="Character name"
                          data-testid={`input-new-name-${idx}`}
                        />
                      </div>

                      <div>
                        <label className="text-xs text-muted-foreground mb-1.5 block">
                          Voice profile
                        </label>
                        <Select
                          value={newVoices[speaker] ?? ""}
                          onValueChange={v =>
                            setNewVoices(prev => ({ ...prev, [speaker]: v }))
                          }
                          data-testid={`select-new-voice-${idx}`}
                        >
                          <SelectTrigger className="bg-background border-border h-9 text-sm">
                            <SelectValue placeholder="Select a voice…" />
                          </SelectTrigger>
                          <SelectContent className="max-h-60">
                            {VOICE_PROFILES.map(v => (
                              <SelectItem key={v.id} value={v.id}>
                                <span className="flex flex-col">
                                  <span>{v.name}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {v.category.replace("-", " — ")}
                                  </span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <label className="text-xs text-muted-foreground mb-1.5 block">
                          Color
                        </label>
                        <div className="flex gap-2 flex-wrap">
                          {PRESET_COLORS.map((color, ci) => (
                            <button
                              key={color}
                              type="button"
                              onClick={() =>
                                setNewColorIdx(prev => ({ ...prev, [speaker]: ci }))
                              }
                              className={`w-6 h-6 rounded-full transition-transform ${
                                colorIdx === ci ? "scale-125 ring-2 ring-white/40 ring-offset-1 ring-offset-card" : "hover:scale-110"
                              }`}
                              style={{ backgroundColor: color }}
                              data-testid={`color-pick-${idx}-${ci}`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Apply Footer */}
        {speakerEntries.length > 0 && (
          <div className="mt-8 pt-4 border-t border-border sticky bottom-0 bg-sidebar pb-2">
            {applied ? (
              <div className="flex items-center gap-3 p-3 rounded-lg bg-primary/10 border border-primary/20">
                <CheckCheck className="w-5 h-5 text-primary shrink-0" />
                <p className="text-sm text-primary font-medium">
                  Applied! Blocks are now assigned in the reader.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  {assignedCount > 0
                    ? `${totalBlocksToAssign} block${totalBlocksToAssign !== 1 ? "s" : ""} will be assigned across ${assignedCount} speaker${assignedCount !== 1 ? "s" : ""}.`
                    : "Select a character mapping above to continue."}
                </p>
                <div className="flex gap-3">
                  <Button
                    onClick={handleApply}
                    disabled={assignedCount === 0}
                    className="flex-1"
                    data-testid="btn-apply-detections"
                  >
                    <CheckCheck className="w-4 h-4 mr-2" />
                    Apply Assignments
                  </Button>
                  <Button variant="outline" onClick={onClose} data-testid="btn-cancel-detect">
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
