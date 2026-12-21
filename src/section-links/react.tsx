"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";

import {
  DEFAULT_SECTION_LINK_OPTIONS,
  assignHeadingIds,
  eligibleHeading,
  fragmentId,
  headingText,
  revealAncestors,
  sectionHref,
  sectionScope,
  type GeneratedIds,
  type SectionLinkOptions,
} from "./index.js";

export type SectionLinksClassNames = {
  button: string;
  icon: string;
  status: string;
};

/**
 * Plain strings, because the component is mounted from a server-component layout and a function
 * prop cannot cross that boundary. `{title}` in `label` is replaced with the heading's text.
 */
export type SectionLinksCopy = {
  label: string;
  copied: string;
  failed: string;
};

export type SectionLinksProps = Partial<SectionLinkOptions> & {
  classes?: Partial<SectionLinksClassNames>;
  copy?: Partial<SectionLinksCopy>;
};

type Status = "idle" | "copied" | "failed";

type HeadingEntry = { heading: HTMLElement; key: number; id: string; title: string };

type Target = {
  heading: HTMLElement;
  id: string;
  title: string;
  top: number;
  left: number;
  size: number;
  color: string;
};

/** How far left of a heading the pointer may be and still be on it — the icon sits in that gutter. */
const GUTTER = 40;
const GAP = 6;
/** On a narrow layout the gap and then the icon shrink to fit the margin, down to these. */
const MIN_GAP = 2;
const MIN_SIZE = 12;
/** Kept clear of the viewport edge. */
const EDGE = 2;
const FEEDBACK_MS = 1600;

const DEFAULT_CLASSES: SectionLinksClassNames = {
  button: "morpheus-section-links__button",
  icon: "morpheus-section-links__icon",
  status: "morpheus-section-links__status",
};

const DEFAULT_COPY: SectionLinksCopy = {
  label: "Copy link to “{title}”",
  copied: "Link copied",
  failed: "Could not copy — the link is in the address bar",
};

/**
 * Low-specificity defaults, so a project's own rule for the same class wins without `!important`.
 * The icon takes the heading's colour at reduced opacity, which keeps it on-brand in light and dark
 * themes without the kit knowing either.
 */
const STYLES = `
:where(.morpheus-section-links__button) {
  position: fixed;
  z-index: 40;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  opacity: 0.45;
  text-decoration: none;
  transition: opacity 120ms ease;
}
:where(.morpheus-section-links__button)[data-visible="true"] {
  animation: morpheus-section-links-in 120ms ease;
}
:where(.morpheus-section-links__button):focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 1px;
}
:where(.morpheus-section-links__button)::before {
  content: "";
  position: absolute;
  right: 0;
  width: 24px;
  height: 24px;
}
:where(.morpheus-section-links__button):hover,
:where(.morpheus-section-links__button):focus-visible,
:where(.morpheus-section-links__button)[data-status="copied"] {
  opacity: 1;
}
:where(.morpheus-section-links__icon) {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
:where(.morpheus-section-links__status) {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@keyframes morpheus-section-links-in {
  from { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  :where(.morpheus-section-links__button)[data-visible] { animation: none; transition: none; }
}
`;

/**
 * Hovering a section heading, or the gutter to its left, shows a link icon there; clicking it puts
 * `page#section` in the address bar and on the clipboard. Mount it once in the HQ layout: it finds
 * headings itself, so no page has to change, and pages added later are covered without anyone
 * remembering to opt in.
 *
 * The links float outside the headings so they can receive Tab focus before a pointer moves. React owns the
 * headings' children: an injected node is wiped by the next text update and, inside a Suspense
 * boundary that has not hydrated yet, turns into a hydration mismatch. The only thing written into
 * a heading is a missing `id`.
 */
