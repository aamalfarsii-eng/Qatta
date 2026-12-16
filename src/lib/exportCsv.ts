export function exportCsv(rows:(string|number)[][]):string {
  return "\uFEFF"+rows.map(row=>row.map(value=>{
    if(typeof value==="number")return Number.isFinite(value)?String(value):"";
    const safe=/^[\s\p{Cf}]*[=+@＝＋＠－-]|^[\r\n\t]/u.test(value)?"'"+value:value;
    return '"'+safe.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
}
