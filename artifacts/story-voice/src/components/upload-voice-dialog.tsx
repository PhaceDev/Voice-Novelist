import { useState } from "react";
import { addUserFishVoice, extractFishModelId, removeUserFishVoice } from "@/data/elevenlabsVoices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  open: boolean;
  onClose: () => void;
}

const FISH_ID_RE = /^[a-f0-9]{32}$/i;

export default function UploadVoiceDialog({ open, onClose }: Props) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setUrl("");
    setName("");
    setError(null);
    setSaving(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleSave = async () => {
    const trimmedUrl = url.trim();
    const trimmedName = name.trim();

    if (!trimmedUrl || !trimmedName) {
      setError("Voice URL and voice name are required.");
      return;
    }

    const extracted = extractFishModelId(trimmedUrl);
    if (!FISH_ID_RE.test(extracted)) {
      setError("Enter a valid Fish voice URL (or a 32-character voice ID).");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      // Replace any existing custom entry for the same id by re-adding with latest name/url.
      removeUserFishVoice(extracted);
      addUserFishVoice({ url: trimmedUrl, label: trimmedName });
      close();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to add voice URL.";
      setError(message);
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) close(); }}>
      <DialogContent className="sm:max-w-md bg-sidebar border-border">
        <DialogHeader>
          <DialogTitle className="font-serif text-foreground">Add Voice URL</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Paste a Fish voice URL and give it a custom name. This voice will appear in Fish voice pickers.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Voice URL or ID</label>
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://fish.audio/m/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
              className="bg-background border-border"
              data-testid="input-voice-url"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Voice Name</label>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Main Villain"
              className="bg-background border-border"
              data-testid="input-voice-label"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive" data-testid="voice-url-error">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <Button
              className="flex-1"
              onClick={handleSave}
              disabled={saving || !url.trim() || !name.trim()}
              data-testid="btn-save-voice-url"
            >
              {saving ? "Saving..." : "Add Voice"}
            </Button>
            <Button variant="outline" onClick={close} className="border-border">
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
