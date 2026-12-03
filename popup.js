const byId = (id) => document.getElementById(id);
const form = byId("translation-form");
const source = byId("source");
const target = byId("target");
const input = byId("text");
const translate = byId("translate");
const save = byId("save");
const status = byId("status");
const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const languageCodes = [
  "ar", "bg", "bn", "cs", "da", "de", "el", "en", "es", "fi", "fr", "he",
  "hi", "hr", "hu", "id", "it", "ja", "kn", "ko", "lt", "mr", "nl", "no",
  "pl", "pt", "ro", "ru", "sk", "sl", "sv", "ta", "te", "th", "tr", "uk",
  "vi", "zh", "zh-Hant",
].sort((a, b) => languageNames.of(a).localeCompare(languageNames.of(b), "en"));

let result;
let cardIndex = 0;
let cards = [];
let writingCards = false;

function announce(message = "", error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function clearResult() {
  result = undefined;
  byId("result").hidden = true;
  announce();
}

// language detection function
let detectionRequest = 0;

async function detectSourceLanguage(text) {
    const request = ++detectionRequest;

    if (!text.trim()) {
        source.value = "auto";
        return;
    }

    try {
        const result = await chrome.i18n.detectLanguage(text);

        if (request !== detectionRequest) return;

        const detected = result.languages[0];

        if (
            result.isReliable &&
            detected &&
            languageCodes.includes(detected.language)
        ) {
            source.value = detected.language;

            console.log(
                "Detected language:",
                languageNames.of(detected.language)
            );
        } else {
            source.value = "auto";
        }

    } catch (error) {
        if (request !== detectionRequest) return;

        console.error("Language detection failed:", error);
        source.value = "auto";
    }
}

// language detection to highlighted text
async function loadSelection() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;

    const [selection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const active = document.activeElement;
        if (active?.matches("input, textarea, [contenteditable]")) return "";
        return window.getSelection()?.toString().trim().slice(0, 501) ?? "";
      },
    });

    if (!selection?.result || input.value) return;
    if (selection.result.length > input.maxLength) {
      announce("Select 500 characters or fewer, or paste a shorter passage here.", true);
      return;
    }
    input.value = selection.result;

    await detectSourceLanguage(input.value);
  } catch {
    announce("Selection is unavailable on this page. Type or paste text to translate.");
  }
}

async function initialize() {
  for (const select of [source, target]) {
    for (const code of languageCodes) 
      select.add(new Option(languageNames.of(code), code));
  }

  source.add(new Option("Detected Language", "auto"), 0);

  
  source.value = "auto";
  target.value = "en";
  source.disabled = true;
  target.disabled = true;
  try {
    const settings = await chrome.storage.local.get(["targetLanguage"]);
    if (languageCodes.includes(settings.targetLanguage)) {
        target.value = settings.targetLanguage;
    }

    await refreshCards();

  } catch {
      announce("Lexur could not load its local settings or vocabulary.", true);

  } finally {
      translate.disabled = false;
      source.disabled = false;
      target.disabled = false;
  }

  await loadSelection();
}

function sameCard(a, b) {
  return a.text === b.text && a.sourceLanguage === b.sourceLanguage && a.targetLanguage === b.targetLanguage;
}

function renderSave() {
  const saved = result && cards.some((card) => sameCard(card, result));
  save.disabled = writingCards || Boolean(saved);
  save.textContent = saved ? "Saved to review" : "Save for review";
}

function renderCard() {
  byId("count").textContent = cards.length;
  const card = cards[cardIndex];
  byId("empty").hidden = Boolean(card);
  byId("flashcard").hidden = !card;
  if (!card) return;

  byId("card-position").textContent = `${cardIndex + 1} of ${cards.length} · ${languageNames.of(card.sourceLanguage)} → ${languageNames.of(card.targetLanguage)}`;
  byId("card-text").textContent = card.text;
  byId("card-text").lang = card.sourceLanguage;
  byId("card-answer").textContent = card.translation;
  byId("card-answer").lang = card.targetLanguage;
  byId("card-answer").hidden = true;
  byId("reveal").textContent = "Show translation";
  byId("reveal").setAttribute("aria-expanded", "false");
  byId("previous").disabled = writingCards || cardIndex === 0;
  byId("next").disabled = writingCards || cardIndex === cards.length - 1;
  byId("remove").disabled = writingCards;
}

async function refreshCards() {
  const stored = await chrome.storage.local.get({ vocabulary: [] });
  cards = stored.vocabulary;
  cardIndex = Math.min(cardIndex, Math.max(cards.length - 1, 0));
  renderSave();
  renderCard();
}

