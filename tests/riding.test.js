import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, step, DT, EDGE, CELL, NORTH, SOUTH, WEST, EAST, GALLOP, JUMP, ROCKET, carPose, lightOpen, tokenReward } from '../game-public/ride-rules.js';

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

test('empty stamina ends the ride immediately while barrels refill a live horse', () => {
  const exhausted=begin(91);exhausted.lanes=[];exhausted.walkers=[];exhausted.supplies=[];exhausted.stamina=.02;
  const stoppedAt=exhausted.x;
  step(exhausted,EAST);
  assert.equal(exhausted.stamina,0);assert.equal(exhausted.x,stoppedAt);assert.equal(exhausted.done,true);assert.equal(exhausted.endReason,'stamina');
  for(const [type,amount] of [['copper',5],['silver',15],['gold',30],['wood',50]]){
    const state=begin(92);state.lanes=[];state.walkers=[];state.supplies=[{x:state.x,z:state.z,type,cx:4,cz:4}];state.stamina=40;
    step(state);assert.equal(state.stamina,40+amount);assert.equal(state.supplies.length,0);
  }
});

test('crossing people block the horse even when it jumps', () => {
  const state=begin(93);state.lanes=[];state.supplies=[];state.walkers=[{x:state.x+2.7,z:state.z,startX:state.x+2.7,direction:1,count:1,phase:0}];
  const start=state.x;step(state,EAST|JUMP);
  assert.equal(state.x,start);assert.equal(state.crashes,1);
});

test('endless routes keep generating and late routes stay below their time caps', () => {
  for(const [deliveries,limit] of [[11,Infinity],[30,60],[60,50]]){
    const state=begin(94,'endless');state.deliveries=deliveries;state.handoff=DT;state.time=80;
    step(state);
    assert.ok(Number.isFinite(state.dx)&&Number.isFinite(state.dz));
    assert.ok(Math.hypot(state.dx-state.x,state.dz-state.z)>2*CELL);
    assert.ok(state.time<limit);
  }
});

test('a pothole traps for ten seconds and a rocket launches seven blocks', () => {
  const state=begin(95,'endless');state.lanes=[];state.walkers=[];state.supplies=[];state.hole={x:state.x+.7,z:state.z};state.rockets=1;
  step(state,EAST);
  assert.equal(state.trappedHole,true);assert.equal(state.slips,1);assert.ok(state.stun>=10);
  step(state,ROCKET);
  assert.equal(state.trappedHole,false);assert.equal(state.rockets,0);assert.ok(state.rocketDistance>0);
});
