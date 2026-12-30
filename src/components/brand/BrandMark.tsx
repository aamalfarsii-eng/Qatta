import Image from "next/image";

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return <Image src="/icon-192.png?v=5" unoptimized width={size} height={size} alt="" aria-hidden className={className} />;
}

/** كلمة الشعار بخط التطبيق (IBM Plex Sans Arabic)، بلونها الكريمي وكسرة الحاء المرجانية. size حجم الخط بالبكسل */
export function BrandWord({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span role="img" aria-label="حِسبة" translate="no" dir="rtl" className={`brand-word ${className}`} style={{ fontSize: size }}>
      <span aria-hidden>حسبة</span>
    </span>
  );
}
