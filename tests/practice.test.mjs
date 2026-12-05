import {test} from 'node:test';
import assert from 'node:assert/strict';
import {begin,CELL,tokenReward} from '../game-public/ride-rules.js';
test('advanced free practice has three minutes and a long route without paid rewards',()=>{
 const s=begin(72,'practice');assert.equal(s.time,180);
 assert.equal((Math.abs(s.dx-s.x)+Math.abs(s.dz-s.z))/CELL,21);
 assert.equal(s.challengeLevel,50);assert.equal(tokenReward(s),0);
 assert(s.lanes.every(lane=>lane.cars.length>=10));
});
