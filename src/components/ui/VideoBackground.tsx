import { useEffect, useRef, useState } from "react";

interface VideoBackgroundProps {
  src: string;
  poster: string;
  className?: string;
  overlayClassName?: string;
  startWhenVisible?: boolean;
}

function HeroVideo({ src, className }: Pick<VideoBackgroundProps, "src" | "className">) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRequest = useRef<number | undefined>(undefined);
  const [showVideo, setShowVideo] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (frameRequest.current !== undefined) video?.cancelVideoFrameCallback?.(frameRequest.current);
    };
  }, []);

  return (
    <video
      ref={videoRef}
      src={src}
      className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-500 motion-reduce:transition-none ${showVideo ? "opacity-100" : "opacity-0"} ${className ?? ""}`}
      muted
      autoPlay
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      disablePictureInPicture
      disableRemotePlayback
      onLoadedData={({ currentTarget }) => {
        // Start from the first decoded data instead of waiting for the autoplay buffer heuristic.
        if (currentTarget.paused) void currentTarget.play().catch(() => {});
      }}
      onPlaying={({ currentTarget }) => {
        if (showVideo || frameRequest.current !== undefined) return;
        if (typeof currentTarget.requestVideoFrameCallback === "function") {
          frameRequest.current = currentTarget.requestVideoFrameCallback(() => {
            frameRequest.current = undefined;
            setShowVideo(true);
          });
        } else {
          setShowVideo(true);
        }
      }}
      onError={({ currentTarget }) => {
        if (frameRequest.current !== undefined) currentTarget.cancelVideoFrameCallback?.(frameRequest.current);
        frameRequest.current = undefined;
        setShowVideo(false);
      }}
    />
  );
}

const VideoBackground = ({
  src, poster, className = "", overlayClassName, startWhenVisible = false,
}: VideoBackgroundProps) => {
  const container = useRef<HTMLDivElement>(null);
  const [canStart, setCanStart] = useState(!startWhenVisible);

  useEffect(() => {
    const element = container.current;
    if (canStart || !element) return;
    if (typeof IntersectionObserver !== "function") {
      setCanStart(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setCanStart(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [canStart]);

  return (
    <div ref={container} className="absolute inset-0 overflow-hidden bg-charcoal">
      <img
        src={poster}
        alt=""
        fetchPriority="high"
        decoding="async"
        className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${className}`}
      />
      {canStart && <HeroVideo key={src} src={src} className={className} />}
      {overlayClassName && <div className={`absolute inset-0 ${overlayClassName}`} />}
    </div>
  );
};

export default VideoBackground;