// Serialize the read and write so a second Lexur window cannot overwrite a save.
async function updateCards(change, message) {
  writingCards = true;
  renderSave();
  renderCard();
  try {
    await navigator.locks.request("lexur-vocabulary", async () => {
      const stored = await chrome.storage.local.get({ vocabulary: [] });
      await chrome.storage.local.set({ vocabulary: change(stored.vocabulary) });
    });
    await refreshCards();
    announce(message);
  } catch {
    announce("Lexur could not update your vocabulary. Please try again.", true);
  } finally {
    writingCards = false;
    renderSave();
    renderCard();
  }
}

function showView(review) {
  byId("translate-panel").hidden = review;
  byId("review-panel").hidden = !review;
  byId("translate-view").setAttribute("aria-pressed", String(!review));
  byId("review-view").setAttribute("aria-pressed", String(review));
  announce();
  if (review) {
    refreshCards().catch(() => announce("Lexur could not load your vocabulary.", true));
  }
}

// asks chrome to translate highlighted phrase
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (translate.disabled) return;
  clearResult();

  const text = input.value.trim();
  const sourceLanguage = source.value;
  const targetLanguage = target.value;
  const pair = { sourceLanguage, targetLanguage };

  if (!text || text.length > input.maxLength) {
    announce("Enter a word or phrase of up to 500 characters.", true);
    input.focus();
    return;
  }
  if (sourceLanguage === targetLanguage) {
    announce("Choose two different languages.", true);
    target.focus();
    return;
  }
  if (!globalThis.Translator) {
    announce("On-device translation is unavailable in this Chrome installation.", true);
    return;
  }

  for (const control of form.elements) control.disabled = true;
  announce("Preparing translation…");
  let translator;
  try {
    const availability = await Translator.availability(pair);
    if (availability === "unavailable") {
      announce("Chrome cannot translate this language pair on this device.", true);
      return;
    }

    if (availability === "downloadable" || availability === "downloading") {
      announce("Preparing Chrome's language pack. Keep Lexur open.");
    }

    translator = await Translator.create({
      ...pair,
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", ({ loaded }) => {
          announce(`Downloading the language pack… ${Math.round(loaded * 100)}%`);
        });
      },
    });
    announce("Translating…");
    const translation = (await translator.translate(text)).trim();
    if (!translation) {
      announce("Chrome returned an empty translation. Try a different phrase.", true);
      return;
    }
    result = { text, translation, ...pair };
    byId("translation").textContent = translation;
    byId("translation").lang = targetLanguage;
    byId("result").hidden = false;
    renderSave();
    announce("Translation ready.");
  } catch (error) {
    const message = error.name === "NotAllowedError"
      ? "Chrome needs a fresh click to download the pack. Click Translate again."
      : "Translation failed. Check your connection for the first language pack download, then try again.";
    announce(message, true);
  } finally {
    translator?.destroy();
    for (const control of form.elements) control.disabled = false;
  }
});

form.addEventListener("input", clearResult);

// allows auto detection in input
let detectionTimer;

input.addEventListener("input", () => {
    clearTimeout(detectionTimer);
    detectionRequest++;

    source.value = "auto";

    detectionTimer = setTimeout(() => {
        detectSourceLanguage(input.value);
    }, 400);
});

for (const select of [source, target]) {
  select.addEventListener("change", () => {
    chrome.storage.local.set({ sourceLanguage: source.value, targetLanguage: target.value })
      .catch(() => announce("Lexur could not remember your language choices.", true));
  });
}

// save handler to store in storage.local
save.addEventListener("click", () => {
  if (!result || writingCards) return;
  const card = result;
  updateCards(
    (current) => current.some((entry) => sameCard(entry, card)) ? current : [card, ...current],
    "Saved to your vocabulary.",
  );
});

byId("translate-view").addEventListener("click", () => showView(false));
byId("review-view").addEventListener("click", () => showView(true));
byId("previous").addEventListener("click", () => {
  cardIndex -= 1;
  renderCard();
});
byId("next").addEventListener("click", () => {
  cardIndex += 1;
  renderCard();
});
byId("reveal").addEventListener("click", () => {
  const answer = byId("card-answer");
  answer.hidden = !answer.hidden;
  byId("reveal").textContent = answer.hidden ? "Show translation" : "Hide translation";
  byId("reveal").setAttribute("aria-expanded", String(!answer.hidden));
});
byId("remove").addEventListener("click", () => {
  const card = cards[cardIndex];
  if (!card || writingCards) return;
  updateCards((current) => current.filter((entry) => !sameCard(entry, card)), "Removed from your vocabulary.");
});

initialize();
