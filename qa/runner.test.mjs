import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Color, Group, Matrix4, Vector3 } from 'three';
import { createRunner, runnerColors } from '../public/runner.js';
import { WALL_CONTACT } from '../public/parkour.js';

function bounds(runner) {
  runner.root.updateMatrixWorld(true);
  return new Box3().setFromObject(runner.root, true);
}

test('The glider is one reusable mesh, deployed only by the airborne pilot',()=>{
  for(const skin of ['human','rabbit']){
    const model=createRunner(0,skin)
    const flying={gliding:true,grounded:false}
    for(let i=0;i<30;i++)model.animate(1/60,flying)
    const wing=model.root.getObjectByName('glider')
    if(skin==='human'){
      assert.ok(wing?.visible&&wing.isMesh&&bounds(model).max.x>1.6)
      model.animate(.05,{grounded:true})
      assert.equal(wing.visible,false)
      model.animate(.05,flying)
      assert.equal(model.root.getObjectByName('glider'),wing)
    }else assert.equal(wing,undefined)
    model.dispose()
  }
})

test('the kitten blinks, moves both paws and flicks its tail in one skinned mesh', () => {
  const model = createRunner();
  const [mesh] = model.root.children;
  assert.ok(mesh.isSkinnedMesh && model.root.children.length === 1);
  const body = ['tail', 'leftPaw', 'rightPaw', 'eyes'].map(name => model.root.getObjectByName(name));
  assert.ok(body.every(joint => joint?.isBone));
  const initial = body.map(joint => joint.rotation.clone());
  let blinked = false;
  for (let i = 0; i < 240; i++) {
    model.animate(1 / 60, { grounded: true, started: false });
    if (body[3].scale.y < 0.28) blinked = true;
  }
  assert.ok(blinked);
  assert.ok(body.slice(0,3).every((joint, i) => !joint.rotation.equals(initial[i])));
  model.dispose();
});

test('the rabbit ears follow a jump and the pilot has no animal ears or tail', () => {
  const rabbit = createRunner(0, 'rabbit');
  const pilot = createRunner(0, 'human');
  const ears = ['leftEar', 'rightEar'].map(name => rabbit.root.getObjectByName(name));
  assert.ok(ears.every(ear => ear?.isBone));
  const start = ears.map(ear => ear.rotation.clone());
  for (let i = 0; i < 10; i++) rabbit.animate(1 / 60, { grounded: false, vy: 8 });
  assert.ok(ears.every((ear, i) => !ear.rotation.equals(start[i])));
  assert.equal(pilot.root.getObjectByName('leftEar'), undefined);
  assert.equal(pilot.root.getObjectByName('tail'), undefined);
  assert.ok(rabbit.root.getObjectByName('tail')?.isBone);
  rabbit.dispose();
  pilot.dispose();
});

test('the spider scuttles on eight moving limbs and blinks', () => {
  const model = createRunner(0, 'spider');
  const limbs = ['left', 'right'].flatMap(side =>
    ['Paw', 'Foot', 'HighLeg', 'LowLeg'].map(name => model.root.getObjectByName(side + name)));
  assert.ok(limbs.every(limb => limb?.isBone));
  const initial = limbs.map(limb => limb.parent.quaternion.clone());
  const eyes = model.root.getObjectByName('eyes');
  let blinked = false;
  for (let i = 0; i < 150; i++) {
    model.animate(1 / 60, { grounded: true, vz: -7 });
    if (eyes.scale.y < .28) blinked = true;
  }
  assert.ok(blinked);
  assert.ok(limbs.every((limb, i) => limb.parent.quaternion.angleTo(initial[i]) > .01));
  model.dispose();
});

