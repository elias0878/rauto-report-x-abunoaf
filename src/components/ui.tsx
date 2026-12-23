import { X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { toasts } from "../state/toast";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className={`m-auto max-h-[88vh] w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-panel p-0 text-slate-200 backdrop:bg-black/70 ${wide ? "max-w-3xl" : "max-w-lg"}`}
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <h2 className="font-bold">{title}</h2>
          <button type="button" className="btn btn-sm ms-auto" onClick={() => ref.current?.close()} aria-label="إغلاق">
            <X size={14} />
          </button>
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </dialog>
  );
}

export function Confirm({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm leading-7 text-slate-300">{text}</p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>
          إلغاء
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {action}
        </button>
      </div>
    </Modal>
  );
}

export function Toasts() {
  const list = useSyncExternalStore(toasts.subscribe, toasts.get);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4" role="status">
      {list.map((t) => (
        <p key={t.id} className={`rounded-xl border px-4 py-2 text-sm shadow-xl ${t.ok ? "border-emerald-500/40 bg-emerald-950 text-emerald-200" : "border-rose-500/40 bg-rose-950 text-rose-200"}`}>
          {t.text}
        </p>
      ))}
    </div>
  );
}

const TONES = {
  success: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  error: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  info: "border-sky-500/30 bg-sky-500/10 text-slate-200",
};
export function Note({ tone, children, className = "" }: { tone: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border p-3 text-sm leading-7 ${TONES[tone]} ${className}`}>{children}</div>;
}

export function Progress({ value, label }: { value: number | null; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value === null ? undefined : Math.round(value * 100)} className="h-1.5 overflow-hidden rounded-full bg-raised">
      <div className={`h-full rounded-full bg-sky-400 transition-[width] ${value === null ? "w-1/3 animate-pulse" : ""}`} style={value === null ? undefined : { width: `${value * 100}%` }} />
    </div>
  );
}

export function Avatar({ src, name, size = 40 }: { src: string; name: string; size?: number }) {
  return src ? (
    <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="shrink-0 rounded-full bg-raised" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-raised font-bold text-slate-400" style={{ width: size, height: size }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="card p-8 text-center text-sm leading-7 text-slate-400">{children}</p>;

export const Handle = ({ name }: { name: string }) => (
  <bdi dir="ltr" className="text-slate-400">
    @{name}
  </bdi>
);
