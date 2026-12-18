/**
 * Presentation-only time formatting. Case package/source wording and source
 * timestamps are immutable; nothing here changes evidence or save semantics.
 * No Date parsing: the authored archive uses local wall-clock times with no zone.
 */
const CLOCK = /(?<![\w:./-])((?:[01]\d|2[0-3]|[1-9]):[0-5]\d)(:[0-5]\d)?([ \t]*(?:a\.?m\.?|p\.?m\.?))?(?![\w:/-]|\.[\w.])/gi;

export function formatEvidenceClockText(value,format='12') {
  const text=String(value??'');
  if(format!=='12'&&format!=='24')return text;
  return text.replace(CLOCK,(match,time,seconds='',suffix='')=>{
    const [hours,minutes]=time.split(':');
    const h=Number(hours);
    const meridiem=suffix.trim().replaceAll('.','').toLowerCase();
    // A 1-digit, unmarked clock value may be an ambiguous note or duration.
    if(hours.length===1&&!meridiem)return match;
    const hour24=meridiem?((h%12)+(meridiem==='pm'?12:0)):h;
    if(format==='24')return `${String(hour24).padStart(2,'0')}:${minutes}${seconds}`;
    const hour12=hour24%12||12;
    return `${hour12}:${minutes}${seconds} ${hour24>=12?'PM':'AM'}`;
  });
}

export function formatCaseDateTime(value,preferences={date:'mdy',time:'12'}) {
  const raw=String(value??'');
  const m=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  if(!m)return raw;
  const [,year,month,day,hour,minute,second]=m;
  const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December'];
  let date=preferences.date==='iso'?`${year}-${month}-${day}`:
    preferences.date==='dmy'?`${day}/${month}/${year}`:
    preferences.date==='long'?`${monthNames[Number(month)-1]||month} ${Number(day)}, ${year}`:
    `${month}/${day}/${year}`;
  if(hour===undefined)return date;
  const clock=`${hour}:${minute}${second===undefined?'':':'+second}`;
  return `${date}, ${formatEvidenceClockText(clock,preferences.time)}`;
}