export function SectionLinks({ selector, scope, exclude, classes, copy }: SectionLinksProps) {
  const options = useMemo<SectionLinkOptions>(
    () => ({
      selector: selector ?? DEFAULT_SECTION_LINK_OPTIONS.selector,
      scope: scope ?? DEFAULT_SECTION_LINK_OPTIONS.scope,
      exclude: exclude ?? DEFAULT_SECTION_LINK_OPTIONS.exclude,
    }),
    [selector, scope, exclude],
  );
  const classNames = { ...DEFAULT_CLASSES, ...classes };
  const labels = { ...DEFAULT_COPY, ...copy };
  const [headings, setHeadings] = useState<HeadingEntry[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const targetRef = useRef<Target | null>(null);
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const pinned = useRef<HTMLElement | null>(null);
  const show = useCallback((next: Target | null) => {
    const previous = targetRef.current;
    if (sameTarget(previous, next)) return;
    if (previous?.heading !== next?.heading) setStatus("idle");
    targetRef.current = next;
    setTarget(next);
  }, []);
  const generatedRef = useRef<GeneratedIds>(new WeakMap());
  // The navigation whose fragment has been dealt with, by the browser, by this component, or by
  // the reader copying it. Keyed per navigation rather than per URL: returning to the same URL
  // through a link renders fresh headings that need the scroll again, while a heading remounting
  // under the URL the reader is already on must not yank the page.
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    let frame = 0;
    // Keep the focusable link mounted when a generated fragment changes.
    const keys = new WeakMap<HTMLElement, number>();
    let nextKey = 0;
    const refreshLinks = () => {
      const available = sectionHeadings(options);
      const next = available.map((heading) => {
        const key = keys.get(heading) ?? nextKey++;
        keys.set(heading, key);
        return { heading, key, id: heading.id, title: headingText(heading) };
      });
      setHeadings((previous) => (sameHeadings(previous, next) ? previous : next));
      if (pinned.current && !available.includes(pinned.current)) pinned.current = null;
      const current = targetRef.current;
      if (current)
        show(
          available.includes(current.heading) ? measure(current.heading, !!pinned.current) : null,
        );
    };
    const pass = () => {
      frame = 0;
      const assigned = assignHeadingIds(document, options, generatedRef.current);
      refreshLinks();
      const key = navigationKey();
      if (handledRef.current === key) return;
      const wanted = fragmentId(window.location.hash);
      if (!wanted) {
        handledRef.current = key;
      } else if (assigned.has(wanted)) {
        // The browser, or the router, looked for the fragment before this id existed, so a shared
        // link to a generated id would otherwise leave the reader where they were.
        handledRef.current = key;
        const target = document.getElementById(wanted);
        if (target) {
          revealAncestors(target);
          target.scrollIntoView();
        }
      } else if (document.getElementById(wanted)) {
        handledRef.current = key; // an authored id: the browser has already scrolled to it
      }
      // Otherwise the target has not rendered yet; a later pass will find it.
    };
    pass();
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(pass);
    };
    window.addEventListener("resize", schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "hidden",
        "open",
        "inert",
        "aria-hidden",
        "data-section-links",
        "class",
        "style",
        "id",
      ],
    });
    return () => {
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [options, show]);

  useEffect(() => {
    let frame = 0;
    let point: { x: number; y: number } | null = null;

    const locate = (x: number, y: number): Target | null => {
      const hit = document.elementFromPoint(x, y);
      const current = targetRef.current;
      if (hit && current && buttonRef.current?.contains(hit)) return measure(current.heading);
      const root = sectionScope(document, options);
      const heading =
        eligibleHeading(hit, root, options) ??
        eligibleHeading(document.elementFromPoint(x + GUTTER, y), root, options);
      return heading ? measure(heading) : null;
    };

    const probe = () => {
      frame = 0;
      if (pinned.current) show(measure(pinned.current, true));
      else show(point ? locate(point.x, point.y) : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(probe);
    };
    const onMove = (event: PointerEvent) => {
      // A swipe must not reveal a link. Only a completed tap selects a heading.
      if (event.pointerType === "touch") return;
      if (!buttonRef.current?.matches(":focus-visible")) pinned.current = null;
      point = { x: event.clientX, y: event.clientY };
      schedule();
    };
    const onLeave = () => {
      point = null;
      schedule();
    };

    // iOS may omit the synthetic click on ordinary heading text. Scrolling cancels the
    // pointer, so only a completed touch release selects a heading.
    const onTap = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      if (!(event.target instanceof Element) || buttonRef.current?.contains(event.target)) return;
      point = null;
      const heading = event.target.closest(
        "a, button, input, select, textarea, summary, [role=button]",
      )
        ? null
        : eligibleHeading(event.target, sectionScope(document, options), options);
      pinned.current = heading;
      show(heading ? measure(heading, true) : null);
    };
    document.addEventListener("pointerup", onTap);
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    // Capture, because a scroll inside a panel does not bubble; the heading moves under a still pointer.
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      document.removeEventListener("pointerup", onTap);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [options, show]);

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  const onClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, heading: HTMLElement) => {
      // A modified click is the reader asking for a new tab or window; leave it to the browser.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      // Read the id now: a generated id follows its heading's text, which may have changed since
      // the icon was placed.
      const id = heading.id;
      if (!id) return;
      show(measure(heading, true));
      const href = sectionHref(window.location, id);
      // Replace rather than push: copying a link should not add a Back step.
      window.history.replaceState(routerVisibleState(window.history.state), "", href);
      // The reader is already at this section; a heading remounting here must not scroll to it.
      handledRef.current = navigationKey();
      const feedback = (status: Status) => {
        if (targetRef.current?.heading === heading) setStatus(status);
      };
      copyText(href).then(
        () => feedback("copied"),
        () => feedback("failed"),
      );
    },
    [show],
  );

  const message = status === "copied" ? labels.copied : status === "failed" ? labels.failed : "";

  return (
    <>
      <style>{STYLES}</style>
      <span className={classNames.status} role="status" aria-live="polite">
        {message}
      </span>
      {headings.length > 0 &&
        createPortal(
          headings.map(({ heading, key, id, title }) => {
            const active = target?.heading === heading;
            const label = labels.label.replaceAll("{title}", title);
            return (
              <a
                key={key}
                ref={active ? buttonRef : undefined}
                className={classNames.button}
                href={`#${encodeURIComponent(id)}`}
                aria-label={label}
                title={(active && message) || label}
                data-visible={active}
                data-status={active ? status : "idle"}
                style={
                  active
                    ? {
                        top: target.top,
                        left: target.left,
                        width: target.size,
                        height: target.size,
                        color: target.color,
                      }
                    : {
                        position: "fixed",
                        top: 0,
                        left: 0,
                        width: 1,
                        height: 1,
                        clipPath: "inset(50%)",
                        pointerEvents: "none",
                      }
                }
                onFocus={() => {
                  pinned.current = heading;
                  heading.scrollIntoView({ block: "nearest", inline: "nearest" });
                  show(measure(heading, true));
                }}
                onBlur={() => {
                  pinned.current = null;
                  show(null);
                }}
                onClick={(event) => onClick(event, heading)}
              >
                {active && status === "copied" ? (
                  <svg className={classNames.icon} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  <svg className={classNames.icon} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9.5 14.5l5-5" />
                    <path d="M11 6.5l1.6-1.6a4 4 0 0 1 5.7 5.7L16.7 12.2" />
                    <path d="M13 17.5l-1.6 1.6a4 4 0 0 1-5.7-5.7l1.6-1.6" />
                  </svg>
                )}
              </a>
            );
          }),
          document.body,
        )}
    </>
  );
}

