"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDown, Check } from "lucide-react";
import { activateOnKeyDown } from "@/components/ui/activateOnKeyDown";

export interface SelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  icon?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

export default function CustomSelect({ value, options, onChange, icon, ariaLabel, className = "" }: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const selected = options.find((option) => option.value === value);

  const closeSelect = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const first = listRef.current?.querySelector<HTMLElement>('[role="option"]');
    (active ?? first)?.focus();
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    activateOnKeyDown(event);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(true);
    }
    if (event.key === "Escape") {
      event.stopPropagation();
      closeSelect();
    }
  };

  const handleListKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    event.stopPropagation();
    const options = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const current = options.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = current < 0 ? 0 : (current + direction + options.length) % options.length;
      options[next]?.focus();
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      options[event.key === "Home" ? 0 : options.length - 1]?.focus();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeSelect();
    }
    if (event.key === "Tab") setOpen(false);
  };

  return (
    <div
      className={`relative ${className}`}
      ref={wrapRef}
      data-custom-select=""
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-sm font-semibold transition-all duration-200 cursor-pointer outline-none ${open
          ? "bg-accent/15 border-accent/50 text-white"
          : "bg-surface border-border text-fg hover:border-fg-secondary/50"
          }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon && <span className={open ? "text-accent" : "text-muted"}>{icon}</span>}
          <span className="truncate">{selected?.label ?? "—"}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 flex-none text-muted transition-transform duration-200 ${open ? "rotate-180 text-accent" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            onKeyDown={handleListKeyDown}
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="absolute left-0 top-full mt-2 z-50 min-w-full w-max max-w-[260px] max-h-[260px] overflow-y-auto bg-surface/98 backdrop-blur-2xl border border-white/[0.12] rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.7)] py-1 scrollbar-hide"
          >
            {options.map((option) => {
              const active = option.value === value;
              return (
                <li key={option.value || "all"}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onKeyDown={activateOnKeyDown}
                    onClick={() => {
                      onChange(option.value);
                      closeSelect();
                    }}
                    className={`w-full flex items-center gap-2 px-4 py-2 text-left text-sm transition-colors cursor-pointer ${active ? "bg-accent/15 text-accent font-bold" : "text-fg hover:bg-white/[0.06] hover:text-white"}`}
                  >
                    <span className="flex-1 truncate">{option.label}</span>
                    {active && <Check className="w-3.5 h-3.5 flex-none text-accent" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
