// run: node test_characters.js
const assert = require("assert");
global.window = global;
require("./static/characters.js");
const part = () => ({ rotation: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } }, position: { x: 0, y: 0, z: 0 }, scale: { y: 0 }, visible: true });
const p = { data: { id: 1, activity: "sleep", happiness: 20 }, blinkPhase: 0, body: part(), torso: part(), head: part(), mouth: part(), talkMouth: part(), legs: [part(), part()], arms: [part(), part()], eyelids: [part()] };
const run = (activity, walking) => { p.data.activity = activity; window.GenesisCharacters.animateFigure(p, 1000, walking, false); };
run("sleep"); assert(p.body.rotation.x < -1.5); assert.strictEqual(p.mouth.rotation.x, 0);
run("eat"); assert.strictEqual(p.body.rotation.x, 0); assert(p.body.position.y < -0.4);
run("eat", true); assert.strictEqual(p.body.position.z, 0); assert(p.body.position.y >= 0);
console.log("ok");
