import * as THREE from 'three';

// Each player slot keeps its pullover and scarf colors across all three skins.
const palettes = [
  ['#398a83','#ffdd98','#eb5455'], ['#477dd8','#ffe8b2','#ffab47'],
  ['#dc749a','#ffdaac','#9a4483'], ['#558c55','#fff2aa','#f3a348'],
  ['#9163c7','#ffdfad','#fc9dac'], ['#eca63e','#fff0ba','#4571b5'],
  ['#39abc4','#ffe9cb','#ff637b'], ['#d65850','#ffe1a9','#514284']
];
export const runnerColors = palettes.map(([color]) => color);
const cream='#fff0d7', rose='#ff9d95', cocoa='#42232a', gold='#ffb849';
const { sin, cos, PI } = Math;
const { lerp, clamp, damp } = THREE.MathUtils;

function createSkeleton(skin) {
  const bones = [];
  function joint(parent, x = 0, y = 0, z = 0) {
    const bone = new THREE.Bone();
    bone.position.set(x, y, z);
    if (parent) parent.add(bone);
    bones.push(bone);
    return bone;
  }

  const hip = joint(null, 0, .404);
  const chest = joint(hip);
  const head = joint(chest, 0, skin === 'rabbit' ? .446 : .466, -.012);
  const eyes = joint(head, 0, skin === 'rabbit' ? .231 : .308);
  eyes.name = 'eyes';
  const tail = joint(hip, 0, .067, .2);
  tail.name = skin === 'human' ? 'satchel' : 'tail';
  const limbs = [-1, 1].map(s => {
    const ear = skin === 'rabbit' ? joint(head, s * .192, .392, .016) : null;
    if (ear) ear.name = s < 0 ? 'leftEar' : 'rightEar';
    const shoulder = joint(chest, .343 * s, .319);
    const elbow = joint(shoulder, 0, -.162);
    elbow.name = s < 0 ? 'leftPaw' : 'rightPaw';
    const thigh = joint(hip, s * .149);
    const shin = joint(thigh, 0, -.14);
    const foot = joint(shin, 0, -.14);
    return {s, ear, shoulder, elbow, thigh, shin, foot};
  });
  return {skin, bones, hip, chest, head, eyes, tail, limbs};
}

