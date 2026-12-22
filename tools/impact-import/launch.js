chrome.action.onClicked.addListener(tab=>{
  const source = tab.url && new URL(tab.url);
  const valid = source && source.origin==='https://mobile.impact.ailife.com' && source.pathname==='/Lead/Inbox';
  chrome.tabs.create({url:chrome.runtime.getURL('review.html')+(valid?'#'+tab.id:'')});
});
