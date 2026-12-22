// Who's playing: a random private id and a public nickname, kept in this browser. No account.
const KEY = 'quizracer.player';

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadProfile(storage = globalThis.localStorage) {
  const profile = { id: null, name: null };
  const save = () => {
    try {
      storage.setItem(KEY, JSON.stringify(profile));
    } catch { /* storage blocked: lasts until the page closes */ }
  };
  try {
    const data = JSON.parse(storage.getItem(KEY));
    if (/^[a-f0-9]{32}$/.test(data?.id)) profile.id = data.id;
    if (profile.id && typeof data.name === 'string') profile.name = data.name;
  } catch { /* storage blocked or damaged: start fresh */ }
  if (!profile.id) {
    profile.id = newId();
    save();
  }
  return {
    get id() { return profile.id; },
    get name() { return profile.name; },
    setName(name) {
      profile.name = name;
      save();
    },
  };
}
