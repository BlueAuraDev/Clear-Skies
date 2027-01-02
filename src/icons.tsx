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
  // Status shapes complement explicit text labels; never encode urgency only through colour.
  return <span className={"weather w"+level} style={{"--wx":size+"px"} as CSSProperties}>
    <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      {level===0 ? <><circle cx="24" cy="24" r="8"/><path d="M24 6v4M24 38v4M6 24h4M38 24h4M11 11l3 3M34 34l3 3M11 37l3-3M34 14l3-3"/></> :
       level===1 ? <><path d="M16 32h18a8 8 0 0 0 0-16 10 10 0 0 0-19-2 7 7 0 0 0 1 18Z"/></> :
       level===2 ? <><path d="M16 28h18a8 8 0 0 0 0-16 10 10 0 0 0-19-2 7 7 0 0 0 1 18Z"/><path d="M18 34v6M24 34v6M30 34v6"/></> :
       level===3 ? <><path d="M16 26h18a8 8 0 0 0 0-16 10 10 0 0 0-19-2 7 7 0 0 0 1 18Z"/><path d="m22 28 4 6h-5l4 8"/></> :
       level===4 ? <><path d="M24 10v4"/><path d="M10 28a14 14 0 0 1 28 0H10Z"/><path d="M24 28v10a4 4 0 0 1-8 0"/></> :
       level===-3 ? <><circle cx="24" cy="24" r="17"/><path d="M24 15h.1M24 22v12"/></> :
       <><circle cx="24" cy="24" r="17" strokeDasharray="3 4"/><path d="M24 13v12l7 4"/></>}
    </svg>
  </span>;
}
