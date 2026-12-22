chrome.action.onClicked.addListener(tab=>{
  const source = tab.url && new URL(tab.url);
  const valid = source && source.origin==='https://mobile.impact.ailife.com' && source.pathname==='/Lead/Inbox';
  chrome.tabs.create({url:chrome.runtime.getURL('review.html')+(valid?'#'+tab.id:'')});
});

// Installation detection only. No tab, account, inbox or transfer operations.
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  if (sender.frameId !== 0 || !['https://dispatchdialer.com','https://www.dispatchdialer.com'].includes(sender.origin)) return;
  if (message?.type === 'dispatch.impact.version' && Object.keys(message).length === 1) {
    reply({version:chrome.runtime.getManifest().version});
  }
});
