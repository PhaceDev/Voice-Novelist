import { useState, useRef } from "react";
import { useStory } from "@/hooks/use-story-store";
import { VoiceCategory, CATEGORY_LABELS } from "@/data/voiceProfiles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Upload, Play, Pause, Mic, CheckCircle } from "lucide-react";

const ACCEPTED = ".mp3,.wav,.ogg,.m4a,.aac,.flac,.webm";

function formatDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function UploadVoiceDialog({ open, onClose }: Props) {
  const { addCustomVoice } = useStory();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<VoiceCategory>("neutral-male");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [dragging, setDragging] = useState(false);

  function handleFile(f: File) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const url = URL.createObjectURL(f);
    setFile(f);
    setObjectUrl(url);
    setName(f.name.replace(/\.[^.]+$/, ""));
    setDone(false);

    const audio = new Audio(url);
    audio.onloadedmetadata = () => setDuration(audio.duration);
    audioRef.current = audio;
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f && f.type.startsWith("audio/")) handleFile(f);
  }

  function togglePlay() {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
      audioRef.current.onended = () => setIsPlaying(false);
    }
  }

  async function handleSave() {
    if (!file || !name.trim()) return;
    setSaving(true);
    try {
      await addCustomVoice({
        name: name.trim(),
        category,
        description: description.trim(),
        fileName: file.name,
        fileType: file.type,
        duration,
        blob: file,
      });
      setDone(true);
      setTimeout(() => {
        handleClose();
      }, 1200);
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    setFile(null);
    setObjectUrl(null);
    setName("");
    setDescription("");
    setCategory("neutral-male");
    setDuration(0);
    setIsPlaying(false);
    setDone(false);
    setSaving(false);
    onClose();
  }

  const categories: VoiceCategory[] = [
    "villain-male", "villain-female",
    "hero-male", "hero-female",
    "neutral-male", "neutral-female",
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="bg-sidebar border-border max-w-lg" data-testid="dialog-upload-voice">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Mic className="w-5 h-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="font-serif text-foreground">Upload Custom Voice</DialogTitle>
              <DialogDescription className="text-muted-foreground text-xs mt-0.5">
                Upload an audio recording to use as a character voice.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 mt-2">
          {/* Drop zone */}
          {!file ? (
            <div
              className={`rounded-xl border-2 border-dashed p-10 flex flex-col items-center gap-3 cursor-pointer transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-card/40"}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              data-testid="dropzone-voice"
            >
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Upload className="w-6 h-6 text-primary" />
              </div>
              <div className="text-center">
                <p className="text-foreground font-medium">Drop an audio file here</p>
                <p className="text-muted-foreground text-sm mt-1">
                  MP3, WAV, OGG, M4A, AAC, FLAC — any audio format
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED}
                className="hidden"
                onChange={handleFileChange}
                data-testid="input-voice-file"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card/40 p-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={togglePlay}
                  className="w-10 h-10 rounded-full bg-primary/10 hover:bg-primary/20 flex items-center justify-center transition-colors shrink-0"
                  data-testid="btn-preview-audio"
                >
                  {isPlaying
                    ? <Pause className="w-5 h-5 text-primary" />
                    : <Play className="w-5 h-5 text-primary" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {duration > 0 ? formatDuration(duration) : "Loading…"} · {(file.size / 1024).toFixed(0)} KB
                  </p>
                </div>
                <button
                  onClick={() => { fileInputRef.current?.click(); }}
                  className="text-xs text-muted-foreground hover:text-primary transition-colors shrink-0"
                >
                  Change
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED}
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          )}

          {/* Name */}
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Voice Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Villain Voice"
              className="bg-background border-border"
              data-testid="input-voice-name"
            />
          </div>

          {/* Category */}
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Category</label>
            <Select value={category} onValueChange={(v) => setCategory(v as VoiceCategory)}>
              <SelectTrigger className="bg-background border-border" data-testid="select-voice-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground uppercase tracking-wider">
              Description <span className="normal-case">(optional)</span>
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe this voice…"
              className="bg-background border-border"
              data-testid="input-voice-description"
            />
          </div>

          {/* Save */}
          <div className="flex gap-3 pt-1">
            {done ? (
              <div className="flex items-center gap-2 text-primary text-sm font-medium flex-1 justify-center py-2">
                <CheckCircle className="w-4 h-4" />
                Voice saved!
              </div>
            ) : (
              <>
                <Button
                  className="flex-1"
                  onClick={handleSave}
                  disabled={!file || !name.trim() || saving}
                  data-testid="btn-save-voice"
                >
                  {saving ? "Saving…" : "Save Voice"}
                </Button>
                <Button variant="outline" onClick={handleClose} className="border-border">
                  Cancel
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
