import { useState } from "react";
import { useStory, ReadingSession } from "@/hooks/use-story-store";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
import {
  BookOpen,
  Clock,
  Trash2,
  RotateCcw,
  Upload,
  History,
  Users,
} from "lucide-react";
import { VOICE_PROFILES } from "@/data/voiceProfiles";

function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays === 0) {
    return `Today at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function SessionCard({
  session,
  onResume,
  onDelete,
}: {
  session: ReadingSession;
  onResume: (s: ReadingSession) => void;
  onDelete: (id: string) => void;
}) {
  const assignedVoices = Object.values(session.blockAssignmentsByIndex).length;
  const uniqueChars = new Set(Object.values(session.blockAssignmentsByIndex)).size;

  return (
    <div
      className="rounded-xl border border-border bg-card/40 p-5 flex flex-col gap-4 hover:bg-card/60 transition-colors"
      data-testid={`session-card-${session.id}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
            <BookOpen className="w-5 h-5 text-primary" />
          </div>
          <div className="min-w-0">
            <p
              className="font-serif font-semibold text-foreground text-base truncate"
              title={session.fileName}
            >
              {session.fileName}
            </p>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="w-3 h-3" />
                {formatDate(session.lastReadAt)}
              </span>
              <span className="text-muted-foreground text-xs">·</span>
              <span className="text-xs text-muted-foreground">
                {session.totalBlocks} blocks
              </span>
            </div>
          </div>
        </div>

        <div className="flex gap-2 shrink-0">
          {session.storedText === null && (
            <Badge
              variant="outline"
              className="text-xs border-amber-500/30 text-amber-400 bg-amber-500/5 whitespace-nowrap"
            >
              Re-upload needed
            </Badge>
          )}
        </div>
      </div>

      {/* Progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progress</span>
          <span className="font-medium text-foreground">{session.progressPercent}%</span>
        </div>
        <Progress
          value={session.progressPercent}
          className="h-1.5"
          data-testid={`progress-${session.id}`}
        />
        <p className="text-xs text-muted-foreground">
          Block {session.lastBlockIndex + 1} of {session.totalBlocks}
        </p>
      </div>

      {/* Characters used */}
      {session.characterSnapshot.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Users className="w-3 h-3" />
            {uniqueChars} character{uniqueChars !== 1 ? "s" : ""} used
            {assignedVoices > 0 && ` · ${assignedVoices} blocks assigned`}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {session.characterSnapshot
              .filter((c) =>
                Object.values(session.blockAssignmentsByIndex).includes(c.id)
              )
              .slice(0, 6)
              .map((char) => {
                const voice = VOICE_PROFILES.find(
                  (v) => v.id === char.voiceProfileId
                );
                return (
                  <div
                    key={char.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-background border border-border text-xs"
                    data-testid={`char-tag-${char.id}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: char.color }}
                    />
                    <span className="text-foreground">{char.name}</span>
                    {voice && (
                      <span className="text-muted-foreground truncate max-w-[100px]">
                        — {voice.name}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Button
          size="sm"
          className="flex-1 gap-2"
          onClick={() => onResume(session)}
          data-testid={`btn-resume-${session.id}`}
        >
          {session.storedText ? (
            <>
              <RotateCcw className="w-4 h-4" />
              Resume Reading
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              Re-upload to Resume
            </>
          )}
        </Button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="gap-2 border-border hover:border-destructive hover:text-destructive"
              data-testid={`btn-delete-${session.id}`}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="bg-sidebar border-border">
            <AlertDialogHeader>
              <AlertDialogTitle className="font-serif text-foreground">
                Delete this session?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-muted-foreground">
                This will remove{" "}
                <span className="text-foreground font-medium">{session.fileName}</span>{" "}
                from your reading history, including all progress and character
                assignments. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => onDelete(session.id)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

// Re-upload prompt for sessions without stored text
function ReuploadPrompt({
  session,
  onFileSelected,
  onCancel,
}: {
  session: ReadingSession;
  onFileSelected: (file: File) => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-sidebar border border-border rounded-xl p-6 max-w-md w-full shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <Upload className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h3 className="font-serif font-semibold text-foreground">Re-upload File</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              This file was too large to store locally
            </p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground mb-5 leading-relaxed">
          Select{" "}
          <span className="text-foreground font-medium">{session.fileName}</span>{" "}
          again and all your character voice assignments and reading progress will
          be automatically restored.
        </p>
        <div className="flex gap-3">
          <label className="flex-1">
            <input
              type="file"
              accept=".txt,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFileSelected(file);
              }}
              data-testid="input-reupload"
            />
            <Button className="w-full gap-2 cursor-pointer" asChild>
              <span>
                <Upload className="w-4 h-4" />
                Select File
              </span>
            </Button>
          </label>
          <Button variant="outline" onClick={onCancel} className="border-border">
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function HistoryPage() {
  const { sessions, resumeSession, deleteSession, setActiveFile } = useStory();
  const [, setLocation] = useLocation();
  const [reuploadTarget, setReuploadTarget] = useState<ReadingSession | null>(null);

  const sorted = [...sessions].sort(
    (a, b) => new Date(b.lastReadAt).getTime() - new Date(a.lastReadAt).getTime()
  );

  function handleResume(session: ReadingSession) {
    if (session.storedText) {
      const file = resumeSession(session);
      if (file) setLocation("/");
    } else {
      setReuploadTarget(session);
    }
  }

  async function handleReuploadFile(file: File) {
    if (!reuploadTarget) return;
    const { parseFile } = await import("@/lib/file-parser");
    const parsed = await parseFile(file);

    // Re-apply saved block assignments by position index
    const assignments = reuploadTarget.blockAssignmentsByIndex;
    const blocksWithAssignments = parsed.blocks.map((block, idx) => ({
      ...block,
      characterId: assignments[idx],
    }));

    setActiveFile({ ...parsed, blocks: blocksWithAssignments });
    setReuploadTarget(null);
    setLocation("/");
  }

  return (
    <div className="max-w-3xl mx-auto py-10 px-6">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <History className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-serif font-semibold text-foreground">
            Reading History
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {sorted.length > 0
              ? `${sorted.length} session${sorted.length !== 1 ? "s" : ""} saved — pick up where you left off.`
              : "Your past reading sessions will appear here."}
          </p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-24 flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <BookOpen className="w-8 h-8 text-muted-foreground" />
          </div>
          <div>
            <p className="text-foreground font-medium font-serif text-lg mb-1">
              No sessions yet
            </p>
            <p className="text-muted-foreground text-sm max-w-xs mx-auto">
              Upload a story and start reading. Your progress, voice assignments, and
              character cast will be saved automatically.
            </p>
          </div>
          <Button
            variant="outline"
            className="mt-2 border-primary/30 text-primary hover:bg-primary/10"
            onClick={() => setLocation("/")}
            data-testid="btn-go-reader"
          >
            <BookOpen className="w-4 h-4 mr-2" />
            Open Reader
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          {sorted.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              onResume={handleResume}
              onDelete={deleteSession}
            />
          ))}
        </div>
      )}

      {reuploadTarget && (
        <ReuploadPrompt
          session={reuploadTarget}
          onFileSelected={handleReuploadFile}
          onCancel={() => setReuploadTarget(null)}
        />
      )}
    </div>
  );
}
