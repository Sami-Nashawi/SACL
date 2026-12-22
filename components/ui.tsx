import type { ReactNode } from "react";
import Logo from "@/components/Logo";

// Loading, empty and error states shared by every screen, so nothing is ever plain "Loading..." text.
export const Skeleton = ({ w = "100%", h = 16, r = 8 }: { w?: number | string; h?: number; r?: number }) =>
  <span className="skel" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="list" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="item">
          <Skeleton w="55%" h={18} /><Skeleton w="38%" h={12} />
          <span className="chips static"><Skeleton w={64} h={26} r={999} /><Skeleton w={64} h={26} r={999} /></span>
        </div>
      ))}
    </div>
  );
}

// The locate screen's shape while the layout loads: header, target card, map.
export function LocateSkeleton({ title }: { title?: string }) {
  return (
    <>
      <header className="app">
        <div className="appinner">
          <span className="back" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
          {title ? <span className="brand title-ellipsis"><Logo size={30} />{title}</span> : <Skeleton w="45%" h={20} />}
          <Skeleton w={110} h={34} r={999} />
        </div>
      </header>
      <main role="status" aria-label="Loading layout">
        <section className="card hero"><Skeleton w="50%" h={20} /><Skeleton w={200} h={200} r={999} /><Skeleton w="40%" h={44} /></section>
        <section className="card plan"><Skeleton h={300} r={12} /></section>
      </main>
    </>
  );
}

// A thin bar across the top while data is refreshing in the background.
export const TopProgress = ({ active }: { active: boolean }) => (active ? <div className="progress" role="progressbar" aria-label="Updating" /> : null);

export const SlowNote = ({ show }: { show: boolean }) =>
  show ? <p className="note fade">Still connecting. The server may be waking up, this can take a few seconds.</p> : null;

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card state fade" role="alert">
      <span className="stateicon bad" aria-hidden="true">!</span>
      <b>Something went wrong</b>
      <p className="note">{message}</p>
      {onRetry && <button className="btn primary" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card state fade">
      <span className="stateicon" aria-hidden="true">
        <Logo size={30} />
      </span>
      <b>{title}</b>
      <p className="note">{text}</p>
      {action}
    </div>
  );
}
