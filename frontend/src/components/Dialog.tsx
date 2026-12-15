import { useEffect, useRef, type ReactNode } from "react";
import { BusyLine, Notice } from "../ui";

interface Props {
  title: string;
  icon?: string;
  onClose: () => void;
  hidden?: boolean;
  children: ReactNode;
}

/** Cuadro de diálogo estilo RPG. Esc o el botón Salir lo cierran. */
export function Dialog({ title, icon, onClose, hidden, children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hidden) return;
    const prev = document.activeElement as HTMLElement | null;
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [hidden, onClose]);

  return (
    <div className="dialog-backdrop" hidden={hidden} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={boxRef}>
        <header className="dialog-head">
          <h2>
            {icon && <img src={icon} alt="" />}
            {title}
          </h2>
          <button className="btn small ghost" onClick={onClose}>
            Salir <kbd>Esc</kbd>
          </button>
        </header>
        <div className="dialog-body">
          <Notice />
          <BusyLine />
          {children}
        </div>
        <span className="dialog-cursor" aria-hidden>
          ▼
        </span>
      </div>
    </div>
  );
}
