import { DurableObject } from 'cloudflare:workers';
import { begin, DT, milestones, step, tokenReward } from './game-public/ride-rules.js';
import { gameAuth, gameUser } from './auth.js';

const GAME = 'organic-telegram';
const FRAME_MS = DT * 1000;
const MAX_BATCH = 24;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/auth/')) return await gameAuth(request, env, GAME) ?? json({}, 404);
    if (url.pathname === '/api/health') return json({ ok: true, game: GAME });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    const action = url.pathname.slice(5);
    const isRead = ['session', 'status'].includes(action);
    if (!isRead && !['start', 'input', 'retire'].includes(action)) return json({}, 404);
    if (request.method !== (isRead ? 'GET' : 'POST')) return json({}, 405);
    if (!isRead && request.headers.get('Origin') !== url.origin) return json({ error: 'Refresh the game and try again.' }, 403);

    const user = await gameUser(request, env, GAME).catch(() => null);
    if (action === 'session') return json({ username: user?.username ?? null });
    if (!user) return json({ error: 'Sign in to play an endless run.' }, 401);

    const body = isRead ? {} : await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ error: 'Invalid game action.' }, 400);
    const ride = env.RIDES.get(env.RIDES.idFromName(user.id));
    return ride.fetch('https://ride/' + action, { method: 'POST', body: JSON.stringify({ userId: user.id, body }) });
  },
};

export class Rides extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS active (slot INTEGER PRIMARY KEY CHECK(slot=1), record TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS awards (run_id TEXT, milestone INTEGER, user_id TEXT, PRIMARY KEY (run_id,milestone))');
  }

  read() {
    const row = this.sql.exec('SELECT record FROM active WHERE slot=1').toArray()[0];
    return row && JSON.parse(row.record);
  }

  save(ride) {
    this.sql.exec('INSERT OR REPLACE INTO active VALUES (1,?)', JSON.stringify(ride));
  }

  wallet(path, body) {
    return this.env.BALAGAN_WALLET.fetch('https://wallet.internal/' + path, {
      method: 'POST', body: JSON.stringify({ ...body, game: GAME }),
    });
  }

  reply(ride) {
    if (!ride?.state) return json({ ride: null });
    return json({
      ride: { id: ride.id, state: ride.state, earned: tokenReward(ride.state), retired: Boolean(ride.retired) },
    });
  }

  catchUp(ride, now) {
    if (!ride?.state || ride.state.done) return;
    const unreported = Math.max(0, now - ride.startedAt - ride.state.tick * FRAME_MS);
    if (unreported < 1800) return;
    const idleFrames = Math.min(Math.floor(ride.state.time / DT) + 2, Math.floor(unreported / FRAME_MS));
    for (let i = 0; i < idleFrames && !ride.state.done; i++) step(ride.state,(ride.lastInput??0)&31);
    this.save(ride);
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    const { userId, body } = await request.json();
    const now = Date.now();

    if (action === 'start') {
      return this.ctx.blockConcurrencyWhile(async () => {
        let ride = this.read();
        this.catchUp(ride, now);
        if (ride?.state && !ride.state.done) return this.reply(ride);
        if (ride?.state && (body.previous !== ride.id || body.launch !== true)) return this.reply(ride);
        if (!ride || ride.state) {
          ride = { id: crypto.randomUUID(), seed: crypto.getRandomValues(new Uint32Array(1))[0] };
          this.save(ride);
        }
        let result;
        try { result = await this.wallet('entry', { userId, runId: ride.id }); } catch {
          return json({ error: 'The wallet is unavailable. Try again to resume this request.' }, 503);
        }
        if (result.status === 402) return json({ error: 'An endless run costs 10 tokens.' }, 402);
        if (!result.ok) return json({ error: 'The wallet could not start this run. Try again.' }, 503);
        ride.state = begin(ride.seed, 'endless');
        ride.startedAt = Date.now();
        this.save(ride);
        return this.reply(ride);
      });
    }

    const ride = this.read();
    if (action === 'status') {
      this.catchUp(ride, now);
      return this.reply(ride);
    }
    if (!ride?.state || body.id !== ride.id) return json({ error: 'Open the current run.' }, 409);
    if (action === 'retire') {
      ride.state.done = true;
      ride.retired = true;
      this.save(ride);
      return this.reply(ride);
    }
    if (action !== 'input') return json({}, 404);

    const frames = body.frames;
    if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_BATCH
      || !frames.every(mask => Number.isInteger(mask) && mask >= 0 && mask <= 127)
      || !Number.isSafeInteger(body.from) || body.from < 0) return json({ error: 'Invalid movement.' }, 400);

    ride.lastInput=frames.at(-1)&31;
    this.catchUp(ride, now);
    const { state } = ride;
    const seen = state.tick - body.from;
    if (seen < 0 || seen >= frames.length || state.done) return this.reply(ride);
    const allowed = Math.floor((now - ride.startedAt + 150) / FRAME_MS);
    if (body.from + frames.length > allowed) return this.reply(ride);
    const oldAward = Math.floor(state.deliveries / milestones);

    for (const mask of frames.slice(seen)) {
      step(state, mask);
      if (state.done) break;
    }
    const newAward = Math.floor(state.deliveries / milestones);
    this.ctx.storage.transactionSync(() => {
      this.save(ride);
      for (let i = oldAward + 1; i <= newAward; i++) {
        this.sql.exec('INSERT OR IGNORE INTO awards VALUES (?,?,?)', ride.id, i, userId);
      }
    });
    if (newAward > oldAward) await this.ctx.storage.setAlarm(Date.now() + 100);
    return this.reply(ride);
  }

  async alarm() {
    const batch = this.sql.exec('SELECT * FROM awards ORDER BY milestone LIMIT 20').toArray();
    let retry = false;
    for (const { run_id, milestone, user_id } of batch) {
      const grant = await this.wallet('delivery-reward', { userId: user_id, runId: run_id, milestone }).catch(() => null);
      if (grant?.ok) this.sql.exec('DELETE FROM awards WHERE run_id=? AND milestone=?', run_id, milestone);
      else retry = true;
    }
    if (retry || batch.length === 20) await this.ctx.storage.setAlarm(Date.now() + 10000);
  }
}
