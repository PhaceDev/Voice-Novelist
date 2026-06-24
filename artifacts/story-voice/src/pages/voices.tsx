import { VOICE_PROFILES, CATEGORY_LABELS, CATEGORY_COLORS, VoiceCategory } from "@/data/voiceProfiles";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function Voices() {
  const playSample = (profile: any) => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("I am the voice you have chosen. Prepare yourself.");
    utterance.pitch = profile.pitch;
    utterance.rate = profile.rate;
    utterance.volume = profile.volume;
    
    const voices = window.speechSynthesis.getVoices();
    const genderMatch = voices.find(v => 
      v.lang.startsWith('en') && 
      (profile.preferredGender === 'male' 
        ? /david|mark|daniel|james|male/i.test(v.name)
        : /samantha|victoria|karen|female|woman/i.test(v.name))
    );
    utterance.voice = genderMatch || voices.find(v => v.lang.startsWith('en')) || null;
    
    window.speechSynthesis.speak(utterance);
  };

  const categories: VoiceCategory[] = [
    "villain-male", "villain-female",
    "hero-male", "hero-female",
    "neutral-male", "neutral-female"
  ];

  return (
    <div className="p-8 pb-20">
      <h1 className="text-3xl font-serif font-bold mb-2 text-foreground">Voice Gallery</h1>
      <p className="text-muted-foreground mb-8">Browse the 60 distinct voice profiles for your characters.</p>

      <div className="space-y-12">
        {categories.map(category => {
          const profiles = VOICE_PROFILES.filter(p => p.category === category);
          if (profiles.length === 0) return null;
          
          const isVillain = category.includes("villain");
          const isHero = category.includes("hero");
          
          return (
            <div key={category} className="space-y-4">
              <h2 className={`text-2xl font-serif font-semibold border-b pb-2 ${isVillain ? 'text-destructive border-destructive/20' : isHero ? 'text-amber-500 border-amber-500/20' : 'text-emerald-500 border-emerald-500/20'}`}>
                {CATEGORY_LABELS[category]}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {profiles.map((profile) => (
                  <Card key={profile.id} className="bg-card border-card-border overflow-hidden flex flex-col hover:border-primary/50 transition-colors">
                    <CardHeader className="pb-4">
                      <div className="flex justify-between items-start mb-2">
                        <Badge variant="outline" className={`text-xs uppercase tracking-wider ${isVillain ? 'text-destructive border-destructive/30' : isHero ? 'text-amber-500 border-amber-500/30' : 'text-emerald-500 border-emerald-500/30'}`}>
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
    </div>
  );
}
