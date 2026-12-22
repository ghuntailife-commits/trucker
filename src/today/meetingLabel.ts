/** For an upcoming appointment already selected by Today. Use Dispatch's clock. */
export function meetingLabel(at:number,now:number){
  const mins=Math.ceil((at-now)/60000);
  if(!Number.isFinite(mins)||at<now)return '';
  if(!mins)return 'Now';
  if(mins<60)return `In ${mins} min`;
  const h=Math.floor(mins/60),m=mins%60;
  return `In ${h} hr${m?' '+m+' min':''}`;
}
