import { Pause, Play } from "lucide-react";
import type { TMDBMedia } from "@/lib/tmdb";

interface CinevoSketchSlidePickerProps {
  slides: TMDBMedia[];
  activeIndex: number;
  isMotionPaused: boolean;
  onSelect: (index: number) => void;
  onToggleMotion: () => void;
}

function getTitle(media: TMDBMedia): string {
  return media.title || media.name || "Untitled";
}

export default function CinevoSketchSlidePicker({
  slides,
  activeIndex,
  isMotionPaused,
  onSelect,
  onToggleMotion,
}: CinevoSketchSlidePickerProps) {
  return (
    <div className="cs-slide-picker" role="group" aria-label="Featured title and motion controls">
      <span className="cs-slide-note">pick a title</span>
      {slides.map((media, slideIndex) => (
        <button
          key={media.id}
          type="button"
          className="cs-slide-dot"
          aria-label={`Feature ${getTitle(media)}`}
          aria-current={slideIndex === activeIndex ? "true" : undefined}
          onClick={() => onSelect(slideIndex)}
        >
          <span />
        </button>
      ))}
      <button
        type="button"
        className="cs-motion-toggle"
        aria-label={isMotionPaused ? "Resume desk animation" : "Pause desk animation"}
        aria-pressed={isMotionPaused}
        onClick={onToggleMotion}
      >
        {isMotionPaused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
