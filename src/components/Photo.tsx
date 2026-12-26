import Image from "next/image";
import { Icon } from "./icons";

/** A product photo on its plate. Local files are optimised; photos hosted by a brand or uploaded are shown as they are. */
export function Plate({ image, sizes, eager }: { image: { url: string; alt: string } | null; sizes: string; eager?: boolean }) {
  if (!image) return <div className="plate empty"><Icon name="mountain" /></div>;
  const local = /^\/(sample|photos)\//.test(image.url);
  return (
    <div className="plate">
      {local ? (
        <Image src={image.url} alt={image.alt} fill sizes={sizes} quality={80} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.url} alt={image.alt} loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" />
      )}
    </div>
  );
}
