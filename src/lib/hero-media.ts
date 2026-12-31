const defaultHeroMedia = {
  home: "/videos/hero-background",
  portfolio: "/videos/portfolio-hero",
};

export function heroMedia(page: keyof typeof defaultHeroMedia, source?: string) {
  const base = defaultHeroMedia[page];
  return {
    src: source && source !== base + ".mp4" ? source : base + "-faststart.mp4",
    poster: base + "-poster.jpg",
  };
}