test('the web starts at the extended spider hand before the scene renders', () => {
  const model = createRunner(0, 'spider');
  const scene = new Group();
  scene.add(model.root);
  const rest = model.webHand(new Vector3());
  const target = new Vector3();
  for (let i = 0; i < 10; i++) model.animate(1 / 60, { webTarget: 0 });
  assert.equal(model.webHand(target), target);
  assert.ok(target.z < rest.z - .26);
  assert.ok(target.z < -.46, 'the web clears the body');
  // Compare with the rendered mesh, so a shifted socket can't leave a floating web.
  const [mesh] = model.root.children;
  model.root.updateMatrixWorld(true);
  const point = new Vector3();
  let nearest = Infinity;
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, point);
    nearest = Math.min(nearest, target.distanceTo(point));
  }
  assert.ok(nearest < .03, 'the web touches the mitten');
  const localTip = target.clone();
  scene.position.set(1, 2, 3);
  model.root.position.set(2, 3, -5);
  model.root.rotation.y = Math.PI / 2;
  model.webHand(target);
  const expected = new Vector3(3 + localTip.z, 5 + localTip.y, -2 - localTip.x);
  assert.ok(expected.distanceTo(target) < 1e-6);
  for (let i = 0; i < 15; i++) model.animate(1 / 60, { webTarget: -1 });
  assert.ok(model.webHand(target).x > expected.x + .18);
  model.dispose();
});

test('Dash keeps striding along either wall and leans away from it in local space', () => {
  for (const [wallX,wallZ,yaw,side] of [[1,0,0,1],[-1,0,0,-1],[0,-1,Math.PI/2,1]]) {
    const actor = createRunner(0, 'dash');
    actor.root.rotation.y = yaw;
    assert.ok(actor.root.getObjectByName('streamer')?.isBone);
    assert.equal(actor.root.getObjectByName('tail'), undefined);
    const state = {grounded:false, wallRun:true, wallX, wallZ, yaw,
      vx:-20*Math.sin(yaw), vz:-20*Math.cos(yaw)};
    const foot = actor.root.getObjectByName(side === 1 ? 'leftFoot' : 'rightFoot');
    const hip = foot.parent.parent.parent;
    const stride = [];
    for (let i=0; i<45; i++) {
      actor.animate(1/60, state);
      if (i<15) continue;
      assert.ok(hip.rotation.z*side < -.5);
      const {min,max} = bounds(actor);
      const contact = wallX>0 ? -min.x : wallX<0 ? max.x : max.z;
      assert.ok(Math.abs(contact-WALL_CONTACT)<.04, 'Dash keeps contact with the parkour wall');
      stride.push(foot.parent.parent.rotation.x);
    }
    assert.ok(Math.max(...stride)-Math.min(...stride)>1.25);
    for (let i=0; i<25; i++) actor.animate(1/60, {...state,wallRun:false,vy:8});
    assert.ok(Math.abs(hip.rotation.z)<.01 && Math.abs(hip.position.x)<.01);
    assert.equal(actor.root.rotation.y, yaw);
    actor.dispose();
  }
});

test('Dash fires two animated pixel trails from the pack only while running on a wall', () => {
  const model = createRunner(0, 'dash');
  const pack = model.root.getObjectByName('jetpack');
  assert.ok(pack?.isBone);
  const [body] = model.root.children;
  const casing = new Box3();
  const point = new Vector3();
  const packIndex = body.skeleton.bones.indexOf(pack);
  model.root.updateMatrixWorld(true);
  for (let i=0; i<body.geometry.attributes.position.count; i++) {
    if (body.geometry.attributes.skinIndex.getX(i) !== packIndex) continue;
    casing.expandByPoint(pack.worldToLocal(body.getVertexPosition(i, point)));
  }
  const size = casing.getSize(point);
  assert.ok(size.x>.5 && size.y>.2 && size.z>.2, 'solid twin engine housing on the back');
  const state = {grounded:false, wallRun:true, wallX:1, vz:-20};
  model.animate(1/60, {...state,grounded:true});
  assert.ok(!pack.getObjectByName('exhaust')?.visible);
  model.animate(1/60, state);
  const jets = pack.getObjectByName('exhaust');
  assert.ok(jets?.visible && jets.isInstancedMesh);
  const transform = new Matrix4();
  const sparks = [];
  for (let i=0; i<jets.count; i++) {
    jets.getMatrixAt(i,transform);
    sparks.push(new Vector3().setFromMatrixPosition(transform));
  }
  for (const side of [-1,1]) {
    const trail = sparks.filter(v=>v.x*side>.08);
    assert.ok(trail.some(v=>Math.abs(v.z-casing.max.z)<.2), 'jet starts at a nozzle');
    assert.ok(trail.some(v=>v.z>casing.max.z+.6), 'jet extends behind the body');
  }
  const first = jets.instanceMatrix.array.slice();
  model.animate(1/60, state);
  assert.notDeepEqual(jets.instanceMatrix.array, first);
  model.animate(1/60, {...state,wallRun:false,vy:10});
  assert.equal(jets.visible,false);
  model.animate(1/60, state);
  assert.equal(pack.getObjectByName('exhaust'),jets);
  assert.ok(jets.visible);
  model.dispose();
});

