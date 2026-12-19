// GSAP + Lenis in one place. Import { gsap, ScrollTrigger, useGSAP, lenis } from here, not from the packages.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

// GSAP's ticker drives Lenis so ScrollTrigger and smooth scroll share one frame loop.
// Lenis switches itself off for prefers-reduced-motion; nested scrollers (sheets, lists) keep native scrolling.
// Put data-lenis-prevent on elements that use the wheel themselves (zoom/pan canvases, maps).
export const lenis = typeof window === "undefined" ? null : new Lenis({ autoRaf: false, allowNestedScroll: true });
if (lenis) {
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

/** Scrolls a sideways strip of tabs so its current one is in view. The strip must be positioned. */
export function centerCurrent(strip: HTMLElement | null) {
  const el = strip?.querySelector<HTMLElement>("[aria-current]");
  if (strip && el) strip.scrollTo({ left: el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
}

export { gsap, ScrollTrigger, useGSAP };
