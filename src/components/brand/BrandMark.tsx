import Image from "next/image";

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return <Image src="/icon-192.png?v=3" unoptimized width={size} height={size} alt="" aria-hidden className={className} />;
}