test('runners spawn with feet on the platform and matching player height', () => {
  assert.equal(new Set(runnerColors).size, 8);
  for (const [i, color] of runnerColors.entries()) {
    assert.match(color, /^#[0-9a-f]{6}$/i);
    for (const skin of ['cat', 'rabbit', 'human', 'spider', 'dash']) {
      const model = createRunner(i, skin);
      assert.ok(model.root instanceof Group);
      assert.equal(model.root.children.length, 1);
      const mesh = model.root.children[0];
      assert.ok(mesh.isSkinnedMesh && !Array.isArray(mesh.material), skin);
      const triangles = mesh.geometry.index.count / 3;
      assert.ok(triangles > 0 && triangles <= 1350, `${skin} has ${triangles} triangles`);
      const { min, max } = bounds(model);
      assert.ok(Math.abs(min.y) < 0.002, `${skin} feet at ${min.y}`);
      assert.ok(Math.abs(max.y - 1.75) < 0.01, `${skin} height ${max.y}`);
      model.dispose();
    }
  }
});

test('movement changes the pose without overwriting world position or direction', () => {
  const model = createRunner();
  const scene = new Group();
  scene.add(model.root);
  model.root.position.set(2, 3, -5);
  model.root.rotation.y = 0.42;
  const movement = { vx: 0, vz: -7, vy: 0, grounded: true };
  const poses = [];
  for (const state of [
    movement,
    { ...movement, grounded: false, vy: 8 },
    { ...movement, grounded: false, vy: -8 },
    { ...movement, vz: 0 },
    { ...movement, vz: 0, finished: true }
  ]) {
    for (let i = 0; i < 12; i++) model.animate(1 / 60, state);
    const box = bounds(model);
    assert.deepEqual(model.root.position.toArray(), [2, 3, -5]);
    assert.equal(model.root.rotation.y, 0.42);
    assert.ok(box.min.y > 2.96 && box.max.y < 5.3);
    assert.ok(!poses.some(other => other.equals(box)));
    poses.push(box);
  }
  model.dispose();
  assert.equal(scene.children.length, 0);
});

test('a second player can change pose and disconnect without recoloring or moving the first', () => {
  function wearing(model, hex) {
    const target = new Color(hex), actual = new Color();
    let found = false;
    model.root.traverseVisible(object => {
      const colors = object.geometry?.attributes.color;
      if (!colors) return;
      for (let i = 0; i < colors.count; i++) {
        if (actual.fromBufferAttribute(colors, i).getHex() === target.getHex()) {
          found = true;
          break;
        }
      }
    });
    return found;
  }
  const first = createRunner(0);
  const initial = bounds(first);
  const second = createRunner(1);
  const scene = new Group();
  scene.add(first.root, second.root);
  second.animate(0.1, { vy: 9, grounded: false });
  assert.ok(wearing(second, runnerColors[1]));
  assert.ok(!wearing(second, runnerColors[0]));
  second.dispose();
  assert.equal(first.root.parent, scene);
  assert.ok(initial.equals(bounds(first)));
  assert.ok(wearing(first, runnerColors[0]));
  assert.ok(!wearing(first, runnerColors[1]));
  first.dispose();
});
