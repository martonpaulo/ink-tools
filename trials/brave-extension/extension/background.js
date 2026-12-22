const page = chrome.runtime.getURL("page.html");
chrome.runtime.onInstalled.addListener(async () => {
  const [tab] = await chrome.tabs.query({ active: true });
  if (tab) await chrome.tabs.update(tab.id, { url: page });
  else await chrome.tabs.create({ url: page });
});
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: page }));
