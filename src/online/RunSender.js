// Sends each finished race to the leaderboard. No DOM, so it can be tested in Node.
// States: idle, needName, sending, saved, failed ({ message, canRetry }).
export class RunSender {
  constructor({ post, profile, onChange = () => {} }) {
    this.post = post;
    this.profile = profile;
    this.onChange = onChange;
    this.run = null;
    this.state = { name: 'idle' };
  }

  set(name, extra = {}) {
    this.state = { name, ...extra };
    this.onChange(this.state);
  }

  /** At the countdown. The server's ticket shows later that the race took as long as it says. */
  start(track) {
    const ticket = this.post('/runs/start', { track, player: this.profile.id }).then((r) => r.ticket, () => null);
    this.run = { track, ticket, result: null };
    this.set('idle');
  }

  /** result: { total, laps, correct }. samples: the recorded run, wanted only if it's the fastest yet. */
  async finish(result, samples = []) {
    const run = this.run;
    if (!run) return;
    run.result = result;
    run.samples = samples;
    this.set('sending');
    const ticket = await run.ticket;
    if (run !== this.run) return; // already on to another race
    if (!ticket) this.set('failed', { message: "You're offline, so this race isn't on the leaderboard", canRetry: false });
    else if (!this.profile.name) this.set('needName');
    else await this.send();
  }

  async send() {
    const run = this.run;
    if (!run?.result) return;
    this.set('sending');
    try {
      const reply = await this.post('/runs/finish', {
        track: run.track, ticket: await run.ticket, player: this.profile.id, name: this.profile.name, ...run.result,
      });
      if (reply.wantRecording && run.samples.length) {
        // Nice to have: the race itself is already saved.
        this.post('/ghost/save', { track: run.track, ticket: await run.ticket, player: this.profile.id, samples: run.samples }).catch(() => {});
      }
      if (run === this.run) this.set('saved', reply);
    } catch (e) {
      // Signal trouble or a busy server is worth another go; a refused result isn't.
      const canRetry = e.status === 0 || e.status === 429 || e.status >= 500;
      if (run === this.run) this.set('failed', { message: e.message, canRetry });
    }
  }

  /** Throws with a message for the player if the server won't accept the nickname. */
  async saveName(raw) {
    const { name } = await this.post('/name', { player: this.profile.id, name: raw });
    this.profile.setName(name);
    if (this.state.name === 'needName') await this.send();
  }
}
