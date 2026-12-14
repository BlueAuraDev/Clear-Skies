import type { CSSProperties } from "react";
export function Mark() {
  return (
    <svg
      width="38"
      height="38"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <path d="M10 23a10 10 0 0 1 20 0M5 24h30M9 29h22M15 34h10M20 5v4M7 10l3 3M33 10l-3 3M2 19l4 1M38 19l-4 1" />
    </svg>
  );
}
const shapes: Record<string, React.ReactNode> = {
  message: <path d="M4 4h16v12H9l-5 4V4Zm4 4h8m-8 4h5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  pin: (
    <>
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
  book: (
    <>
      <path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-3-1-6 0-9 2-3-2-6-3-9-2ZM12 7v14" />
    </>
  ),
  arrow: <path d="m9 5 7 7-7 7" />,
  down: <path d="m6 9 6 6 6-6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  link: (
    <>
      <path d="M14 4h6v6m0-6-10 10" />
      <path d="M10 6H5v14h14v-5" />
    </>
  ),
  layers: (
    <>
      <path d="m3 9 9-5 9 5-9 5Zm0 5 9 5 9-5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10v.3" />
    </>
  ),
  back: <path d="M20 12H4m7-7-7 7 7 7" />,
  filter: (
    <>
      <path d="M3 7h7m4 0h7M3 17h12m4 0h2" />
      <circle cx="12" cy="7" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
};
export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  );
}
export function Weather({
  level,
  size = 40,
}: {
  level: number;
  size?: number;
}) {
  const cloud = (
    <path d="M12 33a7.5 7.5 0 0 1-.6-15 10.1 10.1 0 0 1 19.2-1.2A8.2 8.2 0 0 1 34 33Z" />
  );
  return (
    <span
      className={"weather w" + level}
      style={{ "--wx": size + "px" } as CSSProperties}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {level === 0 ? (
          <g>
            <circle cx="24" cy="24" r="9" fill="#f9d584" />
            <path d="M24 5v5m0 28v5M5 24h5m28 0h5M10.5 10.5l3.5 3.5m20 20 3.5 3.5m0-27L34 14M14 34l-3.5 3.5" />
          </g>
        ) : level === 4 ? (
          <>
            <path
              d="M5 26a19 19 0 0 1 38 0q-5-5-10 0-4-5-9 0-5-5-10 0-4-5-9 0Z"
              fill="#e8b4a6"
            />
            <path d="M24 6v-3m0 23v12a4 4 0 0 0 8 0" />
          </>
        ) : level < 0 ? (
          <>
            <circle cx="24" cy="24" r="15" strokeDasharray="3 4" />
            <path d="M24 14v11l6 3" />
          </>
        ) : (
          <>
            <g fill={level === 3 ? "#c5c4d7" : "#d4e3e4"}>{cloud}</g>
            {level === 2 && <path d="m16 37-2 4m11-4-2 4m11-4-2 4" />}
            {level === 3 && (
              <path d="m26 27-7 10h6l-2 7 10-12h-7Z" fill="#edd191" />
            )}
          </>
        )}
      </svg>
    </span>
  );
}
