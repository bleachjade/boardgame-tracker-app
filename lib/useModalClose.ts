"use client";

import { useEffect, useRef } from "react";
import type { MouseEvent, RefObject } from "react";

type ModalCloseOptions = {
  backdrop?: boolean;
  /** Turn keyboard handling off while another layer (e.g. fullscreen) owns Escape. */
  enabled?: boolean;
};

type OverlayProps = { onClick?: () => void };
type PanelProps = {
  ref: RefObject<HTMLDivElement | null>;
  role: "dialog";
  "aria-modal": true;
  tabIndex: number;
  onClick?: (event: MouseEvent) => void;
};

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs in mount order. Only the topmost one reacts to Escape/Tab, so a
// confirm dialog stacked over another modal doesn't close both at once.
const modalStack: symbol[] = [];

export function useModalClose(onClose: () => void, options?: ModalCloseOptions): { overlayProps: OverlayProps; panelProps: PanelProps } {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const enabled = options?.enabled ?? true;

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // Focus the dialog on open and return focus to the trigger on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const token = Symbol("dialog");
    modalStack.push(token);
    const isTop = () => modalStack[modalStack.length - 1] === token;

    const focusables = () => {
      const panel = panelRef.current;
      if (!panel) return [] as HTMLElement[];
      return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTop()) return;

      if (event.key === "Escape") {
        // Don't hijack Escape while the user is typing — let the browser blur first
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = focusables();
      if (items.length === 0) { event.preventDefault(); panel.focus(); return; }

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      const index = modalStack.indexOf(token);
      if (index !== -1) modalStack.splice(index, 1);
    };
  }, [enabled]);

  const panelProps: PanelProps = {
    ref: panelRef,
    role: "dialog",
    "aria-modal": true,
    tabIndex: -1,
  };

  if (!options?.backdrop) return { overlayProps: {}, panelProps };

  return {
    overlayProps: { onClick: onClose },
    panelProps: { ...panelProps, onClick: (event: MouseEvent) => event.stopPropagation() },
  };
}
