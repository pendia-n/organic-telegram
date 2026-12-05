import {test} from 'node:test';
import assert from 'node:assert/strict';
import {begin,CELL,tokenReward,step} from '../game-public/ride-rules.js';
test('advanced free practice has three minutes and a long route without paid rewards',()=>{
 const s=begin(72,'practice');assert.equal(s.time,180);
 assert.equal((Math.abs(s.dx-s.x)+Math.abs(s.dz-s.z))/CELL,42);
 assert.equal(s.challengeLevel,50);assert.equal(tokenReward(s),0);
 assert(s.lanes.every(lane=>lane.cars.length>=10));
});

test('advanced practice can complete the distant delivery before its deadline',()=>{
 const s=begin(72,'practice');s.x=s.dx;s.z=s.dz;s.lanes=[];s.walkers=[];s.supplies=[];
 step(s,0);assert.equal(s.done,true);assert.equal(s.won,true);assert.equal(s.deliveries,1);assert.equal(tokenReward(s),0);
});
