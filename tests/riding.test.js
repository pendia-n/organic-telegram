import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, step, DT, EDGE, CELL, NORTH, SOUTH, WEST, EAST, GALLOP, JUMP, carPose, lightOpen, tokenReward } from '../game-public/ride-rules.js';

test('walking, galloping and jumping each change live state', () => {
  const walking = begin(41), running = begin(41), jumping = begin(41);
  for (let tick = 0; tick < 15; tick++) {
    step(walking, WEST);
    step(running, WEST | GALLOP);
  }
  step(jumping, EAST | JUMP);
  assert.ok(running.x < walking.x && running.stamina < walking.stamina);
  assert.ok(jumping.h > 0 && jumping.stamina < 100);
});

test('signal stops a lead car and builds a queue', () => {
  const state = begin(41);
  let queued = false;
  for (let i = 0; i < 420 && !state.done; i++) {
    step(state);
    for (const lane of state.lanes) {
      const sorted = lane.cars.toSorted((a,b) => a.d-b.d);
      if (sorted.some((now,j) => j && now.d-sorted[j-1].d < 5
        && now.speed < 1 && sorted[j-1].speed < 1)) queued = true;
    }
  }
  assert.equal(queued,true);
  assert.equal(lightOpen(4,4,'x',0) && lightOpen(4,4,'z',0), false);
});

test('contact removes four seconds and a jump can clear the same car', () => {
  const state = begin(54);
  const lane = state.lanes.find(l => l.axis === 'x' && l.row === 4);
  const car = lane.cars[0];
  car.d = lane.direction === 1 ? CELL * 4 : EDGE - CELL * 4;
  const expected = carPose(lane,car);
  state.x = expected.x;
  state.z = expected.z;
  const safe = structuredClone(state);
  safe.h = 2;
  const before = state.time;
  step(state);
  step(safe);
  assert.ok(Math.abs(state.time - (before - 4 - DT)) < 0.0001);
  assert.equal(state.crashes,1);
  assert.equal(safe.crashes,0);
});

test('single mode is one delivery, expires by time, and never rewards tokens', () => {
  const state = begin(577);
  let control = state.dx < state.x ? WEST : EAST;
  const toX = state.dx, toZ = state.dz;
  while (!state.done && Math.abs(state.x-toX) > .35) step(state,control);
  control = toZ < state.z ? NORTH : SOUTH;
  while (!state.done) step(state,control);
  assert.equal(state.won,true);
  assert.equal(state.deliveries,1);
  assert.equal(tokenReward(state),0);
  const expired = begin(41); expired.time = DT/2;
  step(expired,WEST);
  assert.equal(expired.done,true);
  assert.equal(expired.won,false);
});

test('exactly 10 tokens are earned for each completed block of 30 deliveries', () => {
  const state = begin(12,'endless');
  for (const [n,total] of [[0,0],[29,0],[30,10],[59,10],[60,20],[89,20],[90,30],[91,30]]) {
    state.deliveries=n;
    assert.equal(tokenReward(state),total);
  }
  state.time=DT/2;step(state);
  assert.equal(tokenReward(state),30);
});
