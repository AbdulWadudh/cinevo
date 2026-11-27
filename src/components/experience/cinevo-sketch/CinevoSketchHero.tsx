"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Clapperboard, Play } from "lucide-react";
import { useTrailer } from "@/components/TrailerProvider";
import type { TMDBMedia } from "@/lib/tmdb";
import CinevoSketchSlidePicker from "./CinevoSketchSlidePicker";

interface CinevoSketchHeroProps {
  items: TMDBMedia[];
  trailers?: Record<number, string | null>;
}

const HERO_ROTATION_MS = 6500;

function getTitle(media: TMDBMedia): string {
  return media.title || media.name || "Untitled";
}

function getYear(media: TMDBMedia): string {
  return (media.release_date || media.first_air_date || "").slice(0, 4);
}

function getBackdrop(media: TMDBMedia): string {
  return media.backdrop_path
    ? `https://image.tmdb.org/t/p/w1280${media.backdrop_path}`
    : `https://picsum.photos/seed/cinevo-${media.id}/1920/1080`;
}

function getPoster(media: TMDBMedia): string {
  return media.poster_path
    ? `https://image.tmdb.org/t/p/w500${media.poster_path}`
    : `https://picsum.photos/seed/cinevo-poster-${media.id}/500/750`;
}

function getWatchHref(media: TMDBMedia): string {
  return `/watch/${media.media_type || "movie"}/${media.id}`;
}

