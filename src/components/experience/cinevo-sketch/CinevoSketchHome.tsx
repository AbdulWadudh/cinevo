import { ArrowUpRight, Film, MoveHorizontal, Radio, Sparkles, Tv } from "lucide-react";
import Link from "next/link";
import ExperienceFooter from "@/components/dashboard/ExperienceFooter";
import MediaCarousel from "@/components/dashboard/MediaCarousel";
import Nav from "@/components/Nav";
import type { TMDBMedia } from "@/lib/tmdb";
import CinevoSketchHero from "./CinevoSketchHero";

interface CinevoSketchHomeProps {
  trendingMovies: TMDBMedia[];
  trendingTV: TMDBMedia[];
  airingToday: TMDBMedia[];
  marvel: TMDBMedia[];
  dc: TMDBMedia[];
  bollywood: TMDBMedia[];
  heroTrailers: Record<number, string | null>;
}

const PAIR_CARDS = [
  {
    title: "Action ↔ Adventure",
    description: "Big screens, bigger stakes. Start with the films that move fastest.",
    href: "/?genre=28&genreName=Action",
    icon: Film,
  },
  {
    title: "Sci-Fi ↔ Fantasy",
    description: "Other worlds, strange signals and the shows worth staying in for.",
    href: "/?genre=878&genreName=Sci-Fi",
    icon: Sparkles,
  },
  {
    title: "Comedy ↔ Chaos",
    description: "A lighter drawer for bad days, good parties and everything between.",
    href: "/?genre=35&genreName=Comedy",
    icon: Tv,
  },
  {
    title: "Live ↔ Radio",
    description: "Keep the desk warm with music, talk and stations from around the world.",
    href: "/radio",
    icon: Radio,
  },
] as const;

export default function CinevoSketchHome({
  trendingMovies,
  trendingTV,
  airingToday,
  marvel,
  dc,
  bollywood,
  heroTrailers,
}: CinevoSketchHomeProps) {
  return (
    <div className="cs-home overflow-x-hidden">
      <Nav />
      {trendingMovies.length > 0 ? (
        <CinevoSketchHero items={trendingMovies} trailers={heroTrailers} />
      ) : (
        <section className="cs-hero cs-hero-empty" aria-labelledby="cinevo-sketch-empty-title">
          <div className="cs-hero-copy">
            <h1 id="cinevo-sketch-empty-title" className="cs-title">Nothing to show yet.</h1>
            <p className="cs-lede">No featured titles are available right now. Open Browse and choose something worth watching.</p>
            <div className="cs-actions"><Link href="/browse" className="cs-btn">Browse titles</Link></div>
          </div>
          <div className="cs-scene" aria-hidden="true"><div className="cs-empty-note"><b>Nothing pinned up yet.</b><span>Try Browse.</span></div></div>
        </section>
      )}

      <section className="cs-section" aria-labelledby="cinevo-sketch-pairs-title">
        <div className="cs-section-head">
          <h2 id="cinevo-sketch-pairs-title">Browse by mood</h2>
          <p>
            Choose a mood and jump straight into a collection of movies, series or live radio.
          </p>
        </div>
        <div className="cs-pair-grid">
          {PAIR_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link key={card.title} href={card.href} className="cs-pair-card">
                <span className="cs-pair-number" aria-hidden="true"><Icon className="size-4" /></span>
                <span className="cs-device-doodle" aria-hidden="true"><i /><i /><b><MoveHorizontal className="size-5" /></b></span>
                <h3>{card.title}</h3>
                <p>{card.description}</p>
                <ArrowUpRight className="cs-pair-arrow" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>

      <div id="trending">
        <MediaCarousel
          title="Trending now"
          items={trendingMovies}
          mediaType="movie"
          badge="trend"
          source={{ kind: "trending", mediaType: "movie" }}
        />
      </div>
      <MediaCarousel
        title="Series worth staying in for"
        items={trendingTV}
        mediaType="tv"
        source={{ kind: "trending", mediaType: "tv" }}
      />
      <MediaCarousel
        title="Just landed"
        items={airingToday}
        mediaType="tv"
        badge="new"
        source={{ kind: "airingToday", mediaType: "tv" }}
      />
      <MediaCarousel
        title="Superhero night"
        items={marvel}
        mediaType="movie"
        source={{ kind: "company", value: "420|7505", mediaType: "movie" }}
      />
      <MediaCarousel
        title="After the credits"
        items={dc}
        mediaType="movie"
        source={{ kind: "company", value: "9993|429|128064", mediaType: "movie" }}
      />
      <MediaCarousel
        title="Bollywood, loud and proud"
        items={bollywood}
        mediaType="movie"
        source={{ kind: "language", value: "hi", mediaType: "movie" }}
      />

      <ExperienceFooter />
    </div>
  );
}
