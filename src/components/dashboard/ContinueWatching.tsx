"use client";

import { ChevronRight, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTransition } from "react";
import { deleteWatchEntries } from "@/app/actions/progress";
import TitleHoverCard from "@/components/hover/TitleHoverCard";
import WishlistHeart from "@/components/wishlist/WishlistHeart";
import DecayBorder from "@/components/media/DecayBorder";
import type { TMDBMedia } from "@/lib/tmdb";
import {
	entryKey,
	removeEntries,
	useWatchHistory,
	type WatchEntry,
} from "@/lib/watchStore";

export default function ContinueWatching() {
	const history = useWatchHistory();
	const [, startTransition] = useTransition();

	// Collapse a TV series to a single card (its most recent episode). The list
	// is already newest-first, so keep the first occurrence per title.
	const seen = new Set<string>();
	const progressList = history.filter((item) => {
		const key = `${item.mediaType}:${item.mediaId}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});

	// Remove every stored entry for a title (all seasons) — local + DB.
	const removeFromHistory = (item: WatchEntry) => {
		const entries = history.filter(
			(e) => e.mediaType === item.mediaType && e.mediaId === item.mediaId,
		);
		removeEntries(entries.map(entryKey)); // optimistic local removal
		startTransition(async () => {
			await deleteWatchEntries(
				entries.map((e) => ({
					mediaId: e.mediaId,
					mediaType: e.mediaType,
					season: e.season,
				})),
			);
		});
	};

	if (progressList.length === 0) return null;

	return (
		<section className="px-6 md:px-12 mb-10 w-full animate-fade-in" data-sketch-continue-watching="">
			<div className="flex items-center justify-between mb-4">
				<h2 className="font-display text-xl md:text-2xl font-bold tracking-tight">
					Continue Watching
				</h2>
				<Link
					href="/history"
					className="group inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-muted hover:text-accent transition-colors active:scale-95 duration-200"
				>
					See all
					<ChevronRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
				</Link>
			</div>

			<div className="relative">
				<div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide snap-x">
					{progressList.map((item) => {
						const percent =
							item.duration > 0
								? Math.min(
										100,
										Math.floor((item.progress / item.duration) * 100),
									)
								: 0;
						const watchUrl =
							item.mediaType === "tv"
								? `/watch/tv/${item.mediaId}?season=${item.season || 1}&episode=${item.episode || 1}`
								: `/watch/movie/${item.mediaId}`;
						// History stores one path (poster or backdrop, whichever TMDB had);
						// the preview action supplies the real overview, genres and cast.
						const previewItem: TMDBMedia = {
							id: Number(item.mediaId),
							media_type: item.mediaType,
							title: item.title,
							overview: "",
							poster_path: item.posterPath ?? "",
							backdrop_path: item.posterPath ?? "",
							vote_average: 0,
							genre_ids: [],
						};

						return (
							<TitleHoverCard
								key={`${item.mediaType}:${item.mediaId}`}
								item={previewItem}
								mediaType={item.mediaType}
								href={watchUrl}
								className="flex-none w-[170px] sm:w-[210px] snap-start group"
							>
								<Link href={watchUrl} className="block cursor-pointer">
									{/* Card Image Container */}
									<div className="relative" data-continue-poster-frame="">
									<div
										data-hover-media
										className="relative aspect-[16/10] bg-surface rounded-lg overflow-hidden border border-white/[0.04] shadow-md hover:border-accent hover:-translate-y-1 transition-all duration-300"
									>
										<Image
											src={
												item.posterPath
													? `https://image.tmdb.org/t/p/w500${item.posterPath}`
													: "https://picsum.photos/seed/cinevodefault/300/180"
											}
											alt={item.title}
											fill
											sizes="(max-width: 640px) 170px, 210px"
											className="object-cover brightness-[0.7] group-hover:brightness-[0.45] transition-all duration-500 scale-100 group-hover:scale-105"
										/>
										<DecayBorder />

										{/* Progress Fill Bar (only when there's real progress) */}
										{percent > 0 && (
											<div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/20" data-continue-progress="">
												<div
													style={{ width: `${percent}%` }}
													className="h-full bg-accent-strong rounded-r-md transition-all duration-300"
												/>
											</div>
										)}

										{/* Remaining Time Overlay (only when there's real progress) */}
										{percent > 0 && (
											<div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-[10px] font-semibold text-fg-secondary" data-continue-progress-label="">
												{percent}% watched
											</div>
										)}

										{/* Remove from history (hover) */}
										<button
											onClick={(e) => {
												e.preventDefault();
												e.stopPropagation();
												removeFromHistory(item);
											}}
											title="Remove from history"
											aria-label="Remove from history"
											className="absolute top-2 right-2 z-20 w-8 h-8 rounded-lg bg-black/60 hover:bg-danger/80 border border-white/10 hover:border-danger text-white flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 pointer-fine:min-[900px]:hidden transition-all cursor-pointer"
										>
											<Trash2 className="w-3.5 h-3.5" />
										</button>

										<WishlistHeart
											corner="left"
											className="pointer-fine:min-[900px]:hidden"
											mediaType={item.mediaType === "tv" ? "tv" : "movie"}
											item={
												{
													id: Number(item.mediaId),
													media_type: item.mediaType === "tv" ? "tv" : "movie",
													title: item.title,
													poster_path: item.posterPath || "",
												} as TMDBMedia
											}
										/>
									</div>

									</div>
									{/* Card Meta Content */}
									<div className="pt-2 px-1">
										<h3 className="text-xs sm:text-sm font-semibold truncate text-fg group-hover:text-accent transition-colors">
											{item.title}
										</h3>
										<p className="text-[10px] sm:text-xs text-muted mt-0.5 font-medium">
											{item.mediaType === "tv"
												? `S${item.season} E${item.episode}`
												: "Movie"}
										</p>
									</div>
								</Link>
							</TitleHoverCard>
						);
					})}
				</div>
			</div>
		</section>
	);
}
