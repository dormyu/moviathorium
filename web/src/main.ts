import "./style.css";

const storageKey = "moviathorium:rating:the-martian-2015";
const form = document.querySelector<HTMLFormElement>("#rating-form")!;
const status = document.querySelector<HTMLOutputElement>("#rating-status")!;
const choices = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="rating"]'));
const savedMessage = "Saved in this browser.";

function restoreRating() {
  try {
    const saved = localStorage.getItem(storageKey);
    for (const choice of choices) {
      choice.checked = choice.value === saved;
    }
    status.value = choices.some((choice) => choice.checked)
      ? savedMessage
      : "Your choice will be saved in this browser.";
  } catch {
    status.value = "Browser storage is unavailable. Your choice will last until the page reloads.";
  }
}

form.addEventListener("change", (event) => {
  if (!(event.target instanceof HTMLInputElement)) return;

  try {
    localStorage.setItem(storageKey, event.target.value);
    status.value = savedMessage;
  } catch {
    status.value = "Could not save your choice. It will last until the page reloads.";
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === storageKey || event.key === null) restoreRating();
});

restoreRating();
