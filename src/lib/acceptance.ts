/** اختياري في التوثيق. المفتاح يبقى داخل سجل المشروع، ولا يمس بنود المصروف. */
const tag = /^\[payment:([0-9a-f-]{36})\](?:\r?\n|$)/i;
export function acceptanceLink(body:string){
  return {id:body.match(tag)?.[1] ?? "", notes:body.replace(tag,"")};
}
export function withPayment(notes:string,id:string) {
  return id && /^[0-9a-f-]{36}$/i.test(id) ? `[payment:${id}]\n${notes}` : notes;
}
