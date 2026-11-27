"use client";

import { gsap } from "gsap";
import { Menu, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import "./StaggeredMenu.css";

export interface StaggeredMenuItem {
	label: string;
	ariaLabel?: string;
	link: string;
}

export interface StaggeredMenuSocialItem {
	label: string;
	link: string;
}

interface StaggeredMenuProps {
	position?: "left" | "right";
	colors?: string[];
	items?: StaggeredMenuItem[];
	socialItems?: StaggeredMenuSocialItem[];
	displaySocials?: boolean;
	displayItemNumbering?: boolean;
	className?: string;
	logoUrl?: string;
	/** Custom brand mark (e.g. an experience wordmark) in place of the image. */
	logo?: React.ReactNode;
	/** If set, the logo links here (e.g. "/" for home). */
	logoHref?: string;
	menuButtonColor?: string;
	openMenuButtonColor?: string;
	accentColor?: string;
	changeMenuColorOnOpen?: boolean;
	isFixed?: boolean;
	closeOnClickAway?: boolean;
	/** Custom content pinned to the bottom of the panel (e.g. icon buttons). */
	panelFooter?: React.ReactNode;
	/** Controls shown in the header next to the toggle (e.g. search, bell). */
	headerExtras?: React.ReactNode;
	/** Current route — the matching item gets aria-current for active styling. */
	currentPath?: string;
	onMenuOpen?: () => void;
	onMenuClose?: () => void;
}

export const StaggeredMenu = ({
	position = "right",
	colors = ["#B497CF", "#5227FF"],
	items = [],
	socialItems = [],
	displaySocials = true,
	displayItemNumbering = true,
	className,
	logoUrl = "/src/assets/logos/reactbits-gh-white.svg",
	logo,
	logoHref,
	menuButtonColor = "#fff",
	openMenuButtonColor = "#fff",
	accentColor = "#5227FF",
	changeMenuColorOnOpen = true,
	isFixed = false,
	closeOnClickAway = true,
	panelFooter,
	headerExtras,
	currentPath,
	onMenuOpen,
	onMenuClose,
}: StaggeredMenuProps) => {
	const [open, setOpen] = useState(false);
	const reduceMotion = useReducedMotion();
	const openRef = useRef(false);
	const panelRef = useRef<HTMLElement | null>(null);
	const preLayersRef = useRef<HTMLDivElement | null>(null);
	const preLayerElsRef = useRef<HTMLElement[]>([]);
	const iconRef = useRef<HTMLSpanElement | null>(null);
	const textInnerRef = useRef<HTMLSpanElement | null>(null);
	const textWrapRef = useRef<HTMLSpanElement | null>(null);
	const [textLines, setTextLines] = useState<string[]>(["Menu", "Close"]);

	const openTlRef = useRef<gsap.core.Timeline | null>(null);
	const closeTweenRef = useRef<gsap.core.Tween | null>(null);
	const spinTweenRef = useRef<gsap.core.Tween | null>(null);
	const textCycleAnimRef = useRef<gsap.core.Tween | null>(null);
	const colorTweenRef = useRef<gsap.core.Tween | null>(null);
	const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
	const busyRef = useRef(false);
	const itemEntranceTweenRef = useRef<gsap.core.Tween | null>(null);

	useLayoutEffect(() => {
		const ctx = gsap.context(() => {
			const panel = panelRef.current;
			const preContainer = preLayersRef.current;
			const icon = iconRef.current;
			const textInner = textInnerRef.current;
			if (!panel || !icon || !textInner) return;

			let preLayers: HTMLElement[] = [];
			if (preContainer) {
				preLayers = Array.from(preContainer.querySelectorAll(".sm-prelayer"));
			}
			preLayerElsRef.current = preLayers;

			const offscreen = position === "left" ? -100 : 100;
			if (reduceMotion) {
				gsap.set(panel, { xPercent: offscreen, opacity: 1 });
				gsap.set(preLayers, { opacity: 0 });
			} else {
				gsap.set([panel, ...preLayers], { xPercent: offscreen, opacity: 1 });
			}
			if (preContainer) {
				gsap.set(preContainer, { xPercent: 0, opacity: 1 });
			}
			gsap.set(icon, { scale: 1, opacity: 1, transformOrigin: "50% 50%" });
			gsap.set(textInner, { yPercent: 0 });
			if (toggleBtnRef.current)
				gsap.set(toggleBtnRef.current, { color: menuButtonColor });
		});
		return () => ctx.revert();
	}, [menuButtonColor, position, reduceMotion]);

	const buildOpenTimeline = useCallback(() => {
		const panel = panelRef.current;
		const layers = preLayerElsRef.current;
		if (!panel) return null;

		openTlRef.current?.kill();
		if (closeTweenRef.current) {
			closeTweenRef.current.kill();
			closeTweenRef.current = null;
		}
		itemEntranceTweenRef.current?.kill();

		const itemEls = Array.from(panel.querySelectorAll(".sm-panel-itemLabel"));
		const numberEls = Array.from(
			panel.querySelectorAll(".sm-panel-list[data-numbering] .sm-panel-item"),
		);
		const socialTitle = panel.querySelector(".sm-socials-title");
		const socialLinks = Array.from(panel.querySelectorAll(".sm-socials-link"));
		const footerEl = panel.querySelector(".sm-panel-footer");

		const offscreen = position === "left" ? -100 : 100;
		const layerStates = layers.map((el) => ({ el, start: offscreen }));
		const panelStart = offscreen;

		if (itemEls.length) {
			gsap.set(itemEls, { yPercent: 140, rotate: 10 });
		}
		if (numberEls.length) {
			gsap.set(numberEls, { "--sm-num-opacity": 0 });
		}
		if (socialTitle) {
			gsap.set(socialTitle, { opacity: 0 });
		}
		if (socialLinks.length) {
			gsap.set(socialLinks, { y: 25, opacity: 0 });
		}
		if (footerEl) {
			gsap.set(footerEl, { y: 25, opacity: 0 });
		}

		const tl = gsap.timeline({ paused: true });

		layerStates.forEach((ls, i) => {
			tl.fromTo(
				ls.el,
				{ xPercent: ls.start },
				{ xPercent: 0, duration: 0.5, ease: "power4.out" },
				i * 0.07,
			);
		});
		const lastTime = layerStates.length ? (layerStates.length - 1) * 0.07 : 0;
		const panelInsertTime = lastTime + (layerStates.length ? 0.08 : 0);
		const panelDuration = 0.65;
		tl.fromTo(
			panel,
			{ xPercent: panelStart },
			{ xPercent: 0, duration: panelDuration, ease: "power4.out" },
			panelInsertTime,
		);

		if (itemEls.length) {
			const itemsStartRatio = 0.15;
			const itemsStart = panelInsertTime + panelDuration * itemsStartRatio;
			tl.to(
				itemEls,
				{
					yPercent: 0,
					rotate: 0,
					duration: 1,
					ease: "power4.out",
					stagger: { each: 0.1, from: "start" },
				},
				itemsStart,
			);
			if (numberEls.length) {
				tl.to(
					numberEls,
					{
						duration: 0.6,
						ease: "power2.out",
						"--sm-num-opacity": 1,
						stagger: { each: 0.08, from: "start" },
					},
					itemsStart + 0.1,
				);
			}
		}

		if (socialTitle || socialLinks.length) {
			const socialsStart = panelInsertTime + panelDuration * 0.4;
			if (socialTitle) {
				tl.to(
					socialTitle,
					{ opacity: 1, duration: 0.5, ease: "power2.out" },
					socialsStart,
				);
			}
			if (socialLinks.length) {
				tl.to(
					socialLinks,
					{
						y: 0,
						opacity: 1,
						duration: 0.55,
						ease: "power3.out",
						stagger: { each: 0.08, from: "start" },
						onComplete: () => {
							gsap.set(socialLinks, { clearProps: "opacity" });
						},
					},
					socialsStart + 0.04,
				);
			}
		}

		if (footerEl) {
			const footerStart = panelInsertTime + panelDuration * 0.45;
			tl.to(
				footerEl,
				{ y: 0, opacity: 1, duration: 0.5, ease: "power3.out" },
				footerStart,
			);
		}

		openTlRef.current = tl;
		return tl;
	}, [position]);

	const playOpen = useCallback(() => {
		if (reduceMotion) {
			const panel = panelRef.current;
			if (panel) gsap.set(panel, { xPercent: 0, opacity: 1 });
			gsap.set(preLayerElsRef.current, { opacity: 0 });
			const itemEls = panel
				? Array.from(panel.querySelectorAll(".sm-panel-itemLabel"))
				: [];
			gsap.set(itemEls, { yPercent: 0, rotate: 0, opacity: 1 });
			busyRef.current = false;
			return;
		}
		if (busyRef.current) return;
		busyRef.current = true;
		const tl = buildOpenTimeline();
		if (tl) {
			tl.eventCallback("onComplete", () => {
				busyRef.current = false;
			});
			tl.play(0);
		} else {
			busyRef.current = false;
		}
	}, [buildOpenTimeline, reduceMotion]);

	const playClose = useCallback(() => {
		openTlRef.current?.kill();
		openTlRef.current = null;
		itemEntranceTweenRef.current?.kill();

		const panel = panelRef.current;
		const layers = preLayerElsRef.current;
		if (!panel) return;
		if (reduceMotion) {
			const offscreen = position === "left" ? -100 : 100;
			gsap.set(panel, { xPercent: offscreen, opacity: 1 });
			gsap.set(layers, { opacity: 0 });
			busyRef.current = false;
			return;
		}

		const all = [...layers, panel];
		closeTweenRef.current?.kill();
		const offscreen = position === "left" ? -100 : 100;
		closeTweenRef.current = gsap.to(all, {
			xPercent: offscreen,
			duration: 0.32,
			ease: "power3.in",
			overwrite: "auto",
			onComplete: () => {
				const itemEls = Array.from(
					panel.querySelectorAll(".sm-panel-itemLabel"),
				);
				if (itemEls.length) {
					gsap.set(itemEls, { yPercent: 140, rotate: 10 });
				}
				const numberEls = Array.from(
					panel.querySelectorAll(
						".sm-panel-list[data-numbering] .sm-panel-item",
					),
				);
				if (numberEls.length) {
					gsap.set(numberEls, { "--sm-num-opacity": 0 });
				}
				const socialTitle = panel.querySelector(".sm-socials-title");
				const socialLinks = Array.from(
					panel.querySelectorAll(".sm-socials-link"),
				);
				if (socialTitle) gsap.set(socialTitle, { opacity: 0 });
				if (socialLinks.length) gsap.set(socialLinks, { y: 25, opacity: 0 });
				const footerEl = panel.querySelector(".sm-panel-footer");
				if (footerEl) gsap.set(footerEl, { y: 25, opacity: 0 });
				busyRef.current = false;
			},
		});
	}, [position, reduceMotion]);

	const animateIcon = useCallback(
		(opening: boolean) => {
			const icon = iconRef.current;
			if (!icon) return;
			spinTweenRef.current?.kill();
			if (reduceMotion) {
				gsap.set(icon, { scale: 1, opacity: 1 });
				return;
			}
			// The icon glyph swaps (hamburger ↔ X) via state; quick upright pop only.
			spinTweenRef.current = gsap.fromTo(
				icon,
				{ scale: 0.7, opacity: 0.4 },
				{
					scale: 1,
					opacity: 1,
					duration: 0.28,
					ease: "power3.out",
					overwrite: "auto",
				},
			);
		},
		[reduceMotion],
	);

	const animateColor = useCallback(
		(opening: boolean) => {
			const btn = toggleBtnRef.current;
			if (!btn) return;
			colorTweenRef.current?.kill();
			if (reduceMotion) {
				gsap.set(btn, {
					color: opening ? openMenuButtonColor : menuButtonColor,
				});
				return;
			}
			if (changeMenuColorOnOpen) {
				const targetColor = opening ? openMenuButtonColor : menuButtonColor;
				colorTweenRef.current = gsap.to(btn, {
					color: targetColor,
					delay: 0.18,
					duration: 0.3,
					ease: "power2.out",
				});
			} else {
				gsap.set(btn, { color: menuButtonColor });
			}
		},
		[openMenuButtonColor, menuButtonColor, changeMenuColorOnOpen, reduceMotion],
	);

	React.useEffect(() => {
		if (toggleBtnRef.current) {
			if (changeMenuColorOnOpen) {
				const targetColor = openRef.current
					? openMenuButtonColor
					: menuButtonColor;
				gsap.set(toggleBtnRef.current, { color: targetColor });
			} else {
				gsap.set(toggleBtnRef.current, { color: menuButtonColor });
			}
		}
	}, [changeMenuColorOnOpen, menuButtonColor, openMenuButtonColor]);

	const animateText = useCallback(
		(opening: boolean) => {
			const inner = textInnerRef.current;
			if (!inner) return;
			textCycleAnimRef.current?.kill();
			if (reduceMotion) {
				setTextLines([opening ? "Close" : "Menu"]);
				gsap.set(inner, { yPercent: 0 });
				return;
			}

			const currentLabel = opening ? "Menu" : "Close";
			const targetLabel = opening ? "Close" : "Menu";
			const cycles = 3;
			const seq = [currentLabel];
			let last = currentLabel;
			for (let i = 0; i < cycles; i++) {
				last = last === "Menu" ? "Close" : "Menu";
				seq.push(last);
			}
			if (last !== targetLabel) seq.push(targetLabel);
			seq.push(targetLabel);
			setTextLines(seq);

			gsap.set(inner, { yPercent: 0 });
			const lineCount = seq.length;
			const finalShift = ((lineCount - 1) / lineCount) * 100;
			textCycleAnimRef.current = gsap.to(inner, {
				yPercent: -finalShift,
				duration: 0.5 + lineCount * 0.07,
				ease: "power4.out",
			});
		},
		[reduceMotion],
	);

	const toggleMenu = useCallback(() => {
		const target = !openRef.current;
		openRef.current = target;
		setOpen(target);
		if (target) {
			onMenuOpen?.();
			playOpen();
		} else {
			onMenuClose?.();
			playClose();
		}
		animateIcon(target);
		animateColor(target);
		animateText(target);
	}, [
		playOpen,
		playClose,
		animateIcon,
		animateColor,
		animateText,
		onMenuOpen,
		onMenuClose,
	]);

	const closeMenu = useCallback(() => {
		if (openRef.current) {
			openRef.current = false;
			setOpen(false);
			onMenuClose?.();
			playClose();
			animateIcon(false);
			animateColor(false);
			animateText(false);
		}
	}, [playClose, animateIcon, animateColor, animateText, onMenuClose]);

	useDialogFocus(open, closeMenu, panelRef);

	React.useEffect(() => {
		if (!closeOnClickAway || !open) return;

		const handleClickOutside = (event: MouseEvent) => {
			const t = event.target as Node;
			if (
				panelRef.current &&
				!panelRef.current.contains(t) &&
				toggleBtnRef.current &&
				!toggleBtnRef.current.contains(t)
			) {
				closeMenu();
			}
		};

		document.addEventListener("mousedown", handleClickOutside);
		return () => {
			document.removeEventListener("mousedown", handleClickOutside);
		};
	}, [closeOnClickAway, open, closeMenu]);

	const logoNode = logo ? (
		<span className="sm-logo-custom">{logo}</span>
	) : (
		// eslint-disable-next-line @next/next/no-img-element -- logo, variable width
		<img
			src={logoUrl || "/src/assets/logos/reactbits-gh-white.svg"}
			alt="Logo"
			className="sm-logo-img"
			draggable={false}
			width={110}
			height={24}
		/>
	);

	return (
		<div
			className={
				(className ? className + " " : "") +
				"staggered-menu-wrapper" +
				(isFixed ? " fixed-wrapper" : "")
			}
			style={
				accentColor
					? ({ ["--sm-accent"]: accentColor } as React.CSSProperties)
					: undefined
			}
			data-position={position}
			data-open={open || undefined}
		>
			<div ref={preLayersRef} className="sm-prelayers" aria-hidden="true">
				{(() => {
					const raw =
						colors && colors.length
							? colors.slice(0, 4)
							: ["#1e1e22", "#35353c"];
					const arr = [...raw];
					if (arr.length >= 3) {
						const mid = Math.floor(arr.length / 2);
						arr.splice(mid, 1);
					}
					return arr.map((c, i) => (
						<div key={i} className="sm-prelayer" style={{ background: c }} />
					));
				})()}
			</div>
			<header
				className="staggered-menu-header"
				aria-label="Main navigation header"
			>
				<div className="sm-logo" aria-label="Logo">
					{logoHref ? (
						<Link
							href={logoHref}
							aria-label="Home"
							className="sm-logo-link"
							onClick={closeMenu}
						>
							{logoNode}
						</Link>
					) : (
						logoNode
					)}
				</div>
				<div className="sm-header-actions">
					{headerExtras}
					<button
						ref={toggleBtnRef}
						className="sm-toggle"
						aria-label={open ? "Close menu" : "Open menu"}
						aria-expanded={open}
						aria-controls="staggered-menu-panel"
						onClick={toggleMenu}
						type="button"
					>
						<span
							ref={textWrapRef}
							className="sm-toggle-textWrap"
							aria-hidden="true"
						>
							<span ref={textInnerRef} className="sm-toggle-textInner">
								{textLines.map((l, i) => (
									<span className="sm-toggle-line" key={i}>
										{l}
									</span>
								))}
							</span>
						</span>
						<span ref={iconRef} className="sm-icon" aria-hidden="true">
							{open ? (
								<X className="sm-icon-glyph" />
							) : (
								<Menu className="sm-icon-glyph" />
							)}
						</span>
					</button>
				</div>
			</header>

			{/* `inert` rather than aria-hidden: the closed panel keeps its links in the
          DOM, so they have to leave the tab order as well as the a11y tree. */}
			<aside
				id="staggered-menu-panel"
				ref={panelRef}
				className="staggered-menu-panel"
				inert={!open}
				role="dialog"
				aria-modal="true"
				aria-label="Navigation menu"
				tabIndex={-1}
			>
				<div className="sm-panel-inner">
					<ul
						className="sm-panel-list"
						role="list"
						data-numbering={displayItemNumbering || undefined}
					>
						{items && items.length ? (
							items.map((it, idx) => (
								<li className="sm-panel-itemWrap" key={it.label + idx}>
									<Link
										className="sm-panel-item"
										href={it.link}
										aria-label={it.ariaLabel}
										aria-current={
											currentPath && it.link === currentPath
												? "page"
												: undefined
										}
										data-index={idx + 1}
										onClick={closeMenu}
									>
										<span className="sm-panel-itemLabel">{it.label}</span>
									</Link>
								</li>
							))
						) : (
							<li className="sm-panel-itemWrap" aria-hidden="true">
								<span className="sm-panel-item">
									<span className="sm-panel-itemLabel">No items</span>
								</span>
							</li>
						)}
					</ul>
					{displaySocials && socialItems && socialItems.length > 0 && (
						<div className="sm-socials" aria-label="Social links">
							<h3 className="sm-socials-title">Socials</h3>
							<ul className="sm-socials-list" role="list">
								{socialItems.map((s, i) => (
									<li key={s.label + i} className="sm-socials-item">
										<a
											href={s.link}
											target="_blank"
											rel="noopener noreferrer"
											className="sm-socials-link"
										>
											{s.label}
										</a>
									</li>
								))}
							</ul>
						</div>
					)}
					{panelFooter && <div className="sm-panel-footer">{panelFooter}</div>}
				</div>
			</aside>
		</div>
	);
};

export default StaggeredMenu;
