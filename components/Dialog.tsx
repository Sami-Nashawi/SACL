"use client";
import { useEffect, useRef, type ReactNode } from "react";

// In-app dialog replacing native prompt()/confirm(): styled like the rest of SACL,
// closes on Escape or tapping the backdrop, and never blocks the browser UI.
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    box.current?.querySelector<HTMLElement>("input, select, button")?.focus();
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="dialogback" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="h2">{title}</h2>
        {children}
      </div>
    </div>
  );
}

// A destructive action asks first, in words, with the safe choice easy to hit.
export function ConfirmDialog({ title, text, confirmLabel, onCancel, onConfirm }: {
  title: string; text: string; confirmLabel: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <p className="note">{text}</p>
      <span className="actions dialogactions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn danger" onClick={onConfirm}>{confirmLabel}</button>
      </span>
    </Dialog>
  );
}