// Rigid pieces use one bone per vertex. All the trim shares the same draw call.
function buildTemplate({ skin, bones, hip, chest, head, eyes, tail, limbs }) {
  const [suit, trim, accent] = [{ slot: 0 }, { slot: 1 }, { slot: 2 }];
  const shade = ({ slot }, amount) => ({ slot, amount });
  const pieces = [], boneIds = [], weights = [], colors = [], tints = [];
  const origin = new THREE.Vector3();
  const pilot = skin === 'human';
  const rabbit = skin === 'rabbit';
  const fur = rabbit ? '#fffaff' : cream;
  const navy = '#283354', leather = '#96492c', peach = '#ffbc8c';

  function stamp(bone, color, shape, x, y, z, rx = 0, ry = 0, rz = 0) {
    bone.getWorldPosition(origin);
    shape.rotateX(rx).rotateY(ry).rotateZ(rz);
    shape.translate(origin.x + x, origin.y + y, origin.z + z);
    const index = bones.indexOf(bone);
    const count = shape.attributes.position.count;
    const { r, g, b } = new THREE.Color(color.slot == null ? color : 0);
    if (color.slot != null) tints.push({ ...color, start: colors.length, count });
    for (let i = 0; i < count; i++) {
      boneIds.push(index, 0, 0, 0);
      weights.push(255, 0, 0, 0);
      colors.push(r, g, b);
    }
    pieces.push(shape);
  }

  function puff(bone, color, x, y, z, w, h, d, rz = 0, ry = 0) {
    const size = Math.max(w, h, d);
    const sphere = new THREE.SphereGeometry(.5, size < .1 ? 8 : size < .4 ? 10 : 12, size < .4 ? 6 : 8).scale(w, h, d);
    stamp(bone, color, sphere, x, y, z, 0, ry, rz);
  }

  // Horizontal sections make the cheeks broad and the ears softly pointed.
  function profile(bone, color, rings, segments = 20) {
    const vertices = [], faces = [];
    for (const [i, [y, w, d, x = 0, z = 0]] of rings.entries()) {
      for (let j = 0; j < segments; j++) {
        const a = 2 * PI * j / segments;
        vertices.push(x + sin(a) * w, y, z + cos(a) * d);
        if (!i) continue;
        const u = (i - 1) * segments + j;
        const v = (i - 1) * segments + (j + 1) % segments;
        faces.push(u, v, u + segments, v, v + segments, u + segments);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    stamp(bone, color, shape, 0, 0, 0);
  }

  function cord(bone, color, points, radius, steps = 10) {
    const path = new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)));
    stamp(bone, color, new THREE.TubeGeometry(path, steps, radius, radius < .02 ? 6 : 8, false), 0, 0, 0);
  }

  function kittenHead() {
    profile(head, cream, [
      [-.029, .015, .01], [-.023, .164, .14], [-.002, .314, .259],
      [.045, .435, .345], [.122, .532, .395], [.225, .581, .423],
      [.321, .584, .428], [.424, .561, .415], [.531, .522, .374],
      [.612, .446, .31], [.684, .34, .23], [.732, .19, .13], [.755, 0, 0]
    ], 32);
    for (const s of [-1, 1]) {
      profile(head, cream, [
        [.398, .176, .155, .344*s], [.515, .185, .154, .354*s],
        [.632, .151, .128, .38*s], [.767, .103, .085, .429*s],
        [.841, .062, .052, .452*s], [.871, .034, .032, .458*s],
        [.88, 0, 0, .459*s]
      ], 16);
      profile(head, rose, [
        [.564, .025, .016, .398*s, -.118], [.616, .078, .036, .406*s, -.104],
        [.713, .056, .033, .428*s, -.079], [.789, .031, .024, .445*s, -.059],
        [.814, 0, 0, .447*s, -.05]
      ], 12);
      puff(eyes, cocoa, s*.205, 0, -.397, .085, .096, .043, 0, -s*.24);
      puff(eyes, '#fff6e2', s*.205 - .012, .02, -.415, .017, .017, .009);
      puff(head, '#ff998b', s*.314, .214, -.358, .124, .049, .024, 0, -s*.44);
      const smile = [[0,.251,-.429],[.037*s,.223,-.432],[.072*s,.225,-.429],[.094*s,.251,-.425]];
      cord(head, cocoa, smile, .0115, 8);
      puff(head, cocoa, ...smile[3], .023, .023, .023);
    }
    puff(head, cocoa, 0, .251, -.432, .024, .024, .018);
  }

  function rabbitHead() {
    profile(head, fur, [
      [-.018,0,0], [.007,.304,.241], [.068,.43,.31], [.14,.486,.348],
      [.226,.502,.364], [.328,.479,.346], [.433,.414,.301],
      [.515,.316,.246], [.567,.187,.147], [.586,0,0]
    ], 28);
    for (const {s, ear} of limbs) {
      // The near ear tips gently out while the other stands almost upright.
      const tilt = s < 0 ? -.057 : .113;
      profile(ear, fur, [
        [0,.066,.064], [.107,.093,.082,tilt*.1], [.263,.113,.091,tilt*.46],
        [.381,.109,.086,tilt*.8], [.448,.085,.069,tilt],
        [.493,.046,.042,tilt], [.508,0,0,tilt]
      ], 16);
      profile(ear, '#ff9cae', [
        [.117,0,0,tilt*.12,-.079], [.184,.044,.024,tilt*.25,-.078],
        [.314,.061,.03,tilt*.62,-.077], [.406,.053,.027,tilt*.91,-.073],
        [.443,.033,.023,tilt,-.059], [.462,0,0,tilt,-.055]
      ], 12);
      puff(eyes, cocoa, s*.163,0,-.343, .094,.115,.051, 0,-s*.25);
      puff(eyes, '#ffffff', s*.163-.011,.022,-.365, .022,.026,.014);
      puff(head, '#ff9eac', s*.264,.156,-.293, .113,.05,.027, 0,-s*.41);
      puff(head, '#fff5f5', s*.048,.155,-.346, .134,.103,.054);
      cord(head, cocoa, [[0,.176,-.377],[s*.015,.149,-.378],[s*.055,.14,-.377],[s*.077,.155,-.373]], .009, 6);
    }
    puff(head, '#cd6478', 0,.186,-.378, .076,.054,.041);
  }

  function pilotHead() {
    const hair = '#633128', orange = '#ff9022';
    puff(head, hair, 0,.338,.066, .966,.719,.798);
    profile(head, peach, [
      [-.012,0,0,0,-.025],[.006,.27,.204,0,-.056],[.058,.388,.279,0,-.059],
      [.158,.46,.333,0,-.06],[.269,.478,.354,0,-.06],[.381,.467,.344,0,-.058],
      [.526,.418,.301,0,-.041],[.627,.28,.194],[.66,0,0]
    ], 28);
    profile(head, orange, [
      [.414,.467,.412],[.441,.511,.459],[.58,.528,.466],[.697,.487,.431],
      [.778,.407,.361],[.844,.274,.251],[.875,.151,.132],[.88,0,0]
    ], 28);
    profile(head, navy, [[.489,.528,.476],[.509,.538,.486],[.603,.54,.485],[.616,.528,.474]], 28);
    profile(head, cream, [[.675,.501,.448],[.706,.496,.438]], 28);
    puff(head, leather, 0,.557,.482, .213,.159,.045);
    puff(head, gold, 0,.558,.506, .105,.069,.018);
    puff(head, hair, -.094,.471,-.383, .354,.128,.132,.25);
    puff(head, hair, .168,.465,-.349, .258,.115,.141,-.36);
    for (const s of [-1,1]) {
      puff(head, peach, s*.455,.236,-.016, .18,.193,.157);
      puff(head, hair, s*.411,.356,-.19, .133,.254,.217, -s*.132);
      puff(head, hair, s*.32,.12,.267, .199,.174,.181);
      puff(head, hair, s*.119,.08,.35, .271,.154,.173);
      puff(eyes, cocoa, s*.177,0,-.381, .083,.11,.051,0,-s*.24);
      puff(eyes, '#fff9da', s*.177-.01,.021,-.403, .019,.021,.013);
      puff(head, '#fc8e77',s*.284,.214,-.34, .116,.05,.026,0,-s*.49);
      puff(head, hair, s*.176,.389,-.379, .113,.025,.026,-s*.101,-s*.24);
      const tilt = -s*.33;
      puff(head, navy, s*.219,.578,-.426, .474,.334,.179,0,tilt);
      puff(head, gold, s*.227,.584,-.47, .411,.283,.148,0,tilt);
      puff(head, '#135376', s*.235,.593,-.503, .353,.236,.121,0,tilt);
      puff(head, '#27a7c9', s*.239,.624,-.518, .297,.161,.107,0,tilt);
      puff(head, '#ddfcff', s*.239-.049,.652,-.563-.016*s, .088,.041,.012,.3,tilt);
    }
    puff(head, '#f89a69',0,.244,-.411, .058,.044,.043);
    cord(head, cocoa, [[-.091,.187,-.398],[-.049,.156,-.397],[0,.148,-.395],
      [.049,.156,-.397],[.091,.187,-.398]], .013, 10);
  }

  if (pilot) pilotHead();
  else if (rabbit) rabbitHead();
  else kittenHead();

  // Knitted zip-up flight jacket, with contrast piping and a tiny heart badge.
  puff(hip, pilot ? navy : fur, 0, .018, 0, .609, .295, .503);
  profile(chest, suit, [
    [-.021, 0, 0], [-.016,.266,.228], [.021,.321,.251], [.103,.37,.281],
    [.216,.381,.302], [.322,.359,.28], [.421,.313,.245], [.467,.219,.174],
    [.478,0,0]
  ]);
  profile(chest, shade(suit,.45), [
    [-.02,.278,.231],[0,.323,.26],[.04,.347,.271],[.056,.344,.266]
  ]);
  cord(chest, shade(suit,.28), [[0,-.004,-.257],[0,.124,-.291],[0,.211,-.304],[0,.353,-.276],[0,.437,-.237]], .016);
  puff(chest, gold, 0, .305, -.29, .044, .087, .033);
  puff(chest, shade(suit,.34), -.184, .202, -.253, .175, .166, .034, 0, .42);
  for(const s of [-1,1]) {
    puff(chest, accent, -.184+s*.019, .205, -.276-s*.009, .065, .094, .023, -.63*s, .42);
  }
  profile(chest, shade(suit,.4), [[.3,.268,.245,0,.065],[.34,.35,.289,0,.038],
    [.395,.369,.318,0,.023],[.451,.354,.289,0,.027]]);
  profile(chest, accent, [[.367,.264,.271],[.386,.346,.309],[.432,.361,.317],
    [.478,.347,.308],[.5,.26,.24]]);
  puff(chest, shade(accent,.89), -.256, .402, .233, .186, .126, .135);
  puff(chest, accent, -.338, .313, .247, .128, .295, .083, -.78);
  puff(chest, accent, -.234, .283, .292, .122, .279, .077, .19);

  if (pilot) {
    puff(tail, navy, 0,.081,.102, .518,.419,.271);
    puff(tail, leather, 0,.086,.147, .481,.36,.257);
    stamp(tail, cream, new THREE.BoxGeometry(.261,.15,.025), 0,.093,.267);
    cord(tail, leather, [[-.118,.151,.284],[0,.085,.284],[.118,.151,.284]], .011, 6);
  } else if (rabbit) {
    puff(tail, '#f7e7f7', 0,.006,.134, .33,.313,.243);
    for (const s of [-1,1]) {
      puff(tail, fur, s*.069,.037,.175, .191,.194,.195);
      puff(tail, fur, s*.057,-.053,.159, .15,.164,.188);
    }
    puff(tail, fur, 0,.009,.215, .232,.219,.172);
  } else {
    const curl = [[0,0,0],[.035,-.025,.133],[.142,-.03,.245],[.296,.027,.303],
      [.432,.138,.291],[.491,.267,.262],[.47,.329,.253]];
    cord(tail, cream, curl, .082, 19);
    puff(tail, cream, .47,.329,.253, .164,.164,.164);
  }

  for(const {s,shoulder,elbow,thigh,shin,foot} of limbs) {
    puff(shoulder, suit, 0,-.078,0, .228,.329,.258);
    puff(elbow, suit, 0,-.035,0, .224,.254,.246);
    profile(elbow, shade(suit,.59), [[-.152,.091,.099],[-.144,.108,.112],[-.085,.111,.118],[-.08,.105,.108]], 12);
    profile(elbow, trim, [[-.114,.112,.117],[-.093,.114,.121]], 12);
    puff(elbow, pilot ? peach : fur, 0,-.191,-.006, .213,.207,.219);
    puff(thigh, pilot ? navy : fur, 0,-.067,0, .213,.268,.241);
    puff(shin, pilot ? navy : fur, 0,-.048,0, .207,.255,.225);
    puff(foot, pilot ? leather : fur, 0,-.012,-.049, .249,.224,.333);
    if (pilot) {
      profile(foot, gold, [[.047,.116,.121],[.089,.119,.125],[.097,.102,.106]], 12);
    } else {
      puff(foot, rose, 0,-.11,-.07, .117,.026,.113);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const positions = [], normals = [], indices = [];
  for (const piece of pieces) {
    const offset = positions.length / 3;
    positions.push(...piece.attributes.position.array);
    normals.push(...piece.attributes.normal.array);
    if (piece.index) {
      for (const index of piece.index.array) indices.push(index + offset);
    } else {
      for (let i = 0; i < piece.attributes.position.count; i++) indices.push(offset + i);
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(boneIds, 4));
  geometry.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weights, 4, true));
  return { geometry, tints };
}