function sameHeadings(previous: HeadingEntry[], next: HeadingEntry[]) {
  return (
    previous.length === next.length &&
    previous.every(
      ({ heading, id, title }, i) =>
        next[i]?.heading === heading && next[i]?.id === id && next[i]?.title === title,
    )
  );
}

// Keep tab stops out of folded or hidden content. The links live outside the heading tree.
function sectionHeadings(options: SectionLinkOptions): HTMLElement[] {
  return [
    ...sectionScope(document, options).querySelectorAll<HTMLElement>(options.selector),
  ].filter(
    (heading) =>
      heading.id &&
      !heading.closest(options.exclude) &&
      !heading.closest('[hidden], [inert], [aria-hidden="true"], details:not([open])') &&
      heading.checkVisibility?.({ visibilityProperty: true }) !== false,
  );
}

/**
 * The history state to replace with. Next.js's App Router patches `replaceState` and forwards a
 * state carrying its `__NA` marker untouched, without updating its own idea of the URL — so the
 * next router refresh would quietly drop the fragment. Without the marker, Next copies its
 * internal entries back itself and adopts the new URL. Any other router's state passes through.
 */
function routerVisibleState(state: unknown): unknown {
  if (!state || typeof state !== "object" || !("__NA" in state)) return state;
  const { __NA: _marker, ...rest } = state as Record<string, unknown>;
  return rest;
}

