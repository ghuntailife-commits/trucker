// These functions run in Chrome's isolated world. Keep them self-contained.
export function inbox(action){
  if(location.origin!=='https://mobile.impact.ailife.com'||location.pathname!=='/Lead/Inbox')return {error:'Open the Impact inbox.'};
  const label=id=>document.getElementById(id)?.selectedOptions[0]?.text.trim();
  if(label('ddlUserId')!=='Me'||label('ddlBankTypeId')!=='All'||label('ddlCallStatus')!=='All'||label('ddlLanguages')!=='All Languages')
    return {error:'Select Me, All banks, All statuses and All Languages.'};
  if([...document.querySelectorAll('input[type=search]')].some(x=>x.value.trim()))return {error:'Clear the inbox search.'};
  const match=document.body.innerText.replace(/,/g,'').match(/Showing (\d+) to (\d+) of (\d+) entries(\s*\(filtered)?/i);
  if(!match)return null;
  if(match[4])return {error:'Clear inbox filters.'};
  const [from,to,total]=match.slice(1,4).map(Number);
  if(total===0)return {error:'The inbox is empty.'};
  const links=[...document.querySelectorAll('table a[href*="/Lead/InboxDetail"]')].filter(a=>a.getClientRects().length);
  if(links.length!==to-from+1)return null;
  const rows=[];
  for(const link of links){
    const row=link.closest('tr'), url=new URL(link.href);
    if(row?.cells.length!==5 || row.closest('table').rows[0]?.cells[3]?.innerText.trim()!=='Type' ||
       url.origin!==location.origin || url.pathname!=='/Lead/InboxDetail' || url.username || url.password)
      return {error:'Unexpected inbox layout or detail link.'};
    const type=row.cells[3].innerText.trim();
    if(!type)return {error:'Missing lead type.'};
    rows.push({pos:type==='POS',url:url.href});
  }
  if(action){
    const page=[...document.querySelectorAll('li.paginate_button:not(.disabled) a')].find(a=>a.innerText.trim()===action);
    if(!page)return {error:'Unable to navigate the inbox.'};
    page.click();
  }
  return {from,to,total,rows};
}

export function details(expected){
  if(location.href!==expected || location.origin!=='https://mobile.impact.ailife.com'||location.pathname!=='/Lead/InboxDetail')return null;
  const text=document.body.innerText;
  const start=text.search(/^\s*Policy Details\s*$/im);
  if(start<0 || document.readyState!=='complete')return null;
  const body=text.slice(start).trim();
  if(!/\bPolicyNumber\b/i.test(body))return null;
  const lines=body.split('\n');
  const end=lines.findLastIndex(line=>/^\s*Requirements\s*:/i.test(line));
  if(end<0)return null;
  // Exclude unrelated lead controls and contact notes below the last record.
  const tail=lines.slice(end+1);
  if(tail.some(line=>/^(?:Associated Household Policies|Insured|PolicyNumber)\b/i.test(line.trim())))return null;
  return [...lines.slice(0,end+1),...tail.filter(line=>/^(?:This household\b|Note:)|additional policies/i.test(line.trim()))].join('\n');
}

export function fillPreview(origin,text){
  if(location.origin!==origin || !['https://dispatchdialer.com','https://www.dispatchdialer.com'].includes(origin))return false;
  const fields=document.querySelectorAll('textarea.posta[aria-label="Policy text"]');
  const field=fields[0];
  if(fields.length!==1 || !field.getClientRects().length || field.disabled || field.readOnly || field.value || !document.body.innerText.includes('Import POS policies'))return false;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,text);
  field.dispatchEvent(new Event('input',{bubbles:true}));
  return field.value===text;
}
