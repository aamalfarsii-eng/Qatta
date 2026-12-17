/** الجدول لم يُنشأ بعد في قاعدة البيانات (ترحيل لم يُطبّق) */
export function missingTable(error: { code?: string; message?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205" || /could not find the table|does not exist/i.test(error.message ?? "");
}
