import { useId, useState } from "react";
export function Disclosure({
  title,
  initial,
  children,
  className = "",
}: {
  title: string;
  initial: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [choice, setChoice] = useState<boolean | null>(null),
    id = useId(),
    open = choice ?? initial;
  return (
    <section className={"fold " + className}>
      <button
        className="fold-title"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setChoice(!open)}
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        {title}
      </button>
      <div id={id} hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}
