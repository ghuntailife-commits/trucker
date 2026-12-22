// Display only. The page's line memo has already resolved anchors, filters,
// sort, and callback priority. A manual selection may not be in the line.
export function upcomingContacts<T extends {contact:{id:string}}>(line:readonly T[], currentId?:string){
  if(!line.length)return [];
  if(line[0].contact.id===currentId)return line.slice(1,5);
  return line.slice(0,5).filter(r=>r.contact.id!==currentId).slice(0,4);
}
