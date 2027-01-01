// يابسة الكرة الأرضية نقاطًا: صف لكل ٣ درجات عرض من 75° إلى -57°، وكل بت نقطة على الصف (Natural Earth 50m، ملك عام)
const ROWS = "009c0990,03e7001f00,3ef9c03e000,7fffffc400000,3ff8980ffffffc,1bfc40019fffff4,007f18010fffffc40,007fef0047fffffc20,001fffc007fffffff00,000fff1001fffffffe00,0007fff0003bbdffffe000,0003ffe00039617ffff8000,0001ffe0000c0feffff90000,0000fff00000603fffff84000,00003ff00000fc0ffffff10000,00001fd800007ffffffffe0000,0000078400003ffff7ffff80000,0000038000003fffdf0fffe00000,000001c800001fffffc1e7800000,0000007880000ffffbe0e1e100000,0000000e00000ffffec0303800000,00000002000007ffff80100c000000,000000007e0001fffff00008200000,000000003f8000f7fff00000300000,000000003fe00001fff00008600000,000000047ff00001ffc00006e00000,000000007ffe0001ff80000368e200,000000007fff0000ff800000087000,000000003fff0000ff800000002800,000000007ffc0001ff000000000000,000000003ff80003fe4000003c800,000000001ff00007f9800000fe004,000000003fe0000fe200000ffc00,000000007f80001fcc00003ff800,00000000fe00003e000001ffe00,00000001fc000078000007ff00,00000003f00000c0000018f800,0000000780000000000007810,0000000c0000000000000000,00000010000000000000810,0000006000000000000020,00000080000000000000,0000020000000000000,000000000000000000,00000000000000000";

export interface Dot { /** متجه الوحدة */ x: number; y: number; z: number; /** ترتيب الإضاءة 0..1، ثابت لكل نقطة */ rank: number }

const RAD = Math.PI / 180;
export const toVec = (lat: number, lon: number) => ({ x: Math.cos(lat * RAD) * Math.sin(lon * RAD), y: Math.sin(lat * RAD), z: Math.cos(lat * RAD) * Math.cos(lon * RAD) });

export function landDots(): Dot[] {
  const out: Dot[] = [];
  ROWS.split(",").forEach((hex, r) => {
    const lat = 75 - r * 3;
    const n = Math.round((360 * Math.cos(lat * RAD)) / 3);
    for (let i = 0; i < n; i++) {
      if (!((parseInt(hex[i >> 2], 16) >> (3 - (i & 3))) & 1)) continue;
      const h = Math.sin((r + 1) * 127.1 + i * 311.7) * 43758.5453;
      out.push({ ...toVec(lat, -180 + (360 * (i + 0.5)) / n), rank: h - Math.floor(h) });
    }
  });
  return out;
}
