import { useState, useRef, useEffect } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Upload, Play, Pause, Mic, CheckCircle, Square, Circle } from "lucide-react";

const ACCEPTED = ".mp3,.wav,.ogg,.m4a,.aac,.flac,.webm";

function formatDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface AudioPreviewProps {
  blob: Blob | null;
  fileName: string;
  fileSize: number;
  duration: number;
}

function AudioPreview({ blob, fileName, fileSize, duration }: AudioPreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (blob) {
      urlRef.current = URL.createObjectURL(blob);
      audioRef.current = new Audio(urlRef.current);
      audioRef.current.onended = () => setIsPlaying(false);
    }
    return () => {
      audioRef.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, [blob]);

  const toggle = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card/40 p-4 flex items-center gap-3">
      <button
        onClick={toggle}
        className="w-10 h-10 rounded-full bg-primary/10 hover:bg-primary/20 flex items-center justify-center transition-colors shrink-0"
      >
        {isPlaying ? <Pause className="w-5 h-5 text-primary" /> : <Play className="w-5 h-5 text-primary" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground truncate">{fileName}</p>
        <p className="text-xs text-muted-foreground">
          {duration > 0 ? formatDuration(duration) : "—"} · {(fileSize / 1024).toFixed(0)} KB
        </p>
      </div>
    </div>
  );
}

interface SaveFormProps {
  blob: Blob | null;
  fileName: string;
  fileSize: number;
  duration: number;
  onSaved: () => void;
  onCancel: () => void;
}

