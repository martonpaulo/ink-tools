// The toolbar button opens the page in a new tab, one note in each (#970).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'page.html' }))
