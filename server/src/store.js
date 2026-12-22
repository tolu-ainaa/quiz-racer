// Leaderboard storage. Works with any SQLite that has exec(query, ...values).toArray(),
// so the tests can run it in Node without Cloudflare.
//
// Only each player's best per board is kept, which keeps reads small and the data minimal.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT)`,
  `CREATE TABLE IF NOT EXISTS best (
     player TEXT NOT NULL, kind TEXT NOT NULL, period TEXT NOT NULL,
     time REAL NOT NULL, at INTEGER NOT NULL,
     PRIMARY KEY (player, kind, period))`,
  // One per race started: proves the race really took as long as it claims.
  `CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, player TEXT NOT NULL, started INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS best_order ON best (kind, period, time, at)`,
];

export const KINDS = ['race', 'lap'];
const KEEP_DAYS = 3;
const TICKET_LIFE = 2 * 3600_000; // long enough for a paused race

/** Days run midnight to midnight UTC, so "today" is the same for everyone. */
export const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

export class Store {
  constructor(sql) {
    this.sql = sql;
    for (const statement of SCHEMA) sql.exec(statement);
  }

  rows(query, ...values) {
    return this.sql.exec(query, ...values).toArray();
  }

  addTicket(id, player, now) {
    this.rows(`INSERT INTO tickets (id, player, started) VALUES (?, ?, ?)`, id, player, now);
  }

  ticket(id, player, now) {
    const [ticket] = this.rows(`SELECT started, used FROM tickets WHERE id = ? AND player = ? AND started > ?`, id, player, now - TICKET_LIFE);
    return ticket ?? null;
  }

  useTicket(id) {
    this.rows(`UPDATE tickets SET used = 1 WHERE id = ?`, id);
  }

  savePlayer(id, name, country) {
    this.rows(
      `INSERT INTO players (id, name, country) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, country = excluded.country`,
      id, name, country,
    );
  }

  rename(id, name) {
    this.rows(`UPDATE players SET name = ? WHERE id = ?`, name, id);
  }

  /** Keep the run wherever it beats the player's own best. */
  saveRun(player, { total, lap }, now) {
    for (const [kind, time] of [['race', total], ['lap', lap]]) {
      for (const period of ['all', dayOf(now)]) {
        this.rows(
          `INSERT INTO best (player, kind, period, time, at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (player, kind, period) DO UPDATE SET time = excluded.time, at = excluded.at
           WHERE excluded.time < best.time`,
          player, kind, period, time, now,
        );
      }
    }
  }

  /** { rank, of, time } for a player, or null if they aren't on that board. */
  rank(player, kind, period) {
    const [mine] = this.rows(`SELECT time, at FROM best WHERE player = ? AND kind = ? AND period = ?`, player, kind, period);
    if (!mine) return null;
    const [{ ahead }] = this.rows(
      `SELECT COUNT(*) AS ahead FROM best WHERE kind = ? AND period = ? AND (time < ? OR (time = ? AND at < ?))`,
      kind, period, mine.time, mine.time, mine.at,
    );
    const [{ total }] = this.rows(`SELECT COUNT(*) AS total FROM best WHERE kind = ? AND period = ?`, kind, period);
    return { rank: ahead + 1, of: total, time: mine.time };
  }

  /** Fastest players first. Player ids are private, so rows only say whether they're `you`. */
  top(kind, period, you, limit = 50) {
    return this.rows(
      `SELECT best.player, players.name, players.country, best.time
       FROM best JOIN players ON players.id = best.player
       WHERE best.kind = ? AND best.period = ? ORDER BY best.time, best.at LIMIT ?`,
      kind, period, limit,
    ).map(({ player, ...row }, i) => ({ rank: i + 1, ...row, you: player === you }));
  }

  /** Daily boards are only needed for a few days, and tickets for a few hours. */
  tidy(now) {
    this.rows(`DELETE FROM tickets WHERE started <= ?`, now - TICKET_LIFE);
    this.rows(`DELETE FROM best WHERE period != 'all' AND period < ?`, dayOf(now - KEEP_DAYS * 86400_000));
  }
}
