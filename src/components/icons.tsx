/** PRODEAL's own icons: one 1.5px line on a 24px grid, square-shouldered like stitched webbing. */
const paths = {
  // a ridge tent
  home: "M12 4 3 20h18L12 4Zm0 0-1.6-2M12 4l1.6-2M12 12.5 8.6 20m3.4-7.5L15.4 20",
  // the hang tag from the app icon
  tag: "M5.5 21.5v-12L12 2.5l6.5 7v12h-13ZM12 10.2a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Z",
  heart: "M12 20.2 4.4 12.7a4.8 4.8 0 0 1 0-6.8 4.7 4.7 0 0 1 6.7 0l.9.9.9-.9a4.7 4.7 0 0 1 6.7 0 4.8 4.8 0 0 1 0 6.8L12 20.2Z",
  // a daypack
  pack: "M5 21.5V10.2A5.2 5.2 0 0 1 10.2 5h3.6a5.2 5.2 0 0 1 5.2 5.2v11.3H5ZM9.2 5V3.6c0-.6.5-1.1 1.1-1.1h3.4c.6 0 1.1.5 1.1 1.1V5M8.2 21.5V14h7.6v7.5M8.2 9.8h7.6",
  // a parcel
  parcel: "m12 2.8 8.5 4.4v9.6L12 21.2l-8.5-4.4V7.2L12 2.8Zm0 9v9.4m0-9.4 8.5-4.6M12 11.8 3.5 7.2m4.2-2.3 8.6 4.6",
  person: "M12 12.2a4.3 4.3 0 1 0 0-8.6 4.3 4.3 0 0 0 0 8.6ZM3.8 20.8c.9-3.4 4.1-5.6 8.2-5.6s7.3 2.2 8.2 5.6",
  search: "M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6Zm5-1.9 5 5",
  close: "m5 5 14 14M19 5 5 19",
  // a folded trail map
  rules: "M3.5 6 9 3.5l6 2.5 5.5-2.5V18L15 20.5 9 18l-5.5 2.5V6ZM9 3.5V18m6-12v14.5",
  settings: "M3 7h9m5 0h4M3 17h4m5 0h9M14.5 9.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Zm-5 10a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z",
  text: "M3.5 4.5h17v12H12l-5 4v-4H3.5v-12Zm4.5 4.3h8m-8 3.4h5",
  mail: "M3 5.5h18v13H3v-13Zm0 .6 9 7.2 9-7.2",
  out: "M13.5 4H20v6.5M20 4l-9.5 9.5M17 14v6H4V7h6",
  back: "M20 12H4m6-6-6 6 6 6",
  plus: "M12 5v14M5 12h14",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
