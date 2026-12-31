import { useState } from "react";
import { Film } from "lucide-react";
import { getYoutubeThumbnailUrl } from "@/lib/youtube";

interface YoutubeThumbnailProps {
  youtubeId: string;
  alt: string;
  className: string;
}

function Thumbnail({ youtubeId, alt, className }: YoutubeThumbnailProps) {
  const [attempt, setAttempt] = useState(0);
  const src = attempt < 2 && getYoutubeThumbnailUrl(youtubeId, attempt === 0 ? "maxresdefault" : "hqdefault");

  if (!src) {
    return (
      <div
        role="img"
        aria-label={alt + " unavailable"}
        className={`grid place-items-center bg-charcoal text-cream/25 ${className}`}
      >
        <Film className="h-10 w-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setAttempt(current => current + 1)}
    />
  );
}

export default function YoutubeThumbnail(props: YoutubeThumbnailProps) {
  return <Thumbnail key={props.youtubeId} {...props} />;
}