function SaveForm({ blob, fileName, fileSize, duration, onSaved, onCancel }: SaveFormProps) {
  const { addCustomVoice } = useStory();
  const [name, setName] = useState(fileName.replace(/\.[^.]+$/, "").replace(/^recording-/, "Recording "));
  const [category, setCategory] = useState<VoiceCategory>("neutral-male");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const categories: VoiceCategory[] = [
    "villain-male", "villain-female",
    "hero-male", "hero-female",
    "neutral-male", "neutral-female",
  ];

  const handleSave = async () => {
    if (!blob || !name.trim()) return;
    setSaving(true);
    try {
      await addCustomVoice({
        name: name.trim(),
        category,
        description: description.trim(),
        fileName,
        fileType: blob.type || "audio/webm",
        duration,
        blob,
      });
      setDone(true);
      setTimeout(onSaved, 1200);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <AudioPreview blob={blob} fileName={fileName} fileSize={fileSize} duration={duration} />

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

      <div className="space-y-1.5">
        <label className="text-xs text-muted-foreground uppercase tracking-wider">
          Description <span className="normal-case">(optional)</span>
        </label>
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe this voice…"
          className="bg-background border-border"
        />
      </div>

      <div className="flex gap-3 pt-1">
        {done ? (
          <div className="flex items-center gap-2 text-primary text-sm font-medium flex-1 justify-center py-2">
            <CheckCircle className="w-4 h-4" /> Voice saved!
          </div>
        ) : (
          <>
            <Button
              className="flex-1"
              onClick={handleSave}
              disabled={!blob || !name.trim() || saving}
              data-testid="btn-save-voice"
            >
              {saving ? "Saving…" : "Save Voice"}
            </Button>
            <Button variant="outline" onClick={onCancel} className="border-border">
              Cancel
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function UploadVoiceDialog({ open, onClose }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Upload tab state
  const [uploadBlob, setUploadBlob] = useState<Blob | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDuration, setUploadDuration] = useState(0);
  const [dragging, setDragging] = useState(false);

  // Record tab state
  const [recordState, setRecordState] = useState<"idle" | "recording" | "done">("idle");
  const [recordBlob, setRecordBlob] = useState<Blob | null>(null);
  const [recordDuration, setRecordDuration] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const [micError, setMicError] = useState<string | null>(null);

  function handleFile(f: File) {
    setUploadBlob(f);
    setUploadFile(f);
    setUploadDuration(0);
    const url = URL.createObjectURL(f);
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      setUploadDuration(audio.duration);
      URL.revokeObjectURL(url);
    };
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

  async function startRecording() {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const dur = (Date.now() - startTimeRef.current) / 1000;
        setRecordBlob(blob);
        setRecordDuration(dur);
        setRecordState("done");
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start(100);
      startTimeRef.current = Date.now();
      setElapsed(0);
      setRecordState("recording");
      timerRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setMicError(msg.includes("Permission") || msg.includes("denied")
        ? "Microphone access denied. Please allow microphone access in your browser and try again."
        : "Could not access microphone. Please check your device settings.");
    }
  }

  function stopRecording() {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    mediaRecorderRef.current?.stop();
  }

  function resetRecording() {
    setRecordState("idle");
    setRecordBlob(null);
    setRecordDuration(0);
    setElapsed(0);
    setMicError(null);
  }

  function handleClose() {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    setUploadBlob(null);
    setUploadFile(null);
    setUploadDuration(0);
    resetRecording();
    setDragging(false);
    onClose();
  }

  const recordingFileName = `recording-${new Date().toISOString().slice(0, 10)}.webm`;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="bg-sidebar border-border max-w-lg" data-testid="dialog-upload-voice">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Mic className="w-5 h-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="font-serif text-foreground">Add Custom Voice</DialogTitle>
              <DialogDescription className="text-muted-foreground text-xs mt-0.5">
                Upload an audio file or record directly from your microphone.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs defaultValue="upload" className="mt-2">
          <TabsList className="w-full bg-muted">
            <TabsTrigger value="upload" className="flex-1 gap-2">
              <Upload className="w-3.5 h-3.5" /> Upload File
            </TabsTrigger>
            <TabsTrigger value="record" className="flex-1 gap-2">
              <Mic className="w-3.5 h-3.5" /> Record
            </TabsTrigger>
          </TabsList>

          {/* ── UPLOAD TAB ── */}
          <TabsContent value="upload" className="mt-4 space-y-4">
            {!uploadBlob ? (
              <div
                className={`rounded-xl border-2 border-dashed p-10 flex flex-col items-center gap-3 cursor-pointer transition-colors ${
                  dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-card/40"
                }`}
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
              <SaveForm
                blob={uploadBlob}
                fileName={uploadFile?.name ?? "audio.mp3"}
                fileSize={uploadFile?.size ?? 0}
                duration={uploadDuration}
                onSaved={handleClose}
                onCancel={() => setUploadBlob(null)}
              />
            )}
          </TabsContent>

          {/* ── RECORD TAB ── */}
          <TabsContent value="record" className="mt-4">
            {recordState !== "done" ? (
              <div className="flex flex-col items-center gap-6 py-6">
                {micError && (
                  <p className="text-destructive text-sm text-center px-2">{micError}</p>
                )}

                {/* Timer */}
                <div className="text-4xl font-mono text-foreground tabular-nums">
                  {formatDuration(recordState === "recording" ? elapsed : 0)}
                </div>

                {/* Big record button */}
                {recordState === "idle" ? (
                  <button
                    onClick={startRecording}
                    className="w-20 h-20 rounded-full bg-destructive hover:bg-destructive/90 flex items-center justify-center shadow-xl shadow-destructive/30 transition-all hover:scale-105 active:scale-95"
                    data-testid="btn-start-record"
                  >
                    <Circle className="w-8 h-8 text-white fill-white" />
                  </button>
                ) : (
                  <button
                    onClick={stopRecording}
                    className="w-20 h-20 rounded-full bg-destructive flex items-center justify-center shadow-xl shadow-destructive/40 animate-pulse"
                    data-testid="btn-stop-record"
                  >
                    <Square className="w-8 h-8 text-white fill-white" />
                  </button>
                )}

                <p className="text-muted-foreground text-sm text-center">
                  {recordState === "idle"
                    ? "Press the button to start recording"
                    : "Recording… press to stop"}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <SaveForm
                  blob={recordBlob}
                  fileName={recordingFileName}
                  fileSize={recordBlob?.size ?? 0}
                  duration={recordDuration}
                  onSaved={handleClose}
                  onCancel={resetRecording}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
