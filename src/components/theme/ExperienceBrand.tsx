"use client";

import Image from "next/image";
import { site } from "@/config";
import { useTheme } from "@/lib/theme/studio/provider";

/**
 * The site's own brand is the only mark shown. An experience changes layout,
 * type and motion — it never puts another service's name on Cinevo.
 */
export default function ExperienceBrand({ className = "" }: { className?: string }) {
  const { experience } = useTheme();

  if (experience === "cinevo-sketch") {
    return (
      <span className={`xp-sketch-brand ${className}`}>
        <Image src={site.logo.mark} alt="" width={30} height={30} />
        <span>Cinevo</span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- static logo, variable width
    <img src={site.logo.full} alt={site.name} className={className} />
  );
}
