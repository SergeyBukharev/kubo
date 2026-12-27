import * as THREE from 'three';
import { WALL_CONTACT, JET_SPEED, WALL_RUN } from './parkour.js';

// Each player slot keeps its pullover and scarf colors across skins.
const palettes = [
  ['#398a83','#ffdd98','#eb5455'], ['#477dd8','#ffe8b2','#ffab47'],
  ['#dc749a','#ffdaac','#9a4483'], ['#558c55','#fff2aa','#f3a348'],
  ['#9163c7','#ffdfad','#fc9dac'], ['#eca63e','#fff0ba','#4571b5'],
  ['#39abc4','#ffe9cb','#ff637b'], ['#d65850','#ffe1a9','#514284']
];
export const runnerColors = palettes.map(([color]) => color);
const cream='#fff0d7', rose='#ff9d95', cocoa='#42232a', gold='#ffb849';
const plum='#423078', iris='#7956c2', silk='#6dfff6';
const ember='#ff5a1e', carbon='#192036', ice='#89fcff';
const engineOffset=.196, nozzleDepth=.183;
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
  const spider = skin === 'spider';
  const head = joint(chest, 0, skin === 'rabbit' ? .446 : .466, -.012);
  const eyes = joint(head, 0, skin === 'rabbit' ? .231 : spider ? .377 : .308);
  eyes.name = 'eyes';
  const tail = skin === 'dash' ? joint(chest, -.292, .421, .248) : joint(hip, 0, .067, .2);
  tail.name = skin === 'dash' ? 'streamer' : skin === 'human' ? 'satchel' : spider ? 'abdomen' : 'tail';
  const pack = skin === 'dash' ? joint(chest, 0, .2, .37) : null;
  if (pack) pack.name = 'jetpack';
  const limbs = [-1, 1].map(s => {
    const side = s < 0 ? 'left' : 'right';
    const ear = skin === 'rabbit' ? joint(head, s * .192, .392, .016) : null;
    if (ear) ear.name = side + 'Ear';
    const shoulder = joint(chest, .343 * s, .319, spider ? -.122 : 0);
    const elbow = joint(shoulder, 0, spider ? -.216 : -.162);
    elbow.name = side + 'Paw';
    const thigh = joint(hip, s * .149);
    const shin = joint(thigh, 0, -.14);
    const foot = joint(shin, 0, -.14);
    foot.name = side + 'Foot';
    function spiderLeg(name, origin, bend, tip, direction, color) {
      const base = joint(chest, ...origin);
      const knee = joint(base, ...bend);
      knee.name = side + name;
      return {base, knee, tip, direction, color};
    }
    const legs = spider ? [
      spiderLeg('HighLeg', [.23*s,.32,.113], [.438*s,.384,.106], [.154*s,-.293,.072], 1, silk),
      spiderLeg('LowLeg', [.23*s,.105,.155], [.457*s,.087,.162], [.105*s,-.403,.126], -1, iris),
    ] : [];
    return {s, ear, shoulder, elbow, thigh, shin, foot, legs};
  });
  return {skin, bones, hip, chest, head, eyes, tail, pack, limbs};
}

