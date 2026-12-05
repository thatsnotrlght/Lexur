(() => {
    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0 ||
        selection.isCollapsed) {
        return;
    }

    const range = selection.getRangeAt(0);

    // For now, only modify selections within one text node.
    if (
        range.startContainer !== range.endContainer ||
        range.startContainer.nodeType !== Node.TEXT_NODE
    ) {
        return;
    }

    const parent = range.startContainer.parentElement;

    if (!parent || parent.closest(
        "input, textarea, [contenteditable]"
    )) {
        return;
    }

    const originalText = selection.toString();

    const span = document.createElement("span");

    span.textContent = "LEXUR";
    span.title = originalText;
    span.style.color = "#16a34a";
    span.style.textDecoration = "underline";

    range.deleteContents();
    range.insertNode(span);

    selection.removeAllRanges();
})();