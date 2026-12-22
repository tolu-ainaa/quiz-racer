import { formatTime } from '../game/RaceState.js';

// DOM heads-up display. Reads game state each frame; never changes it.
export function createHud() {
  const el = (id) => document.getElementById(id);
  const speed = el('speed');
  const boost = el('boost-fill');
  const lap = el('lap');
  const raceTime = el('race-time');
  const lapTime = el('lap-time');
  const bestLap = el('best-lap');
  const msg = el('message');
  const quizScore = el('quiz-score');
  const streak = el('streak');
  const banner = el('quiz-banner');
  const question = el('quiz-question');
  const timer = el('quiz-timer-fill');
  const laneYes = el('lane-yes');
  const laneNo = el('lane-no');
  const screenFlash = el('screen-flash');
  let msgTimer = null;

  /** tone: 'good' or 'bad' colours the message on sideways phones. */
  function flash(text, ms = 1200, tone = '') {
    msg.textContent = text;
    msg.className = `show ${tone}`;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msg.classList.remove('show'), ms);
  }

  return {
    flash,
    /** Clear leftovers from the previous race. */
    reset() {
      clearTimeout(msgTimer);
      msg.classList.remove('show');
      screenFlash.className = '';
    },
    showAnswer({ correct, given, question: q, boostTime }, quiz) {
      const right = q.a ? 'YES' : 'NO';
      if (correct) flash(boostTime > quiz.t.boostTime ? 'CORRECT! BIG BOOST' : 'CORRECT!', 1000, 'good');
      else flash(given === null ? `NO LANE PICKED: IT WAS ${right}` : `WRONG: IT WAS ${right}`, 1400, 'bad');
      // Restart the CSS animation even if one is still playing.
      screenFlash.className = '';
      void screenFlash.offsetWidth;
      screenFlash.className = correct ? 'good' : 'bad';
    },
    /** Name in the race panel, or null when racing alone. */
    setRival(name) {
      document.body.dataset.rival = name ? 'on' : 'off';
      el('rival-name').textContent = name ?? '';
      this.showVersus({ place: 1, gap: 0, correct: 0 });
    },
    showVersus({ place, gap, correct }) {
      el('place').textContent = place === 1 ? '1st' : '2nd';
      el('place').className = place === 1 ? 'first' : 'second';
      el('gap').textContent = `${place === 1 ? '+' : '−'}${gap.toFixed(1)} s`;
      el('rival-correct').textContent = correct;
    },
    update(car, race, quiz, lateral) {
      speed.textContent = Math.round(car.speed * 3.6);
      boost.style.width = `${Math.min(car.boostTime / quiz.t.bigBoostTime, 1) * 100}%`;

      lap.textContent = `LAP ${Math.max(race.lap, 1)}/${race.totalLaps}`;
      raceTime.textContent = formatTime(race.raceTime);
      lapTime.textContent = formatTime(race.currentLapTime);
      bestLap.textContent = formatTime(race.bestLap);

      quizScore.textContent = `${quiz.correct}/${quiz.answered}`;
      streak.textContent = quiz.bigBoostReady ? `${quiz.streak} 🔥` : quiz.streak;

      const active = quiz.active;
      banner.classList.toggle('show', !!active);
      if (active) {
        question.textContent = active.question.q;
        timer.style.width = `${active.remaining * 100}%`;
        const lane = quiz.laneAt(lateral);
        laneYes.classList.toggle('on', lane === true);
        laneNo.classList.toggle('on', lane === false);
      }

      for (const e of race.events) {
        if (e === 'lap') flash(race.lap === race.totalLaps ? 'FINAL LAP' : `LAP ${race.lap}`);
      }
      race.events.length = 0;
    },
  };
}