// Rigid pieces use one bone per vertex. All the trim shares the same draw call.
function buildTemplate({ skin, bones, hip, chest, head, eyes, tail, pack, limbs }) {
  const [suit, trim, accent] = [{ slot: 0 }, { slot: 1 }, { slot: 2 }];
  const shade = ({ slot }, amount) => ({ slot, amount });
  const pieces = [], boneIds = [], weights = [], colors = [], tints = [];
  const origin = new THREE.Vector3();
  const pilot = skin === 'human';
  const dash = skin === 'dash';
  const rabbit = skin === 'rabbit';
  const spider = skin === 'spider';
  const fur = dash ? carbon : rabbit ? '#fffaff' : spider ? plum : cream;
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
    const sphere = new THREE.SphereGeometry(.5, size < .31 ? 4 : 6, size < .13 ? 2 : size < .4 ? 3 : 4).scale(w, h, d);
    stamp(bone, color, sphere, x, y, z, 0, ry, rz);
  }

  // Printed details have a single front face so highlights stay clear at game scale.
  function patch(bone, color, x, y, z, w, h, ry = 0, rz = 0, sides = 8) {
    const shape = new THREE.CircleGeometry(.5 / cos(PI / sides), sides, PI / sides);
    // Fan from the rim, saving two triangles on every flat detail.
    const indices = [];
    for (let j = 2; j < sides; j++) indices.push(1, j, j + 1);
    shape.setIndex(indices);
    shape.scale(w, h, 1);
    stamp(bone, color, shape, x, y, z, 0, PI + ry, rz);
  }

  // Join wide horizontal sections, tapering the last section to a single point.
  function profile(bone, color, rings, segments = 8) {
    const vertices = [], faces = [];
    let prev;
    for (const [i, [y, w, d, x = 0, z = 0]] of rings.entries()) {
      const ring = [];
      for (let j = 0; j < (w ? segments : 1); j++) {
        const a = 2 * PI * j / segments;
        ring.push(vertices.length / 3);
        vertices.push(x + sin(a) * w, y, z + cos(a) * d);
      }
      if (i) for (let j = 0; j < segments; j++) {
        const next = (j + 1) % segments;
        if (prev.length > 1) faces.push(prev[j], prev[next], ring[j] ?? ring[0]);
        if (ring.length > 1) faces.push(prev[next] ?? prev[0], ring[next], ring[j]);
      }
      prev = ring;
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    stamp(bone, color, shape, 0, 0, 0);
  }

  function cord(bone, color, points, radius, steps = points.length - 1) {
    const path = new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)));
    stamp(bone, color, new THREE.TubeGeometry(path, steps, radius, 4, false), 0, 0, 0);
  }

  function kittenHead() {
    profile(head, cream, [
      [-.029, 0, 0], [.02, .403, .315], [.133, .551, .405],
      [.32, .59, .437], [.544, .524, .38], [.691, .335, .228], [.755, 0, 0]
    ], 10);
    for (const s of [-1, 1]) {
      profile(head, cream, [
        [.403, .18, .155, .344*s], [.59, .179, .151, .373*s],
        [.833, .07, .06, .459*s], [.88, 0, 0, .459*s]
      ], 6);
      profile(head, rose, [
        [.556, 0, 0, .398*s, -.148], [.62, .093, .033, .406*s, -.133],
        [.827, 0, 0, .453*s, -.071]
      ], 4);
      patch(eyes, cocoa, s*.205, 0, -.41, .125, .143, -s*.2);
      patch(eyes, '#fff6e2', s*.205-.01, .019, -.42, .037, .037, -s*.2, 0, 4);
      patch(head, '#ff998b', s*.321, .204, -.362, .146, .067, -s*.56);
      cord(head, cocoa, [[0,.231,-.436],[.061*s,.175,-.422],[.117*s,.252,-.414]], .026);
    }
  }

  function rabbitHead() {
    profile(head, fur, [
      [-.018,0,0], [.026,.376,.279], [.15,.5,.36],
      [.284,.502,.364], [.44,.426,.305], [.557,.234,.175], [.586,0,0]
    ], 10);
    for (const {s, ear} of limbs) {
      // The near ear tips gently out while the other stands almost upright.
      const tilt = s < 0 ? -.057 : .113;
      profile(ear, fur, [
        [0,.07,.066], [.265,.126,.097,tilt*.46],
        [.431,.108,.08,tilt], [.508,0,0,tilt]
      ], 6);
      profile(ear, '#ff9cae', [
        [.117,0,0,tilt*.12,-.08], [.213,.065,.023,tilt*.32,-.084],
        [.394,.068,.028,tilt*.9,-.077], [.466,0,0,tilt,-.051]
      ], 4);
      patch(eyes, cocoa, s*.167,.012,-.347, .115,.143,-s*.2);
      patch(eyes, '#ffffff', s*.167-.01,.032,-.355, .037,.037,-s*.2,0,4);
      patch(head, '#ff9eac', s*.282,.144,-.298, .125,.067,-s*.52);
      puff(head, '#fff5f5', s*.045,.134,-.344, .147,.109,.067);
      cord(head, cocoa, [[0,.163,-.373],[s*.048,.093,-.364],[s*.103,.163,-.356]], .021);
    }
    patch(head, '#cd6478', 0,.172,-.379, .086,.061);
  }

  function pilotHead() {
    const hair = '#633128', orange = '#ff9022';
    puff(head, hair, 0,.338,.066, .966,.719,.798);
    profile(head, peach, [
      [-.012,0,0,0,-.025],[.04,.37,.267,0,-.059],
      [.158,.46,.333,0,-.06],[.315,.484,.354,0,-.06],
      [.526,.418,.301,0,-.041],[.66,0,0]
    ], 10);
    profile(head, orange, [
      [.414,.467,.412],[.453,.523,.466],[.61,.528,.466],
      [.697,.487,.431],[.832,.317,.28],[.88,0,0]
    ]);
    profile(head, navy, [[.489,.546,.488],[.616,.546,.488]]);
    profile(head, cream, [[.663,.517,.46],[.715,.487,.431]]);
    puff(head, leather, 0,.557,.482, .213,.159,.045);
    puff(head, gold, 0,.558,.506, .105,.069,.018);
    puff(head, hair, -.094,.471,-.383, .354,.128,.132,.25);
    puff(head, hair, .168,.465,-.349, .258,.115,.141,-.36);
    for (const s of [-1,1]) {
      puff(head, peach, s*.455,.236,-.016, .18,.193,.157);
      puff(head, hair, s*.411,.356,-.19, .133,.254,.217, -s*.132);
      puff(head, hair, s*.32,.12,.267, .199,.174,.181);
      puff(head, hair, s*.119,.08,.35, .271,.154,.173);
      patch(eyes, cocoa, s*.177,-.019,-.388, .108,.128,-s*.2);
      patch(eyes, '#fff9da', s*.177-.01,0,-.396, .035,.035,-s*.2,0,4);
      patch(head, '#fc8e77',s*.297,.192,-.322, .133,.061,-s*.57);
      patch(head, hair, s*.176,.38,-.38, .122,.032,-s*.2,-s*.101,4);
      const tilt = -s*.33;
      const frame = new THREE.CylinderGeometry(.5, .52, .143, 8, 1, true, PI/8);
      frame.scale(.493, 1, .362);
      stamp(head, navy, frame, s*.211,.58,-.455, -PI/2,tilt);
      patch(head, gold, s*.235,.58,-.53, .404,.289,tilt);
      patch(head, '#135376', s*.237,.58,-.537, .322,.209,tilt);
      patch(head, '#27a7c9', s*.239,.611,-.545, .299,.136,tilt);
      patch(head, '#ddfcff', s*.239-.049,.634,-.551-.017*s, .102,.048,tilt,.3,4);
    }
    puff(head, '#f89a69',0,.244,-.411, .058,.044,.043);
    cord(head, cocoa, [[-.102,.188,-.385],[-.041,.139,-.381],
      [.041,.139,-.381],[.102,.188,-.385]], .022);
  }

  function spiderHead() {
    const ink = '#221743';
    profile(head, plum, [
      [-.035,0,0],[.043,.401,.285],[.23,.562,.418],
      [.468,.605,.478],[.691,.514,.39],[.826,.317,.25],[.88,0,0]
    ], 10);
    for (const s of [-1,1]) {
      const turn = -s*.269;
      const rim = new THREE.CylinderGeometry(.5,.56,.166,8,1,false,PI/8).scale(.352,1,.382);
      stamp(eyes, ink, rim, s*.184,0,-.375, -PI/2,turn);
      patch(eyes, silk, s*.206,0,-.459, .306,.33,turn);
      patch(eyes, ink, s*.208,.009,-.47, .22,.245,turn);
      patch(eyes, '#ffffff', s*.21-.036,.067,-.477-.009*s, .093,.097,turn,0,4);
      patch(eyes, '#b29bff', s*.211+.04,-.045,-.48+.01*s, .051,.051,turn,0,4);
      puff(head, silk, s*.324,.633,-.322, .131,.125,.103);
      patch(head, rose, s*.366,.186,-.32, .139,.064,-s*.55);
      profile(head, cream, [[.091,0,0,s*.091,-.378],[.17,.036,.04,s*.081,-.401]], 4);
    }
    cord(head, '#ffbcca', [[-.118,.185,-.4],[-.047,.127,-.392],[.047,.127,-.392],[.118,.185,-.4]], .019);
    // A four-pointed silk star faces the chase camera.
    puff(head, iris, 0,.483,.433, .526,.619,.137);
    stamp(head, silk, new THREE.OctahedronGeometry(1).scale(.09,.252,.034), 0,.487,.493);
    stamp(head, silk, new THREE.OctahedronGeometry(1).scale(.192,.087,.034), 0,.487,.493);
    puff(head, '#ffffff', 0,.487,.524, .128,.166,.041);
    for (const s of [-1,1]) {
      puff(head, silk, s*.33,.488,.373, .108,.14,.102);
    }
  }

  function dashHead() {
    // The bright shell, wraparound glass and white racing stripe read at chase distance.
    profile(head, ember, [
      [-.025,0,0],[.022,.328,.29],[.156,.473,.4],[.52,.519,.437],
      [.685,.463,.386],[.821,.282,.231],[.872,.105,.091],[.874,0,0]
    ], 10);
    profile(head, carbon, [
      [.071,.334,.32,0,-.095],[.154,.482,.416,0,-.064],
      [.424,.532,.44,0,-.06],[.55,.485,.424,0,-.045]
    ], 10);
    profile(head, '#285379', [[.412,.536,.446,0,-.06],[.503,.512,.433,0,-.053]],10);
    profile(head, gold, [[.506,.51,.436,0,-.051],[.563,.51,.431,0,-.051]],10);
    const stripe = new THREE.BufferGeometry();
    const path = [[.564,-.438],[.685,-.392],[.821,-.237],[.88,-.097],
      [.88,.097],[.821,.237],[.685,.392],[.53,.44]];
    const vertices = [], triangles = [];
    for (const [y,z] of path) {
      const i = vertices.length/3;
      vertices.push(-.071,y,z,.071,y,z);
      if (i) triangles.push(i-2,i,i-1,i,i+1,i-1);
    }
    stripe.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    stripe.setIndex(triangles);
    stripe.computeVertexNormals();
    stamp(head, cream, stripe, 0,0,0);
    for (const s of [-1,1]) {
      patch(eyes, ice, s*.177,0,-.46, .098,.178,-s*.28,0,6);
      patch(head, '#3887a5', s*.293,.203,-.403, .092,.045,-s*.37,.17*s,4);
      const muff = new THREE.CylinderGeometry(.181,.182,.129,8);
      stamp(head, carbon, muff, .49*s,.351,.011,0,0,PI/2);
      patch(head, ember, .558*s,.351,.011, .283,.283,-s*PI/2);
      patch(head, trim, .562*s,.351,.011, .143,.143,-s*PI/2);
      // Raised paired chevrons on the back of the helmet.
      for (const y of [.26,.439]) {
        patch(head, cream, .116*s,y,.42, .303,.095,PI+.28*s,-.46*s,4);
      }
    }
  }

  if (dash) dashHead();
  else if (spider) spiderHead();
  else if (pilot) pilotHead();
  else if (rabbit) rabbitHead();
  else kittenHead();

  // Knitted zip-up flight jacket, with contrast piping and a tiny heart badge.
  puff(hip, pilot ? navy : fur, 0, .018, 0, .609, .295, .503);
  profile(chest, suit, [
    [-.021, 0, 0], [.019,.339,.261], [.183,.39,.303],
    [.365,.351,.275], [.478,0,0]
  ]);
  profile(chest, shade(suit,.45), [
    [-.02,.291,.24],[.01,.351,.275],[.062,.361,.28]
  ]);
  cord(chest, shade(suit,.28), [[0,-.004,-.257],[0,.124,-.291],[0,.211,-.304],[0,.353,-.276],[0,.437,-.237]], .016);
  patch(chest, gold, 0, .305, -.306, .044, .087, 0, 0, 4);
  if (dash) {
    for(const side of [-1,1]){
      patch(chest, cream, side*.146,.238,-.259,.324,.072,-side*.41,.395*side,4);
      patch(chest, gold, side*.146,.166,-.262,.324,.048,-side*.41,.395*side,4);
    }
  } else {
    patch(chest, shade(suit,.34), -.184, .202, -.26, .175, .166, .42);
    for(const s of [-1,1]) {
      patch(chest, accent, -.184+s*.019, .205, -.276-s*.009, .065, .094, .42, -.63*s, 6);
    }
  }
  profile(chest, shade(suit,.4), [[.286,.28,.245,0,.065],
    [.359,.376,.322,0,.023],[.451,.354,.289,0,.027]]);
  profile(chest, accent, [[.353,.338,.299],[.382,.38,.351],[.453,.374,.335],[.5,.26,.24]]);
  puff(chest, shade(accent,.89), -.256, .402, .233, .186, .126, .135);
  puff(chest, accent, -.338, .313, .247, .128, .295, .083, -.78);
  puff(chest, accent, -.234, .283, .292, .122, .279, .077, .19);

  if (dash) {
    stamp(pack, navy, new THREE.BoxGeometry(.57,.31,.211), 0,0,-.039);
    stamp(pack, gold, new THREE.BoxGeometry(.068,.211,.105), 0,0,.093);
    for(const s of [-1,1]){
      // Twin turbines and their recessed, luminous throats face the chase camera.
      const x=s*engineOffset;
      stamp(pack, ember, new THREE.CylinderGeometry(.164,.14,.23,8,1,true,PI/8), x,0,-.019, PI/2);
      stamp(pack, cream, new THREE.CylinderGeometry(.169,.169,.058,8,1,true,PI/8), x,0,.067, PI/2);
      stamp(pack, carbon, new THREE.CylinderGeometry(.125,.169,.082,8,1,true,PI/8), x,0,.137, PI/2);
      patch(pack, carbon, x,0,.178, .232,.232, PI);
      patch(pack, ice, x,0,nozzleDepth, .156,.156, PI);
      const length=s<0?.58:.39;
      stamp(tail, ember, new THREE.BoxGeometry(.124,.054,length), .068*s,0,length/2,0,.18*s);
      stamp(tail, gold, new THREE.BoxGeometry(.126,.056,.065), .097*s,0,length-.085,0,.18*s);
    }
  } else if (spider) {
    puff(tail, plum, 0,.163,.162, .593,.458,.503);
    puff(tail, iris, 0,.171,.328, .446,.291,.186);
    puff(tail, silk, 0,.193,.405, .151,.171,.085);
  } else if (pilot) {
    puff(tail, navy, 0,.081,.102, .518,.419,.271);
    puff(tail, leather, 0,.086,.147, .481,.36,.257);
    stamp(tail, cream, new THREE.BoxGeometry(.261,.15,.025), 0,.093,.267);
    cord(tail, leather, [[-.118,.151,.284],[0,.085,.284],[.118,.151,.284]], .018);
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
    cord(tail, cream, curl, .086);
    puff(tail, cream, .47,.329,.253, .164,.164,.164);
  }

  for(const {shoulder,elbow,thigh,shin,foot,legs} of limbs) {
    for (const {base,knee,tip,color} of legs) {
      cord(base, plum, [[0,0,0],knee.position.toArray()], .078);
      puff(knee, iris, 0,0,0, .208,.191,.201);
      cord(knee, plum, [[0,0,0],tip], .068);
      puff(knee, color, ...tip, .158,.174,.158);
    }
    puff(shoulder, suit, 0,spider ? -.114 : -.078,0, .228,spider ? .397 : .329,.258);
    puff(elbow, suit, 0,-.035,0, .224,.254,.246);
    profile(elbow, shade(suit,.59), [[-.157,.085,.093],[-.14,.113,.116],[-.107,.116,.121]], 6);
    profile(elbow, trim, [[-.107,.116,.121],[-.067,.115,.123]], 6);
    puff(elbow, spider ? silk : pilot ? peach : fur, 0,-.191,-.006, .213,.207,.219);
    puff(thigh, pilot ? navy : fur, 0,-.067,0, .213,.268,.241);
    puff(shin, pilot ? navy : fur, 0,-.048,0, .207,.255,.225);
    if (dash) {
      profile(foot, ember, [[-.098,.134,.193,0,-.043],[-.024,.135,.188,0,-.046],[.068,.108,.111]], 8);
      profile(foot, cream, [[-.124,0,0],[-.124,.132,.188,0,-.043],[-.067,.139,.201,0,-.043]], 8);
      profile(foot, gold, [[.032,.115,.146,0,-.018],[.078,.112,.115]], 6);
      continue;
    }
    puff(foot, spider ? iris : pilot ? leather : fur, 0,-.012,-.049, .249,.224,.333);
    if (pilot) {
      profile(foot, gold, [[.047,.116,.121],[.097,.119,.125]], 6);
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

// Two stepped plumes and their drifting sparks share a single unlit draw.
function makeExhaust(pack) {
  const colors=['#e4ffff',ice,'#ffd343',ember,gold,ember];
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),colors.length*2);
  mesh.name='exhaust';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,0,1),1.15);
  for(let i=0;i<mesh.count;i++)mesh.setColorAt(i,new THREE.Color(colors[i%colors.length]));
  pack.add(mesh);
  const matrix=new THREE.Matrix4();
  function fire(time,boost) {
    let index=0;
    for(const s of [-1,1]){
      const x=s*engineOffset, pulse=sin(time*39+s);
      const length=.75+.53*boost+.096*pulse;
      let z=nozzleDepth;
      for(const size of [.161,.135,.105,.074]){
        const d=length*.25;
        matrix.makeScale(size,size,d).setPosition(x,0,z+d/2);
        mesh.setMatrixAt(index++,matrix);
        z+=d;
      }
      for(const side of [-1,1]){
        const age=(time*4+.5+side*.25+s*.13)%1;
        const size=.089*(1-age);
        matrix.makeScale(size,size,size).setPosition(x+side*age*.135,age*pulse*.09,z-.27+age*.6);
        mesh.setMatrixAt(index++,matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,fire};
}

// Folded fabric panels and the two suspension straps share one draw call.
function makeGlider() {
  const vertices=[],colors=[];
  function face(a,b,c,color) {
    vertices.push(...a,...b,...c);
    const rgb=new THREE.Color(color).toArray();
    colors.push(...rgb,...rgb,...rgb);
  }
  for(const s of [-1,1]) {
    const nose=[0,2.24,-1.04], center=[0,2.33,.56];
    const tip=[2.05*s,1.89,.91], rib=[1.23*s,2.16,.55];
    const flare=[.73*s,2.19,.66], stripe=[1.65*s,2.04,.74];
    face(nose,center,flare,'#ff653b');
    face(nose,flare,rib,'#ffc23f');
    face(nose,rib,stripe,'#fff1c0');
    face(nose,stripe,tip,'#00bcbc');
    const hand=[.64*s,1.02,0], grip=[.68*s,1.02,0];
    for(const [x,y,z] of [[s*.68,2.19,-.32],rib]) {
      const a=[x,y,z],b=[x+.035*s,y,z];
      face(hand,grip,a,carbon);
      face(a,b,grip,carbon);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const wing=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  wing.name='glider';
  return wing;
}

// Keep CPU data only. Each player owns their GPU buffers and can leave independently.
const templates = new Map();
export function createRunner(colorIndex = 0, skin = 'cat') {
  const spider = skin === 'spider';
  const dash = skin === 'dash';
  if (!spider && !dash && skin !== 'human' && skin !== 'rabbit') skin = 'cat';
  const root = new THREE.Group();
  const rig = createSkeleton(skin);
  const { bones, hip, chest, head, eyes, tail, pack, limbs } = rig;
  if (!templates.has(skin)) templates.set(skin, buildTemplate(rig));
  const template = templates.get(skin);
  const geometry = template.geometry.clone();
  const palette = palettes[colorIndex] || palettes[0];
  for (const { slot, amount = 1, start, count } of template.tints) {
    const tint = new THREE.Color(palette[slot]).multiplyScalar(amount);
    for (let i = 0; i < count; i++) tint.toArray(geometry.attributes.color.array, start + i * 3);
  }
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.add(hip);
  mesh.bind(new THREE.Skeleton(bones));
  if(pack)pack.rotation.x=.224;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.41);
  mesh.castShadow = true;
  root.add(mesh);

  let clock = 0, phase = 0, speed = 0, air = 0, cheer = 0, cast = 0, hang = 0;
  let bank = 0, wing, exhaust;
  let onGround = true, leading = 1, landing = 1;

  function animate(dt, state, facing=state.yaw||0) {
    const { vx = 0, vy = 0, vz = 0, grounded = true, finished = false } = state;
    const riding = dash && state.wallRun && !grounded && !finished;
    const flying = skin==='human' && state.gliding && !grounded;
    if(flying && !wing){
      wing=makeGlider();
      root.add(wing);
    }
    if(wing)wing.visible=!!flying;
    if (dash) {
      // World normal projected onto the runner's right axis. The head stays
      // more upright than the hips so the stance remains legible through turns.
      const {wallX=0, wallZ=0, yaw=0}=state;
      const side = wallX*cos(yaw) - wallZ*sin(yaw);
      bank = damp(bank, riding ? side : 0, 21, dt);
      hip.rotation.z = -bank*PI/2;
    }
    clock += dt;
    const velocity = Math.hypot(vx, vz);
    speed = damp(speed, finished ? 0 : Math.min(1, velocity / 7), 16, dt);
    if(exhaust)exhaust.mesh.visible=!!riding;
    if (grounded) {
      if (!onGround) landing = 0;
      landing = Math.min(1, landing + dt * 4.8);
      phase += dt * (8 + speed * 9);
    } else if (riding) {
      const boost=clamp((velocity-WALL_RUN)/(JET_SPEED-WALL_RUN),0,1);
      exhaust ??= makeExhaust(pack);
      exhaust.fire(clock,boost);
      phase += dt * (10 + speed * 11 + boost * 5);
    } else if (onGround) {
      leading = cos(phase) >= 0 ? 1 : -1;
    }
    onGround = grounded;
    air = damp(air, grounded || riding ? 0 : 1, 25, dt);
    cheer = damp(cheer, finished ? 1 : 0, 11, dt);
    if (spider) {
      cast = damp(cast, state.webTarget >= 0 ? 1 : 0, 32, dt);
      // Let the feet trail the shoulders as tension shifts on a swing.
      // Apply the tilt in the runner's local frame, including on the globe.
      let roll=0, pitch=0, lift=0;
      const anchor=state.webPoint;
      if(anchor){
        const x=anchor.x-state.x, z=anchor.z-state.z, y=anchor.y-state.y-1.1;
        const distance=Math.max(.1,Math.hypot(x,y,z));
        const tension=1-clamp(((state.webLength||0)-distance)*1.4,0,1);
        const lean=grounded?0:.54*tension/distance;
        roll=-(x*cos(facing)-z*sin(facing))*lean;
        pitch=(x*sin(facing)+z*cos(facing))*lean;
        lift=clamp(y/distance,0,1);
      }
      hip.rotation.z=damp(hip.rotation.z,roll,12,dt);
      hip.rotation.x=damp(hip.rotation.x,pitch,12,dt);
      hang = damp(hang,lift,12,dt);
    }

    const impact = grounded ? sin(PI * landing) * (1 - air) : 0;
    const run = speed * (1 - impact * 0.92);
    const rise = clamp(vy * 0.112, -1, 1);
    const stride = cos(phase);
    const step = stride * stride;
    const breathe = sin(clock * 2.94);
    const celebration = sin(clock * 8.9);
    let support = 0;
    for (const { s, ear, shoulder, elbow, thigh, shin, foot, legs } of limbs) {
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
      // Project the sole or oval paw so each stride keeps a planted foot.
      const sole = dash ? .124*cos(toe) - .043*sin(toe) + .188*Math.abs(sin(toe))
        : .012 * cos(toe) - .049 * sin(toe) + Math.hypot(.112 * cos(toe), .1665 * sin(toe));
      const reach = .14 * (cos(up) + cos(up + knee)) + sole;
      support = Math.max(support, reach);
      const idle = (1 - speed) * (1 - air) * (1 - cheer);
      const tap = sin(clock * (2*PI/1.5)) * s;
      const swing = -run * (.48 + 1.06 * forward);
      shoulder.rotation.x = lerp(swing - impact * .64, lead ? -.54 : .66, air) * (1-cheer) + idle * (.23 + tap * .12);
      const wave = idle * Math.pow(.5 + .5 * tap, 2);
      shoulder.rotation.z = s * (.215 + run * .1 + impact * .49 + air * (1.03 - rise * .28)
        + cheer * (1.92 + celebration * .18) + idle * .26 + wave * .69);
      elbow.rotation.x = .25 + run * .94 * (1-air) + .22 * air + .46 * cheer + idle * (.78 + tap * .32);
      if (flying) {
        shoulder.rotation.set(0,0,s*2.31);
        elbow.rotation.x=0;
        thigh.rotation.x=-.51;
        shin.rotation.x=-.43;
        foot.rotation.x=-.13;
      } else if (dash) {
        const brace = Math.max(0,-bank*s);
        shoulder.rotation.x = lerp(shoulder.rotation.x, .51 + .21*forward, brace);
        shoulder.rotation.z = lerp(shoulder.rotation.z, s*.38, brace);
        elbow.rotation.x = lerp(elbow.rotation.x, .17, brace);
      } else if (spider) {
        shoulder.rotation.x = lerp(shoulder.rotation.x, 1.76+hang*1.28, cast);
        shoulder.rotation.z = lerp(shoulder.rotation.z - s*idle*.26, (.42+hang*.39)*s, cast);
        elbow.rotation.x = lerp(elbow.rotation.x, .14, cast);
        elbow.scale.y = 1 + cast*.68;
        for (const {direction, base, knee} of legs) {
          const scuttle = direction * (run*forward + .19*tap*idle);
          base.rotation.z = s*(.21*scuttle - .23*impact + .25*air + .36*cheer);
          base.rotation.y = s*(.46*scuttle + .19*air);
          knee.rotation.x = .49*scuttle - .56*air;
          knee.rotation.z = s*(.17*breathe + .31*cheer);
        }
      }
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
    if (dash) {
      // Turn the hip's vertical foot support onto the wall normal.
      hip.position.x = -bank*(WALL_CONTACT-support);
      chest.rotation.z += bank*.75;
      head.rotation.z += bank*.37;
      hip.position.y += Math.abs(bank)*.13;
      tail.rotation.set(.54-.51*run+.13*sin(clock*11), -.64+.16*stride*run, .27*bank);
    } else if (spider) {
      head.rotation.x-=hip.rotation.x*.32;
      head.rotation.z-=hip.rotation.z*.35;
      tail.rotation.set(.09*breathe + .15*air, .14*stride*run, .13*celebration*cheer);
    } else if (skin === 'human') {
      if(flying)chest.rotation.set(-.1,0,0);
      tail.rotation.copy(chest.rotation);
      tail.position.y = .067 + run*.021*sin(phase*2-.4);
    } else {
      tail.rotation.set(-.13 - .13*sin(clock*3.4) - .21*air, -.07 + .36*sin(clock*2.63) - .58*speed,
        .17*sin(clock*2.63) + .39*air + .06*run*stride);
    }
  }

  function webHand(out, side=1) {
    // localToWorld refreshes the moving parents even before renderer.render().
    return limbs[side].elbow.localToWorld(out.set(0, -.282, -.006));
  }

  function dispose() {
    root.removeFromParent();
    if(wing){wing.geometry.dispose();wing.material.dispose();}
    if(exhaust){
      exhaust.mesh.dispose();
      exhaust.mesh.geometry.dispose();
      exhaust.mesh.material.dispose();
    }
    mesh.skeleton.dispose();
    mesh.material.dispose();
    mesh.geometry.dispose();
  }

  animate(0, {});
  return { root, animate, webHand, dispose };
}