/**
 * One value per navigation. The Navigation API keys an entry and keeps the key across
 * `replaceState`; without it, the URL is the closest stand-in.
 */
function navigationKey(): string {
  const navigation = (window as { navigation?: { currentEntry?: { key?: string } | null } })
    .navigation;
  return navigation?.currentEntry?.key ?? window.location.href;
}

function copyText(text: string): Promise<void> {
  // The Clipboard API exists only in a secure context; the address bar already holds the link.
  if (!navigator.clipboard) return Promise.reject(new Error("Clipboard unavailable"));
  return navigator.clipboard.writeText(text);
}

/**
 * Where the icon goes: vertically centred on the heading's first line, wholly in the margin to the
 * left of its text. A single-column layout can leave only a few pixels there, so the gap and then
 * the icon shrink to fit. With no gutter only an explicit interaction shows the icon.
 */
function measure(heading: HTMLElement, explicit = false): Target | null {
  if (!heading.isConnected || !heading.id) return null;
  const style = getComputedStyle(heading);
  const fontSize = parseFloat(style.fontSize) || 16;
  const line = firstLine(heading, style, fontSize);
  const room = Math.floor(line.left - EDGE);
  let size = Math.round(Math.min(20, Math.max(14, fontSize * 0.7)));
  let gap = GAP;
  if (room < size + gap) {
    gap = MIN_GAP;
    size = Math.min(size, room - gap);
  }
  // With no gutter, an explicit interaction still needs a visible focus or tap target.
  const compact = size < MIN_SIZE;
  if (compact && !explicit) return null;
  if (compact) size = 20;
  return {
    heading,
    id: heading.id,
    title: headingText(heading),
    top: Math.round(line.top + (line.height - size) / 2),
    left: compact
      ? (document.documentElement.clientWidth || window.innerWidth) - size - EDGE
      : Math.round(line.left - gap - size),
    size,
    color: style.color,
  };
}

function firstLine(
  heading: HTMLElement,
  style: CSSStyleDeclaration,
  fontSize: number,
): { top: number; left: number; height: number } {
  const range = document.createRange();
  range.selectNodeContents(heading);
  // jsdom has no Range layout; real browsers always do.
  const first = typeof range.getClientRects === "function" ? range.getClientRects()[0] : undefined;
  if (first && first.height > 0) return { top: first.top, left: first.left, height: first.height };
  const box = heading.getBoundingClientRect();
  const px = (value: string) => parseFloat(value) || 0;
  return {
    top: box.top + px(style.borderTopWidth) + px(style.paddingTop),
    left: box.left + px(style.borderLeftWidth) + px(style.paddingLeft),
    height: px(style.lineHeight) || fontSize * 1.2,
  };
}

function sameTarget(a: Target | null, b: Target | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.heading === b.heading &&
    a.id === b.id &&
    a.title === b.title &&
    a.top === b.top &&
    a.left === b.left &&
    a.size === b.size &&
    a.color === b.color
  );
}
