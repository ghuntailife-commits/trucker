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
    rows.push({pos:type==='POS',url:url.href,name:link.innerText.trim().slice(0,60)});
  }
  if(action){
    const page=[...document.querySelectorAll('li.paginate_button:not(.disabled) a')].find(a=>a.innerText.trim()===action);
    if(!page)return {error:'Unable to navigate the inbox.'};
    page.click();
  }
  return {from,to,total,rows};
}

export function openDetail(url){
  const target=new URL(url);
  if(location.href!=='https://mobile.impact.ailife.com/Lead/Inbox' ||
     target.origin!==location.origin||target.pathname!=='/Lead/InboxDetail'||target.username||target.password)return false;
  location.assign(url);
  return true;
}

export function details(expected){
  if(location.href!==expected || location.origin!=='https://mobile.impact.ailife.com'||location.pathname!=='/Lead/InboxDetail')return null;
  const text=document.body.innerText;
  const start=text.search(/^\s*Policy Details\s*$/im);
  if(start<0 || document.readyState!=='complete')return null;
  const body=text.slice(start).trim();
  if(!/\bPolicyNumber\b/i.test(body))return null;
  const tables=[...document.querySelectorAll('table')]
    .filter(t=>t.getClientRects().length && /^Plan\s+Cov/i.test(t.rows[0]?.innerText.trim()||''));
  const lines=body.split('\n');
  let end=lines.findLastIndex(line=>/^\s*Requirements\s*:/i.test(line));
  if(end<0)return null;
  // Exclude unrelated lead controls and contact notes below the last record.
  // A trailing pending duplicate can end at the final plan row without Requirements.
  if(lines.slice(end+1).some(line=>/^\s*Policy Pending data\s*:?\s*$/i.test(line))){
    const footer=lines.findIndex((line,i)=>i>end&&/^\s*(?:Type\s+POS|INBOX)\s*$/i.test(line));
    // Never extend the capture into unrelated notes or controls.
    const last=tables.at(-1);
    const row=last?.rows[last.rows.length-1]?.innerText.trim();
    const boundary=row?lines.findLastIndex(line=>line.trim().endsWith(row)):-1;
    if(boundary>end && (footer<0||boundary<footer))end=boundary;
  }
  const tail=lines.slice(end+1);
  if(tail.some(line=>/^(?:Associated Household Policies|Insured|PolicyNumber)\b/i.test(line.trim())))return null;
  const rows=tables
    .map(t=>[...t.rows].slice(1).filter(r=>r.getClientRects().length&&r.innerText.trim()).length);
  const policyText=[...lines.slice(0,end+1),...tail.filter(line=>/^(?:This household\b|Note:)|additional policies/i.test(line.trim()))].join('\n');
  return {text:policyText,rows};
}

// What the import box on a Dispatch page looks like, and with `text`, fills it. Without `text` nothing is sent to the page
// and nothing on it changes. The same checks run both times, so the box is looked at again right before it is filled.
// none · empty · text · locked · preview (policies already read) · several · filled · failed
export function preview(text){
  if(!['https://dispatchdialer.com','https://www.dispatchdialer.com'].includes(location.origin))return 'none';
  const seen=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
  const boxes=[...document.querySelectorAll('[role="dialog"][aria-label="Import POS policies"]')].filter(seen);
  if(!boxes.length)return 'none';
  if(boxes.length>1)return 'several';
  // a box behind another window in Dispatch (inert or hidden from assistive tech) is not the one being used right now
  if(boxes[0].closest('[inert],[aria-hidden="true"]'))return 'locked';
  const fields=[...boxes[0].querySelectorAll('textarea[aria-label="Policy text"]')].filter(seen);
  if(fields.length>1)return 'several';
  const field=fields[0];
  if(!field)return 'preview';
  if(field.value)return 'text';
  if(field.disabled||field.readOnly)return 'locked';
  if(typeof text!=='string')return 'empty';
  if(/AD&D|A70M-1YR/i.test(text) && field.dataset.impactParser!=='add-v1')return 'outdated';
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,text);
  field.dispatchEvent(new Event('input',{bubbles:true}));
  return field.value===text?'filled':'failed';
}
