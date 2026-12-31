import Image from "next/image";

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return <Image src="/icon-192.png?v=5" unoptimized width={size} height={size} alt="" aria-hidden className={className} />;
}

export function BrandSignature({ width = 112, className, priority = false }: { width?: number; className?: string; priority?: boolean }) {
  return <Image src="/hisaab-signature.png?v=4" unoptimized width={width} height={Math.round(width * 188 / 560)} alt="حِسبة" className={className} priority={priority} />;
}