export default function CinevoSketchHero({ items, trailers = {} }: CinevoSketchHeroProps) {
  const { openTrailer } = useTrailer();
  const reduceMotion = useReducedMotion();
  const sceneRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [isMotionPaused, setIsMotionPaused] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const isAnimationPaused = isMotionPaused || isInteracting;
  const slides = useMemo(
    () => items.filter((media) => media.backdrop_path || media.poster_path).slice(0, 4), [items],
  );

  useEffect(() => {
    if (reduceMotion || isAnimationPaused || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, HERO_ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [isAnimationPaused, reduceMotion, slides.length]);

  const safeIndex = slides.length > 0 ? index % slides.length : 0;
  const current = slides[safeIndex];
  const upcoming = slides[(safeIndex + 1) % slides.length] ?? current;

  const pauseRotation = useCallback(() => setIsInteracting(true), []);
  const resumeRotation = useCallback(() => setIsInteracting(false), []);
  const toggleMotion = useCallback(() => {
    if (isMotionPaused) setIsInteracting(false);
    setIsMotionPaused((paused) => !paused);
  }, [isMotionPaused]);
  const selectSlide = useCallback((nextIndex: number) => setIndex(nextIndex), []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (reduceMotion || event.pointerType !== "mouse") return;
      const scene = sceneRef.current;
      if (!scene) return;
      const bounds = scene.getBoundingClientRect();
      const horizontal = (event.clientX - bounds.left) / bounds.width * 2 - 1;
      const vertical = (event.clientY - bounds.top) / bounds.height * 2 - 1;
      scene.style.setProperty("--cs-x", horizontal.toFixed(3));
      scene.style.setProperty("--cs-y", vertical.toFixed(3));
    },
    [reduceMotion],
  );

  const resetPointer = useCallback(() => {
    sceneRef.current?.style.setProperty("--cs-x", "0");
    sceneRef.current?.style.setProperty("--cs-y", "0");
  }, []);

  const playTrailer = useCallback(() => {
    if (!current) return;
    openTrailer({
      id: String(current.id),
      mediaType: (current.media_type as "movie" | "tv") || "movie",
      title: getTitle(current),
      rating: current.vote_average,
      date: current.release_date || current.first_air_date,
      key: trailers[current.id],
    });
  }, [current, openTrailer, trailers]);

  if (!current) return null;

  return (
    <motion.section
      className="cs-hero"
      aria-labelledby="cinevo-sketch-title"
      data-motion-paused={isAnimationPaused}
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: [0.2, 0.8, 0.2, 1] }}
      onMouseEnter={pauseRotation}
      onMouseLeave={resumeRotation}
    >
      <motion.div
        className="cs-hero-copy"
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.08, ease: "easeOut" }}
      >
        <Link href="/browse" className="cs-announcement">
          <b>New</b>
          <span>Fresh stories, every day</span>
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
        <h1 id="cinevo-sketch-title" className="cs-title">
          Find your next,
          <br />
          <em>favorite.<span className="cs-underline" aria-hidden="true" /></em>
        </h1>
        <p className="cs-lede">
          Browse trending movies, popular series and live radio. Press play when something catches
          your eye, or pick a mood and jump straight into a collection.
        </p>
        <div className="cs-actions">
          <Link href={getWatchHref(current)} className="cs-btn">
            <Play className="size-4 fill-current" aria-hidden="true" />
            Start watching
          </Link>
          <button
            type="button"
            className="cs-btn cs-btn--ghost"
            onClick={playTrailer}
            aria-label={`Watch ${getTitle(current)} trailer`}
          >
            <Clapperboard className="size-4" aria-hidden="true" />
            Watch trailer
          </button>
        </div>
        <ul className="cs-trust" aria-label="Why Cinevo Sketch">
          <li>Browse without an account</li>
          <li>Trailers play inline</li>
          <li>Continue on any device</li>
        </ul>
        <span className="sr-only" aria-live="polite">
          Now featuring {getTitle(current)}
        </span>
      </motion.div>

      <motion.div
        className="cs-scene-wrap"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.97, rotate: -1.5 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 0.7, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
      >
        <div
          ref={sceneRef}
          className="cs-scene"
          aria-hidden="true"
          onPointerMove={handlePointerMove}
          onPointerLeave={resetPointer}
        >
          <div className="cs-shelf"><i /><i /><i /><i /></div>
          <span className="cs-doodle cs-doodle--one">one mouse!</span>
          <span className="cs-doodle cs-doodle--two">up next</span>
          <span className="cs-doodle cs-doodle--three">your couch calling</span>

          <div className="cs-window cs-window--mac">
            <div className="cs-window-bar"><i /><i /><i /><b>Cinevo</b></div>
            <div className="cs-screen">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={current.id}
                  className="cs-screen-art"
                  initial={reduceMotion ? false : { opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduceMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.55, ease: "easeOut" }}
                >
                  <Image src={getBackdrop(current)} alt="" fill sizes="520px" priority />
                </motion.div>
              </AnimatePresence>
              <div className="cs-screen-copy">
                <b>{getTitle(current)}</b>
                <span>{getYear(current)} · ★ {current.vote_average.toFixed(1)}</span>
              </div>
            </div>
          </div>

          {upcoming && (
            <div className="cs-window cs-window--pc">
              <div className="cs-window-bar"><i /><i /><i /><b>Up next</b></div>
              <div className="cs-screen">
                <Image src={getBackdrop(upcoming)} alt="" fill sizes="420px" />
                <div className="cs-screen-copy">
                  <b>{getTitle(upcoming)}</b>
                  <span>{getYear(upcoming)} · ready when you are</span>
                </div>
              </div>
            </div>
          )}

          <div className="cs-sticky">
            <b>{getTitle(current)}</b>
            <span>{getYear(current)} · {current.vote_average.toFixed(1)} / 10</span>
          </div>

          <div className="cs-phone"><div className="cs-phone-screen"><div className="cs-phone-poster">
            <Image src={getPoster(current)} alt="" fill sizes="90px" />
          </div></div></div>

          <div className="cs-flying-poster">
            <Image src={getPoster(current)} alt="" fill sizes="90px" />
          </div>

          <div className="cs-cursor">
            <svg viewBox="0 0 20 24"><path d="M2 2 L18 12 L10 13 L7 21 Z" /></svg>
          </div>
        </div>

        <CinevoSketchSlidePicker
          slides={slides}
          activeIndex={safeIndex}
          isMotionPaused={isMotionPaused}
          onSelect={selectSlide}
          onToggleMotion={toggleMotion}
        />
      </motion.div>
    </motion.section>
  );
}
