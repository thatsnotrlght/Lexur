let isActive = true;

(() => {
    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0 ||
        selection.isCollapsed) {
        return;
    }

    const range = selection.getRangeAt(0);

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

// algorithm to get word range
function getWordRange(x, y) {
    const caret = document.caretPositionFromPoint(x, y);

    if (!caret) return null;

    const node = caret.offsetNode;
    const offset = caret.offset;

    if (node.nodeType !== Node.TEXT_NODE) {
        return null;
    }

    const parent = node.parentElement;

    if (!parent || parent.isContentEditable ||
        parent.closest("input, textarea, button, a, select")) {
        return null;
    }

    const text = node.textContent;

    const segmenter = new Intl.Segmenter(undefined, {
        granularity: "word"
    });

    for (const segment of segmenter.segment(text)) {
        if (!segment.isWordLike) continue;

        const start = segment.index;
        const end = start + segment.segment.length;

        if (offset < start || offset > end) continue;

        const range = document.createRange();

        range.setStart(node, start);
        range.setEnd(node, end);

        const isInside = Array.from(range.getClientRects())
            .some(rect =>
                x >= rect.left && x <= rect.right &&
                y >= rect.top && y <= rect.bottom
            );

        if (isInside) return range;
    }

    return null;
}


// mouse movement handling
let hoveredRange = null;

function handleMouseMove(event) {
    if (!isActive) return;

    if (event.buttons !== 0) {
        CSS.highlights.delete("lexur-hover");
        return;
    }

    const range = getWordRange(
        event.clientX,
        event.clientY
    );

    hoveredRange = range;

    if (!range) {
        CSS.highlights.delete("lexur-hover");
        return;
    }

    CSS.highlights.set(
        "lexur-hover",
        new Highlight(range)
    );
}


// function to toggle extension on and off
document.addEventListener("mousemove", handleMouseMove);

function toggleLexur() {
    isActive = !isActive;

    if (!isActive) {
        hoveredRange = null;
        CSS.highlights.delete("lexur-hover");
    }

    console.log("Lexur active:", isActive);
}


function replaceWord(range, translatedText) {
    const originalText = range.toString();

    const span = document.createElement("span");

    span.textContent = translatedText;
    span.dataset.original = originalText;
    span.className = "lexur-translated";
    span.title = originalText;

    range.deleteContents();
    range.insertNode(span);

    CSS.highlights.delete("lexur-hover");
    hoveredRange = null;

    window.getSelection()?.removeAllRanges();
}

let selectedPhrase = null;

document.addEventListener("mousedown", (event) => {
    selectedPhrase = null;

    if (!isActive || event.button !== 0) return;

    const selection = window.getSelection();

    if (!selection || selection.isCollapsed ||
        !selection.rangeCount) return;

    const range = selection.getRangeAt(0);

    // Initially restrict phrases to one text node.
    if (range.startContainer !== range.endContainer ||
        range.startContainer.nodeType !== Node.TEXT_NODE) {
        return;
    }

    const parent = range.startContainer.parentElement;

    if (!parent || parent.isContentEditable ||
        parent.closest("input, textarea, button, a, select")) {
        return;
    }

    const insideSelection = Array.from(range.getClientRects())
        .some(rect =>
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom
        );

    if (insideSelection) {
        selectedPhrase = range.cloneRange();

        // Prevent the browser from clearing the selection.
        event.preventDefault();
    }
});

document.addEventListener("click", (event) => {
    if (!isActive || event.button !== 0) return;

    if (selectedPhrase) {
        const range = selectedPhrase;
        selectedPhrase = null;

        replaceWord(range, "LEXUR");
        return;
    }

    // The user just finished dragging a selection.
    // Don't translate until they click it again.
    if (!window.getSelection()?.isCollapsed) return;

    const range = getWordRange(
        event.clientX,
        event.clientY
    );

    if (range) {
        replaceWord(range, "LEXUR");
    }
});