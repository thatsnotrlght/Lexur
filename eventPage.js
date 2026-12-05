chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: "translate",
        title: "Translate with Lexur",
        contexts: ["all"]
    });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== "translate" || !tab?.id) {
        return;
    }

    if (info.isEditable) {
        return;
    }

    try {
        await chrome.scripting.executeScript({
            target: {
                tabId: tab.id,
                frameIds: [info.frameId ?? 0]
            },
            files: ["content.js"]
        });

        await chrome.scripting.insertCSS({
            target: { tabId: tab.id },
            files: ["content.css"]
        });

    } catch (error) {
        console.error("Script injection failed:", error);
    }
});