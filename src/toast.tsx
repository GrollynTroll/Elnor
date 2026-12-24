import { useEffect, useState } from 'react';

type Listener = (msg: string | null) => void;
const listeners = new Set<Listener>();
let timer: number | undefined;

export function toast(message: string): void {
  listeners.forEach((l) => l(message));
  window.clearTimeout(timer);
  timer = window.setTimeout(() => listeners.forEach((l) => l(null)), 3200);
}

export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    listeners.add(setMsg);
    return () => void listeners.delete(setMsg);
  }, []);
  if (!msg) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      {msg}
    </div>
  );
}