// Keep CPU data only. Each player owns their GPU buffers and can leave independently.
const templates = new Map();
export function createRunner(colorIndex = 0, skin = 'cat') {
  if (skin !== 'human' && skin !== 'rabbit') skin = 'cat';
  const root = new THREE.Group();
  const rig = createSkeleton(skin);
  const { bones, hip, chest, head, eyes, tail, limbs } = rig;
  if (!templates.has(skin)) templates.set(skin, buildTemplate(rig));
  const template = templates.get(skin);
  const geometry = template.geometry.clone();
  const palette = palettes[colorIndex] || palettes[0];
  for (const { slot, amount = 1, start, count } of template.tints) {
    const tint = new THREE.Color(palette[slot]).multiplyScalar(amount);
    for (let i = 0; i < count; i++) tint.toArray(geometry.attributes.color.array, start + i * 3);
  }
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.add(hip);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.41);
  mesh.castShadow = true;
  root.add(mesh);

  let clock = 0, phase = 0, speed = 0, air = 0, cheer = 0;
  let onGround = true, leading = 1, landing = 1;

  function animate(dt, state) {
    const { vx = 0, vy = 0, vz = 0, grounded = true, finished = false } = state;
    clock += dt;
    speed = damp(speed, finished ? 0 : Math.min(1, Math.hypot(vx, vz) / 7), 16, dt);
    if (grounded) {
      if (!onGround) landing = 0;
      landing = Math.min(1, landing + dt * 4.8);
      phase += dt * (8 + speed * 9);
    } else if (onGround) {
      leading = cos(phase) >= 0 ? 1 : -1;
    }
    onGround = grounded;
    air = damp(air, grounded ? 0 : 1, 25, dt);
    cheer = damp(cheer, finished ? 1 : 0, 11, dt);

    const impact = grounded ? sin(PI * landing) * (1 - air) : 0;
    const run = speed * (1 - impact * 0.92);
    const rise = clamp(vy * 0.112, -1, 1);
    const stride = cos(phase);
    const step = stride * stride;
    const breathe = sin(clock * 2.94);
    const celebration = sin(clock * 8.9);
    let support = 0;
    for (const { s, ear, shoulder, elbow, thigh, shin, foot } of limbs) {
      if (ear) {
        ear.rotation.x = speed*.32 + rise*air*.24 - impact*.43 + .09*run*sin(phase*2+s*.5);
        ear.rotation.z = s*(.05*sin(clock*3.18+s*.2) - .17*air - .16*cheer);
      }
      const forward = stride * s, lift = Math.max(0, -sin(phase) * s);
      const back = Math.max(0, -forward);
      const lead = s === leading;
      const bend = 0.74 * impact + 0.27 * cheer * Math.max(0, -celebration);
      const up = lerp(run * (0.14 + 0.78 * forward + 0.84 * lift) + bend,
        lead ? 1.16 + 0.37 * rise : -0.32 + 0.15 * rise, air);
      const knee = lerp(-run * (0.28 + 1.22 * lift + 0.4 * back) - 2 * bend,
        lead ? -1.14 : -1.24 - 0.45 * rise, air);
      const toe = lerp(run * (0.1 * forward - 0.51 * back - 0.4 * lift),
        lead ? 0.04 : -0.86, air);

      thigh.rotation.x = up;
      shin.rotation.x = knee;
      foot.rotation.x = toe - knee - up;
      // Project the oval paws onto the ground to keep a planted foot in each stride.
      const reach = .14 * (cos(up) + cos(up + knee)) + .012 * cos(toe) - .049 * sin(toe)
        + Math.hypot(.112 * cos(toe), .1665 * sin(toe));
      support = Math.max(support, reach);
      const idle = (1 - speed) * (1 - air) * (1 - cheer);
      const tap = sin(clock * (2*PI/1.5)) * s;
      const swing = -run * (.48 + 1.06 * forward);
      shoulder.rotation.x = lerp(swing - impact * .64, lead ? -.54 : .66, air) * (1-cheer) + idle * (.23 + tap * .12);
      const wave = idle * Math.pow(.5 + .5 * tap, 2);
      shoulder.rotation.z = s * (.215 + run * .1 + impact * .49 + air * (1.03 - rise * .28)
        + cheer * (1.92 + celebration * .18) + idle * .26 + wave * .69);
      elbow.rotation.x = .25 + run * .94 * (1-air) + .22 * air + .46 * cheer + idle * (.78 + tap * .32);
    }

    hip.position.y = lerp(support + run * step * .103 + cheer * Math.max(0, celebration) * .09, .404, air);
    chest.position.y = breathe * .008 * (1 - run);
    chest.rotation.x = -.2 * run - .28 * impact - .08 * air * rise;
    chest.rotation.y = .148 * stride * run * (1-air);
    chest.rotation.z = .049 * sin(phase) * run * (1-air) + .075 * cheer * celebration;
    const idle = (1-speed)*(1-air)*(1-cheer);
    head.rotation.x = -chest.rotation.x*.67 + .032*breathe - .142*air*rise + idle * .16 * (1-cos(clock*4.189));
    head.rotation.y = -chest.rotation.y*.78 + .139*sin(clock*1.34)*idle;
    head.rotation.z = -chest.rotation.z*.45 + .074*sin(clock*2.094)*idle;
    eyes.scale.y = 1 - .94 * Math.max(0,1-Math.abs(((clock+colorIndex*.43)%3.61) - 2.32)/.093);
    if (skin === 'human') {
      tail.rotation.copy(chest.rotation);
      tail.position.y = .067 + run*.021*sin(phase*2-.4);
    } else {
      tail.rotation.set(-.13 - .13*sin(clock*3.4) - .21*air, -.07 + .36*sin(clock*2.63) - .58*speed,
        .17*sin(clock*2.63) + .39*air + .06*run*stride);
    }
  }

  function dispose() {
    root.removeFromParent();
    mesh.skeleton.dispose();
    mesh.material.dispose();
    mesh.geometry.dispose();
  }

  animate(0, {});
  return { root, animate, dispose };
}
