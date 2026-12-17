// رفع صورة وفتحها: في الحساب السحابي تُرفع إلى مخزن وسائط الحدث، وفي الوضع المحلي تُحفظ صورة مصغّرة داخل البيانات
export interface PhotoStore {
  upload: (file: File) => Promise<string>;
  open: (path: string) => Promise<string>;
}

export function photoStore(mode: string, eventId: string, local: { max: number; quality: number } = { max: 900, quality: 0.7 }): PhotoStore {
  return {
    upload: async (file) => {
      const { compressImage } = await import("./media");
      if (mode === "cloud") {
        const { blob, width, height } = await compressImage(file, 1600, 0.82);
        const { uploadChatMedia } = await import("./talk");
        return (await uploadChatMedia(eventId, blob, "image", { width, height })).path;
      }
      const { blob } = await compressImage(file, local.max, local.quality);
      return await new Promise<string>((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result));
        r.onerror = () => no(new Error("تعذّر قراءة الصورة"));
        r.readAsDataURL(blob);
      });
    },
    open: async (path) => {
      if (path.startsWith("data:")) return URL.createObjectURL(await (await fetch(path)).blob());
      const { mediaUrl } = await import("./talk");
      return mediaUrl(path);
    },
  };
}
