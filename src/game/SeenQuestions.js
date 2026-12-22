// Questions this player has already been asked, oldest first, kept in the browser between visits.
// Solo races use it to go through the whole pool before anything comes round again.
const KEY = 'quizracer.seen';

export class SeenQuestions {
  constructor(questions, storage = globalThis.localStorage) {
    this.storage = storage;
    const known = new Set(questions.map((q) => q.q));
    let saved = null;
    try {
      saved = JSON.parse(storage.getItem(KEY));
    } catch { /* storage blocked or damaged: start fresh */ }
    this.list = new Set(Array.isArray(saved) ? saved.filter((text) => known.has(text)) : []);
  }

  add({ q }) {
    this.list.delete(q); // moves it to the end if it was already there
    this.list.add(q);
    try {
      this.storage.setItem(KEY, JSON.stringify([...this.list]));
    } catch { /* storage blocked: remembered until the page closes */ }
  }

  has({ q }) {
    return this.list.has(q);
  }

  /** The given questions that have been seen, longest ago first. */
  oldest(questions) {
    const byText = new Map(questions.map((q) => [q.q, q]));
    return [...this.list].filter((text) => byText.has(text)).map((text) => byText.get(text));
  }
}
