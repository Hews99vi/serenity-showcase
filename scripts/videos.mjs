// Release baselines from public/videos in e3513ff.
export const videos = {
  "/videos/hero-background.mp4": {
    size: 17304714,
    sha256: "1a77da6d080d1da1c0b078888f54a7388187f34d426dfbbe6dcd5ca437de8ef3",
  },
  "/videos/portfolio-hero.mp4": {
    size: 18435138,
    sha256: "06cdfdd34305e9efe4d02f8aa2e7b634a3e700a9d88d6196704f4725a68aae62",
  },
};

// FFmpeg stream-copy editions with the playback index before the media payload.
export const fastStartVideos = {
  "/videos/hero-background-faststart.mp4": {
    size: 17304002,
    sha256: "a876d5e5a152feafee0a493619652a8e779e6557af4626ebd7a75a70a19f251c",
  },
  "/videos/portfolio-hero-faststart.mp4": {
    size: 18434442,
    sha256: "0ed011f999291b8761766f7938cf11f02b080156036f0c7e1cf46790bb86c21a",
  },
};

export const servedVideos = { ...videos, ...fastStartVideos };
