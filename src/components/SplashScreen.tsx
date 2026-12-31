import { motion } from "framer-motion";
import heroLogo from "@/assets/serenity-hero-logo.png";
import { heroMedia } from "@/lib/hero-media";

interface SplashScreenProps {
  onComplete: () => void;
  tagline: string;
}

const SplashScreen = ({ onComplete, tagline }: SplashScreenProps) => {
  return (
    <motion.div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center"
      style={{
        background: `linear-gradient(#303030bb, #303030ee), #303030 url("${heroMedia("home").poster}") center / cover no-repeat`,
      }}
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: 0.45, delay: 0.85, ease: "easeInOut" }}
      onAnimationComplete={onComplete}
    >
      <motion.img
        src={heroLogo}
        alt="Serenity Wedding Films"
        className="w-32 sm:w-40 md:w-48 h-auto"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      />

      <motion.p
        className="text-cream/70 text-[10px] sm:text-xs tracking-[0.12em] uppercase mt-4 font-sans font-light text-center max-w-[260px] sm:max-w-none px-4"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.2, ease: "easeOut" }}
      >
        {tagline}
      </motion.p>

      <motion.div
        className="mt-8 h-px bg-cream/30 overflow-hidden"
        initial={{ width: 0 }}
        animate={{ width: 120 }}
        transition={{ duration: 0.65, delay: 0.1, ease: "easeInOut" }}
      />
    </motion.div>
  );
};

export default SplashScreen;
