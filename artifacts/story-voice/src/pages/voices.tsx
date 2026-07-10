import { useEffect, useState } from "react";
import { VOICE_PROFILES, CATEGORY_LABELS, VoiceCategory } from "@/data/voiceProfiles";
import { getFishVoices, isBuiltInFishVoice, removeUserFishVoice, resolveElevenLabsVoiceId } from "@/data/elevenlabsVoices";
import { useStory, CustomVoice } from "@/hooks/use-story-store";
import { getVoiceObjectURL } from "@/lib/voice-storage";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Play, Pause, Upload, Trash2, Mic } from "lucide-react";
import UploadVoiceDialog from "@/components/upload-voice-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function formatDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function Voices() {
  const { customVoices, deleteCustomVoice } = useStory();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [fishVoices, setFishVoices] = useState(() => getFishVoices());
  const audioRef = { current: null as HTMLAudioElement | null };

  useEffect(() => {
    const refresh = () => setFishVoices(getFishVoices());
    window.addEventListener("fish-voices-updated", refresh);
    return () => window.removeEventListener("fish-voices-updated", refresh);
  }, []);

  const playFishSample = async (voiceId: string) => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const referenceId = resolveElevenLabsVoiceId(voiceId) ?? voiceId;

    if (playingId === voiceId) {
      setPlayingId(null);
      return;
    }

    try {
      const resp = await fetch("/api/tts/fish-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "I am the voice you have chosen. Prepare yourself.", reference_id: referenceId }),
      });
      if (!resp.ok) {
        console.error("Fish Audio preview failed", await resp.text());
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingId(voiceId);
      audio.play().catch(() => {});
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPlayingId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setPlayingId(null);
      };
    } catch (err) {
      console.error("Fish Audio preview error", err);
    }
  };

  const playSample = async (profile: { id: string; category: VoiceCategory; pitch: number; rate: number; volume: number; preferredGender: string }) => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (profile.category === "elevenlabs") {
      try {
        const referenceId = resolveElevenLabsVoiceId(profile.id) ?? profile.id;
        const resp = await fetch("/api/tts/fish-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "I am the voice you have chosen. Prepare yourself.", reference_id: referenceId }),
        });
        if (!resp.ok) {
          console.error("ElevenLabs preview failed", await resp.text());
          return;
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        setPlayingId(profile.id);
        audio.play().catch(() => {});
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPlayingId(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setPlayingId(null);
        };
      } catch (err) {
        console.error("ElevenLabs preview error", err);
      }
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      "I am the voice you have chosen. Prepare yourself."
    );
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
    utterance.voice = genderMatch || voices.find((v) => v.lang.startsWith("en")) || null;
    window.speechSynthesis.speak(utterance);
  };

  const playCustomSample = async (voice: CustomVoice) => {
    // Stop current playback
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (playingId === voice.id) {
      setPlayingId(null);
      return;
    }
    const url = await getVoiceObjectURL(voice.id);
    if (!url) return;
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingId(voice.id);
    audio.play();
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => setPlayingId(null);
  };

  const categories: VoiceCategory[] = [
    "villain-male", "villain-female",
    "hero-male", "hero-female",
    "neutral-male", "neutral-female",
  ];

  const categoryStyle = (category: string) => {
    if (category.includes("villain")) return { label: "text-destructive border-destructive/20", badge: "text-destructive border-destructive/30" };
    if (category.includes("hero")) return { label: "text-amber-500 border-amber-500/20", badge: "text-amber-500 border-amber-500/30" };
    if (category === "elevenlabs") return { label: "text-orange-500 border-orange-500/20", badge: "text-orange-500 border-orange-500/30" };
    return { label: "text-emerald-500 border-emerald-500/20", badge: "text-emerald-500 border-emerald-500/30" };
  };

  return (
    <div className="p-8 pb-20">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-3xl font-serif font-bold text-foreground">Voice Gallery</h1>
        <Button
          onClick={() => setUploadOpen(true)}
          className="gap-2"
          data-testid="btn-upload-voice"
        >
          <Upload className="w-4 h-4" />
          Add Voice URL
        </Button>
      </div>
      <p className="text-muted-foreground mb-8">
        Browse built-in profiles or add Fish voice URLs with your own names.
      </p>

      {/* Custom Voices Section */}
      {fishVoices.length > 0 && (
        <div className="mb-12 space-y-4">
          <h2 className="text-2xl font-serif font-semibold border-b pb-2 text-amber-500 border-amber-500/20">
            Fish Audio Voices
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {fishVoices.map((voice) => {
              const isPlaying = playingId === voice.id;
              const canRemove = !isBuiltInFishVoice(voice.id);
              return (
                <Card
                  key={voice.id}
                  className="bg-card border-border overflow-hidden flex flex-col hover:border-primary/50 transition-colors"
                  data-testid={`fish-voice-card-${voice.id}`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex justify-between items-start mb-2">
                      <Badge variant="outline" className="text-xs uppercase tracking-wider text-amber-500 border-amber-500/30 bg-amber-500/5">
                        Fish Audio
                      </Badge>
                      {canRemove && (
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 border-border hover:border-destructive hover:text-destructive"
                          onClick={() => {
                            removeUserFishVoice(voice.id);
                            if (playingId === voice.id) {
                              audioRef.current?.pause();
                              audioRef.current = null;
                              setPlayingId(null);
                            }
                            setFishVoices(getFishVoices());
                          }}
                          title="Remove added URL voice"
                          data-testid={`btn-delete-fish-${voice.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                    <CardTitle className="font-serif text-xl">{voice.label}</CardTitle>
                    <CardDescription className="text-xs text-muted-foreground mt-1">
                      {voice.id}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 flex flex-col justify-between">
                    <Button
                      variant="secondary"
                      className="w-full mt-auto group bg-muted hover:bg-primary hover:text-primary-foreground"
                      onClick={() => playFishSample(voice.id)}
                      data-testid={`btn-preview-fish-${voice.id}`}
                    >
                      {isPlaying
                        ? <><Pause className="w-4 h-4 mr-2" /> Stop</>
                        : <><Play className="w-4 h-4 mr-2" /> Preview</>}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Voices Section */}
      {customVoices.length > 0 && (
        <div className="mb-12 space-y-4">
          <h2 className="text-2xl font-serif font-semibold border-b pb-2 text-primary border-primary/20 flex items-center gap-2">
            <Mic className="w-5 h-5" />
            Your Custom Voices
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {customVoices.map((voice) => {
              const style = categoryStyle(voice.category);
              const isPlaying = playingId === voice.id;
              return (
                <Card
                  key={voice.id}
                  className="bg-card border-border overflow-hidden flex flex-col hover:border-primary/50 transition-colors"
                  data-testid={`custom-voice-card-${voice.id}`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex justify-between items-start mb-2">
                      <Badge variant="outline" className="text-xs uppercase tracking-wider text-primary border-primary/30 bg-primary/5">
                        Custom
                      </Badge>
                      <Badge variant="outline" className={`text-xs uppercase tracking-wider ${style.badge}`}>
                        {CATEGORY_LABELS[voice.category]}
                      </Badge>
                    </div>
                    <CardTitle className="font-serif text-xl">{voice.name}</CardTitle>
                    <CardDescription className="text-xs text-muted-foreground mt-1">
                      {voice.fileName} · {formatDuration(voice.duration)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 flex flex-col justify-between">
                    {voice.description && (
                      <p className="text-muted-foreground text-sm mb-4">{voice.description}</p>
                    )}
                    <div className="flex gap-2 mt-auto">
                      <Button
                        variant="secondary"
                        className="flex-1 group bg-muted hover:bg-primary hover:text-primary-foreground"
                        onClick={() => playCustomSample(voice)}
                        data-testid={`btn-preview-custom-${voice.id}`}
                      >
                        {isPlaying
                          ? <><Pause className="w-4 h-4 mr-2" /> Stop</>
                          : <><Play className="w-4 h-4 mr-2" /> Preview</>}
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="border-border hover:border-destructive hover:text-destructive"
                            data-testid={`btn-delete-custom-${voice.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-sidebar border-border">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="font-serif text-foreground">Delete this voice?</AlertDialogTitle>
                            <AlertDialogDescription className="text-muted-foreground">
                              This will permanently remove <span className="text-foreground font-medium">{voice.name}</span> and its audio data. Characters using it will need a new voice assigned.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => deleteCustomVoice(voice.id)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Built-in Voice Profiles */}
      <div className="space-y-12">
        {categories.map((category) => {
          const profiles = VOICE_PROFILES.filter((p) => p.category === category);
          if (profiles.length === 0) return null;
          const style = categoryStyle(category);

          return (
            <div key={category} className="space-y-4">
              <h2 className={`text-2xl font-serif font-semibold border-b pb-2 ${style.label}`}>
                {CATEGORY_LABELS[category]}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {profiles.map((profile) => (
                  <Card
                    key={profile.id}
                    className="bg-card border-card-border overflow-hidden flex flex-col hover:border-primary/50 transition-colors"
                  >
                    <CardHeader className="pb-4">
                      <div className="flex justify-between items-start mb-2">
                        <Badge variant="outline" className={`text-xs uppercase tracking-wider ${style.badge}`}>
                          {profile.archetype}
                        </Badge>
                      </div>
                      <CardTitle className="font-serif text-xl">{profile.name}</CardTitle>
                    </CardHeader>
                    <CardContent className="flex-1 flex flex-col justify-between">
                      <p className="text-muted-foreground text-sm mb-6">{profile.description}</p>
                      <Button
                        variant="secondary"
                        className="w-full mt-auto group bg-muted hover:bg-primary hover:text-primary-foreground"
                        onClick={() => playSample(profile)}
                        data-testid={`btn-preview-${profile.id}`}
                      >
                        <Play className="w-4 h-4 mr-2" /> Preview Voice
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <UploadVoiceDialog open={uploadOpen} onClose={() => setUploadOpen(false)} />
    </div>
  );
}
