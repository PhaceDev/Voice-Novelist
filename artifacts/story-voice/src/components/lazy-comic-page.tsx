import { useEffect, useState } from 'react';
import { Loader } from 'lucide-react';

interface LazyComicPageProps {
  index: number;
  pageLoader: any; // ComicPageLoader
  totalPages: number;
  onPreload?: (indices: number[]) => void;
}

export function LazyComicPage({ index, pageLoader, totalPages, onPreload }: LazyComicPageProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadPage = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const url = await pageLoader.getPage(index);
        if (isMounted) {
          setImageSrc(url);
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Failed to load page');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadPage();

    // Preload adjacent pages for smoother scrolling
    if (onPreload) {
      const adjacentPages = [
        index - 2,
        index - 1,
        index + 1,
        index + 2
      ].filter(i => i >= 0 && i < totalPages);
      
      onPreload(adjacentPages);
    }

    return () => {
      isMounted = false;
    };
  }, [index, pageLoader, totalPages, onPreload]);

  if (error) {
    return (
      <div className="w-full max-w-4xl mx-auto bg-red-900/20 border border-red-700/50 rounded p-4 text-red-400">
        Error loading page {index + 1}: {error}
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto">
      {isLoading ? (
        <div className="aspect-[3/4] bg-muted rounded flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <Loader className="w-6 h-6 text-muted-foreground animate-spin" />
            <p className="text-sm text-muted-foreground">Loading page {index + 1}...</p>
          </div>
        </div>
      ) : imageSrc ? (
        <img
          src={imageSrc}
          alt={`Page ${index + 1}`}
          className="max-w-full h-auto rounded shadow-2xl"
          loading="lazy"
        />
      ) : null}
    </div>
  );
}
