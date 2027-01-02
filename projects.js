// Text, measured facts and live calculations for every design. Lengths in mm unless stated.
const rad = Math.PI / 180, G = 9.81;
const f = (x, n = 1) => (+x).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n });
const range = (a, b, n, fn) => Array.from({ length: n + 1 }, (_, i) => { const x = a + (b - a) * i / n; return [x, fn(x)]; });

// moist air at sea level: temperatures in °C, water in g per kg of dry air
const satW = T => { const p = .61094 * Math.exp(17.625 * T / (T + 243.04)); return 622 * p / (101.325 - p); };
const roomW = rh => { const p = rh / 100 * .61094 * Math.exp(17.625 * 25 / 268.04); return 622 * p / (101.325 - p); };
function airTakes(T, w) { // water the air can still pick up, until it is saturated and cooled by its own drying
  let a = -5, b = T; for (let i = 0; i < 40; i++) { const t = (a + b) / 2; satW(t) - w < (1.006 + .00186 * w) * (T - t) / (2501 - 2.36 * t) * 1000 ? a = t : b = t; } return Math.max(0, satW((a + b) / 2) - w);
}
// fan against an opening of A mm2: a typical 80 mm fan, 50 m3/h in free air and 25 Pa when blocked, straight line between
const fanFlow = A => { const k = .5 * 1.18 / (.6 * A * 1e-6 * 3600) ** 2, b = 25 / 50; return (-b + Math.sqrt(b * b + 100 * k)) / (2 * k); };

// ---- mechanisms -------------------------------------------------------
// O shaft, q pin and x, y slider pin as saved in each model
const CK = [{ r: 100.1, l: 400, e: -1.26, O: [-250.52, .46], q: [-151.04, 11.57], x: 248.77, y: -.8 }, { r: 50, l: 200, e: -2.85, O: [-125.04, 2.85], q: [-75.07, 4.55], x: 124.88, y: 0 }];
const crankX = (t, c = CK[0]) => c.r * Math.cos(t) + Math.sqrt(c.l * c.l - (c.r * Math.sin(t) - c.e) ** 2);
const crankV = (t, c) => (crankX(t + 1e-4, c) - crankX(t - 1e-4, c)) / 2e-4;

const FB = { A: [136.59, 147.78], B: [136.6, -152.3], r: 100, l: 400, q: 275 };
function fourbar(t) { // crank angle measured from the ground link
  const a = t - Math.PI / 2, P = [FB.A[0] + FB.r * Math.cos(a), FB.A[1] + FB.r * Math.sin(a)];
  const dx = P[0] - FB.B[0], dy = P[1] - FB.B[1], d = Math.hypot(dx, dy), k = Math.acos((FB.q ** 2 + d * d - FB.l ** 2) / (2 * FB.q * d));
  const b = Math.atan2(dy, dx) + k, C = [FB.B[0] + FB.q * Math.cos(b), FB.B[1] + FB.q * Math.sin(b)];
  let m = Math.acos((FB.l ** 2 + FB.q ** 2 - d * d) / (2 * FB.l * FB.q)) / rad; if (m > 90) m = 180 - m;
  return { a, P, C, b, mu: m };
}
const QR = { d: 36.5, r: 20, arm: 100, link: 40, H: 120.2 };
function quick(t) {
  const px = QR.r * Math.cos(t), py = QR.d + QR.r * Math.sin(t), a = Math.atan2(px, py); // lean from vertical
  const tx = QR.arm * Math.sin(a), ty = QR.arm * Math.cos(a), h = QR.H - ty, w = Math.sqrt(QR.link ** 2 - h * h);
  return { a, tx, ty, x: tx + w, g: Math.atan2(w, h) };
}
const DR = { d: 750, L: 994.2, p0: 88.28 * rad };
const doorS = p => DR.d * Math.cos(p) + Math.sqrt(DR.L ** 2 - (DR.d * Math.sin(p)) ** 2);
const doorArm = p => Math.abs(doorS(p + 1e-4) - doorS(p - 1e-4)) / 2e-4;
// cam: base circle R at the axis, nose circle r at distance c, flat round foot of half width w
const CM = { R: 49.9, r: 27.6, c: 101, w: 20.26 };
const camHull = (() => { const g = Math.acos((CM.R - CM.r) / CM.c), p = []; for (let i = 0; i <= 80; i++) { const a = -g + 2 * g * i / 80; p.push([CM.r * Math.sin(a), CM.c + CM.r * Math.cos(a)]); } for (let i = 0; i <= 160; i++) { const a = g + (2 * Math.PI - 2 * g) * i / 160; p.push([CM.R * Math.sin(a), CM.R * Math.cos(a)]); } return p; })();
function camLift(t) { // height of the foot above the cam axis and where it touches
  const s = Math.sin(t), c = Math.cos(t), q = camHull.map(([x, y]) => [x * c + y * s, y * c - x * s]); let y = -1e9, at = 0;
  q.forEach((a, i) => { const b = q[(i + 1) % q.length];
    if (Math.abs(a[0]) <= CM.w && a[1] > y) { y = a[1]; at = a[0]; }
    for (const e of [-CM.w, CM.w]) if ((a[0] - e) * (b[0] - e) < 0) { const k = (e - a[0]) / (b[0] - a[0]), h = a[1] + (b[1] - a[1]) * k; if (h > y) { y = h; at = e; } } });
  return { y, at };
}
const camIdeal = t => Math.max(CM.R, CM.c * Math.cos(t) + CM.r);
const wrap = t => Math.atan2(Math.sin(t), Math.cos(t));

// second cam: circles of 40 and 18 mm, centres 80 mm apart, under a pointed follower in a guide 12 mm long
const C2 = { R: 40, r: 18, c: 80, g: Math.acos(22 / 80), top: 250, mu: .15 };
C2.k = Math.atan2(C2.r * Math.sin(C2.g), C2.c + C2.r * Math.cos(C2.g));
function cam2(t) { // tip height above the shaft and angle between the push and the rod
  const a = Math.abs(wrap(t));
  if (a >= C2.g) return { y: C2.R, p: 0 };
  if (a >= C2.k) return { y: C2.R / Math.cos(C2.g - a), p: C2.g - a };
  const q = C2.c * Math.sin(a); return { y: C2.c * Math.cos(a) + Math.sqrt(C2.r ** 2 - q * q), p: Math.asin(q / C2.r) };
}
const cam2Arm = (y, b) => (2 * (C2.top - b - y) + b) / b; // side force on both guide edges, per unit of side push

// finger stiffness in N/mm at the pad for a 30 MPa material, from a 2D plane stress model of each profile
const FK = [41.07, 4.699, 1.537, .638];

const P = [
{ id: 'vehicle', t: 'Four-wheel sensing vehicle', d: 'Sep to Nov 2026', m: [9, 11], s: 'A driven front axle, a bearing-carried rear axle, and one bracket shape for both.',
  models: [['vehicle', 'Assembly', { az: 52, el: 24, cut: 'y', grow: .4, zoom: 1.15 }]], explode: 1,
  lead: 'A small rover with two gearmotors at the front, two free wheels at the back, and a controller, motor drivers and six sensors packed into an open frame.',
  how: ['The motor bracket and the axle bracket share one envelope, 58 x 33 x 33 mm, with the same bolt pattern. Either can sit on any corner of the chassis. The motor version holds a gearmotor. The other version replaces the motor with a stub about 10 mm in diameter.',
    'That stub carries a 6000-2RS ball bearing, 10 x 26 x 8 mm, seated in the rear hub. Wheel load goes from the hub to the outer ring, through the balls to the stub, and into the bracket walls. The bearing takes the bending of the overhung wheel, so plastic never rubs on plastic.',
    'The wheels are printed in one piece. Slanted spokes join the hub to the rim, so a hit on the tread bends the spokes instead of travelling straight to the axle.',
    'Two ultrasonic sensors and a colour sensor face one end, one ultrasonic sensor looks out of each side, and one covers the other end. Two sensors side by side can tell a wall met squarely from one met at an angle.'],
  gives: ['All four wheels point straight ahead and only the front pair is driven. To turn on the spot the rear tyres must slide sideways. Because the wheelbase (202 mm) is about as long as the track (197 mm), that takes several times the torque of climbing a gentle slope. A caster or omni wheels at the back would remove most of it.'],
  facts: [['Overall size', '217 x 306 x 154 mm'], ['Wheel', '104 mm diameter, 84 cm³'], ['Wheelbase', '202 mm'], ['Track', '197 mm'], ['Drive motors', '2 gearmotors, 140 rpm'], ['Rear bearing', '6000-2RS'], ['Bearing seat in hub', '26.1 mm bore, 8 mm deep'], ['Sensors', '5 ultrasonic, 1 colour']],
  calc: { h: 'What the front motors must deliver', in: [['m', 'Vehicle mass', 1, 5, .1, 2, 'kg'], ['a', 'Slope', 0, 25, 1, 5, '°'], ['n', 'Wheel speed', 40, 200, 5, 140, 'rpm']],
    note: 'The vehicle runs 140 rpm motors; the motor models in the CAD only reserve the space. Assumes rolling resistance of 2% of weight, half the weight on each axle, and tyre friction of 0.6 when the rear wheels slide.',
    run(p) { const r = .052, T = a => p.m * G * (Math.sin(a * rad) + .02 * Math.cos(a * rad)) / 2 * r, tt = .6 * p.m * G / 2 * 202 / 197 * r;
      return { out: [['Top speed', f(Math.PI * .104 * p.n / 60, 2) + ' m/s'], ['Torque per motor, climbing', f(T(p.a), 3) + ' N·m'], ['Torque per motor, turning on the spot', f(tt, 3) + ' N·m'], ['Tyre friction needed to climb', f(2 * (Math.tan(p.a * rad) + .02), 2)]],
        plot: { x: [0, 25, 'Slope (degrees)'], y: [0, .85, 'Torque per motor (N·m)'], lines: [{ d: range(0, 25, 25, T), n: 'Climbing', c: 1 }, { d: [[0, tt], [25, tt]], n: 'Turning on the spot' }], at: [p.a, T(p.a)] } }; } } },

{ id: 'tool', t: 'Soldering tool for a robot arm', d: 'Oct to Nov 2026', m: [10, 11], s: 'Holds an iron at 30° and pushes solder wire to its tip. Generated from code.',
  models: [['reach', 'Revision D', { az: -38, el: 13, cut: 'x', grow: .45, zoom: 1.15 }], ['tool', 'Earlier version', { az: -128, el: 26, cut: 'y', grow: .3, zoom: 1.1 }], ['tool2', 'First domed adapter', { az: -50, el: 22, cut: 'y' }]], explode: 1,
  lead: 'An end effector for R.E.A.C.H. that holds a soldering iron on a tilted axis, pushes solder wire to its tip, and carries its own control electronics.',
  how: ['The iron sits at 30° to the mounting face, between two half shells closed by four screws. A 1 mm silicone liner grips the cool handle and takes up small differences in diameter. The iron in the model is a placeholder, because the real one has not been chosen.',
    'A 10 mm toothed gear pushes the wire against a small ball bearing. The bearing rides on a slider with a spring behind it, so it rolls with the wire and gives way when the wire is slightly thick. The gap is 0.75 mm for 0.8 mm wire, and one turn of the adjusting screw moves the spring seat 0.5 mm.',
    'Soft solder buckles when pushed, so it is guided almost all the way: 290 mm of plastic tube that never bends tighter than a 29 mm radius, then a steel nozzle that stops 5 mm before the tip. The nozzle clamp slides 39 mm along two threaded rods to suit the final iron.',
    'The tool works upside down on a moving arm, so nothing depends on gravity or on threads cut in plastic. The joints use metal screws with locking nuts, and most of those nuts sit in pockets that stop them turning.',
    'Revision D was generated from CadQuery scripts in Python instead of being modelled by hand, as an experiment. Positions and clearances are numbers in the code, so changing the iron means changing a value and running the script again. The earlier version and the first adapter are in the other tabs.'],
  by: 'Made for the team project R.E.A.C.H., with the design work by Ian. The design files list it as a prototype checked in CAD, not yet tested physically.',
  gives: ['Weight is the main risk. The modelled parts come to about 372 g and the limit is 600 g, which leaves 228 g for the motor, iron, gear, electronics and wiring. A motor this size often weighs around 140 g, so the margin is thin. Screws, nuts, rods and spacers alone are about 111 g, so using fewer of them is the first saving to try.',
    'The nozzle ends only 1.4 mm above the plane that the tip touches. Tall components beside a joint could hit it, so each approach direction has to be checked.'],
  facts: [['Overall size, with iron and tube', '167 x 177 x 97 mm'], ['Modelled parts', '160, screws included'], ['Iron angle', '30° to the mounting face'], ['Handle clamp', '24 mm handle, 1 mm liner'], ['Drive gear', '10 mm outside diameter'], ['Pressure bearing', '623, 10 mm outside'], ['Solder tube', '290 mm, 1.2 mm bore'], ['Nozzle travel', '39 mm'], ['Motor plate', '3 mm aluminium'], ['Printed plastic', '203 cm³'], ['Weight without motor, iron and electronics', '372 g, calculated']],
  calc: { h: 'Solder delivered', in: [['w', 'Wire diameter', .5, 1.2, .1, .8, 'mm'], ['n', 'Gear speed', 1, 60, 1, 10, 'rpm']],
    note: 'Assumes no slip and the full 10 mm gear diameter. Teeth bite into soft wire, so real feed is slightly lower and should be calibrated. Bearing force assumes a spring of 0.5 N/mm, the middle of the range specified for Revision D, squeezed 2.5 mm with 0.8 mm wire.',
    run(p, k) { const A = Math.PI * p.w ** 2 / 4, q = n => A * Math.PI * 10 * n / 60, out = [['Wire feed', f(Math.PI * 10 * p.n / 60, 2) + ' mm/s'], ['Solder volume', f(q(p.n), 2) + ' mm³/s'], ['Wire per full motor step', f(Math.PI * 10 / 200, 3) + ' mm'], ['Volume per full motor step', f(A * Math.PI * 10 / 200, 3) + ' mm³']];
      if (!k) out.push(['Bearing force on the wire', f(.5 * (2.5 + p.w - .8), 2) + ' N']);
      return { out,
        plot: { x: [0, 60, 'Gear speed (rpm)'], y: [0, 36, 'Solder volume (mm³/s)'], lines: [{ d: [[0, 0], [60, q(60)]], n: f(p.w) + ' mm wire', c: 1 }], at: [p.n, q(p.n)] } }; } } },

{ id: 'claro', t: 'CLARO robot cell', d: 'Nov 2026', m: [11, 11], s: 'A profile frame that carries a six-axis arm, and why the table matters more than the frame.',
  models: [['claro', 'Cell', { az: -52, el: 18, cut: 'y', grow: .3, zoom: .9 }]], explode: 1,
  lead: 'A free-standing cell built from 40 x 40 mm aluminium profile, with two table levels and an xArm 6 on the upper one. It belongs to CLARO, a FrED Factory project led by Ian, in which a robot learns safety limits from the corrections its supervisor makes.',
  how: ['Four 1715 mm columns carry everything to the floor. Rails tie them together at three heights: under each table and around the top.',
    'The arm stands 165 mm from the side rail and not in the middle of the table. A load close to a support bends the table far less than the same load at mid span.',
    'A 160 x 160 mm plate sits under the arm. It turns four point loads at the bolts into one wide patch.',
    'The upper level leaves 900 mm of clear height inside the frame. That gives the arm room to work and leaves the top rails free for cameras and lights.'],
  gives: ['The table is modelled 5 mm thick. The arm hangs its load out to one side, so the table does not only sag, it tilts. That tilt is multiplied by the 700 mm reach and shows up at the tool. A rail directly under the arm base would fix it for the cost of one profile.',
    'The frame has no diagonals, so only the corner joints resist sideways sway. Corner brackets or one braced side would make it much stiffer.'],
  facts: [['Overall size', '995 x 1500 x 1715 mm'], ['Frame', '40 x 40 mm profile, 16 members'], ['Profile section', '558 mm², 8.7 cm⁴'], ['Tables', '995 x 1500 x 5 mm'], ['Upper table height', '800 mm'], ['Arm to side rail', '165 mm'], ['Base plate', '160 x 160 x 5 mm']],
  calc: { h: 'Put the arm on the table', in: [['t', 'Table thickness', 3, 25, 1, 5, 'mm'], ['m', 'Arm plus load', 5, 25, 1, 17, 'kg']],
    note: 'Treats a 400 mm wide strip of table as a beam between the side rails, 955 mm apart. The rest of the table helps, so real values are lower. The material is not recorded in the file, so steel (200 GPa) and MDF (3.5 GPa) are both shown. The arm weighs about 12 kg and carries up to 5 kg.',
    run(p) { const a = 165, b = 790, L = 955, F = p.m * G, I = t => 400 * t ** 3 / 12, d = (t, E) => F * a * a * b * b / (3 * E * I(t) * L), tip = (t, E) => F * a * b * (b - a) / (3 * E * I(t) * L) * 700, q = x => x > 50 ? 'over 50 mm' : f(x, 2) + ' mm';
      return { out: [['Sag under the arm, steel', q(d(p.t, 2e5))], ['Error at full reach, steel', q(tip(p.t, 2e5))], ['Sag under the arm, MDF', q(d(p.t, 3500))], ['Error at full reach, MDF', q(tip(p.t, 3500))]],
        plot: { x: [3, 25, 'Table thickness (mm)'], y: [0, 20, 'Error at full reach (mm)'], lines: [{ d: range(3, 25, 88, t => tip(t, 2e5)), n: 'Steel', c: 1 }, { d: range(3, 25, 176, t => tip(t, 3500)).filter(q => q[1] < 24), n: 'MDF' }], v: p.t } }; } } },

{ id: 'dehydrator', t: 'Dehydrator', d: '', m: [99, 99], s: 'A drying box with a fan, two lift-out shelves and an air inlet that turns out to be the bottleneck.',
  models: [['dehydrator', 'Full box', { az: 32, el: 24, cut: 'y' }]],
  lead: 'A 180 mm square box that dries whatever lies on two slatted shelves by moving air across them. A fan fills one wall and a slotted inlet faces it from the other side.',
  how: ['Drying needs air that keeps moving. Still air next to something wet fills up with water vapour and stops taking more. The fan replaces that air all the time.',
    'The fan and the inlet sit on opposite walls, both level with the shelves. Air from the inlet has to cross the whole 130 mm chamber to reach the fan.',
    'About 42% of each shelf is open slots, so air also reaches the underside of what is drying.',
    'Both shelves lift out without tools. They rest on small ledges, and the lower shelf has notches in its edges that let it pass the upper ledges on its way down.',
    'The lid has a 10 mm peg at each corner that drops into a hole in the case, so it cannot slide off.'],
  gives: ['The inlet is too small. Its eight slots add up to 352 mm², only 7% of the 80 mm fan opening. Most of the fan\'s effort goes into pulling air through those slots.',
    'Air can also skip the shelves. The cable slot (294 mm²) and the hole in the lid (about 200 mm² over the chamber) are together larger than the inlet, and both are closer to the fan. They should be sealed around the cable once it is in place.',
    'The CAD shows no heater. At room temperature the air can carry away little water, as the calculation shows.',
    'All four walls are 25 mm thick, but only the fan wall needs that depth. As drawn, the case is almost 2 litres of material around a 2.3 litre chamber.',
    'The fan is 80.0 mm wide and so is its pocket. A printed pocket needs a few tenths of a millimetre of clearance or the fan will not go in.'],
  facts: [['Overall size', '186 x 180 x 168 mm'], ['Chamber', '130 x 130 x 135 mm, 2.3 litres'], ['Shelves', '2, 129.5 mm square, 4 mm thick'], ['Shelf spacing', '45 mm'], ['Shelf open area', '41% and 43%'], ['Fan', '80 x 80 x 25 mm'], ['Inlet open area', '352 mm² in 8 slots'], ['Case volume', '1,974 cm³']],
  calc: { h: 'Dry something', in: [['A', 'Inlet open area', 100, 4000, 10, 350, 'mm²'], ['T', 'Air temperature inside', 25, 70, 1, 25, '°C'], ['H', 'Room humidity', 20, 90, 5, 50, '%']],
    note: 'The most this air could carry if it left completely saturated. Real drying is slower, because water first has to reach the surface. The room is at 25 °C. The fan is not specified in the CAD, so a typical 80 mm fan is assumed: 50 m³/h in free air, 25 Pa when blocked. Leaks through the cable slot and lid are left out.',
    run(p) { const w = roomW(p.H), q = fanFlow(p.A), kg = A => fanFlow(A) * 1.18, g = (A, T) => kg(A) * airTakes(T, w);
      const top = Math.max(20, Math.ceil(g(4000, p.T) / 50) * 50);
      return { out: [['Airflow', f(q, 1) + ' m³/h'], ['Water carried away, at most', f(g(p.A, p.T), 0) + ' g/h'], ['Heater power needed', f(kg(p.A) / 3600 * 1006 * (p.T - 25), 0) + ' W'], ['Share of the fan\'s free flow', f(q / 50 * 100, 0) + '%']],
        plot: { x: [0, 4000, 'Inlet open area (mm²)'], y: [0, top, 'Water, at most (g/h)'], lines: [{ d: range(100, 4000, 80, A => g(A, p.T)), n: p.T > 25 ? f(p.T, 0) + ' °C' : 'No heater', c: 1 }, ...(p.T > 35 ? [{ d: range(100, 4000, 80, A => g(A, 25)), n: 'No heater' }] : [])], at: [p.A, g(p.A, p.T)] } }; } } },

{ id: 'tips', t: 'Self-centring gripper tips', d: 'Jul 2026', m: [7, 7], s: 'A tapered nose that finds its own way into a pocket. Fifteen male versions in under a week.',
  models: [['tips', 'Version 14 with pocket 3', { az: -114, el: 30, cut: 'y' }], ['tips1', 'Version 1 pair', { az: -114, el: 30, cut: 'y' }]],
  lead: 'A male and a female fingertip that screw onto a two-finger gripper. As the gripper closes, the nose slides along its own taper until the two tips line up.',
  how: ['Closing force pushes straight ahead, but the contact face is tilted. The face turns part of that push into a sideways force that drags the nose toward the centre. At 45° this works for any friction below 1, so plastic on plastic slides home without sticking.',
    'The taper also sets how much misalignment is forgiven. The first nose shrinks from 12.5 mm to 1 mm, so it can be caught up to about 5 mm off centre by the first pocket.',
    'The big change over the series is height. A 12.5 mm square nose centres well but can still twist in its pocket. Version 14 is 24.5 mm tall. For a given clearance, a longer contact allows less twist, roughly half as much here.',
    'Both tips keep the same two screw positions, 12 mm apart, so any pair can be swapped on the gripper without changing anything else.'],
  gives: ['The first pair cannot close fully. The nose is wider than the mouth of the pocket, so it seats on the taper with the plates about 6 mm apart. That centres well but puts all the force on four faces under 3 mm wide. The later pocket is 0.26 mm wider than the nose, so it closes fully, and that clearance becomes the final position error.'],
  facts: [['Nose, version 1', '12.5 x 12.5 mm, 45° faces'], ['Nose, version 14', '24.5 x 12.5 mm'], ['Pocket, version 3', '25.3 x 12.8 mm'], ['Clearance, final pair', '0.26 mm and 0.76 mm'], ['Screw spacing', '12 mm'], ['Volume, version 1', '3.27 cm³'], ['Volume, version 14', '4.93 cm³']],
  bars: { h: 'Volume of each male version (cm³)', d: [['1', 3.273], ['2', 3.273], ['3', 5.357], ['4', 5.027], ['5', 4.743], ['6', 4.894], ['7', 5.176], ['8', 5.187], ['9', 5.188], ['10', 5.069], ['11', 5.08], ['11.5', 4.872], ['12', 5.286], ['13', 4.958], ['14', 4.927]] },
  calc: { h: 'Close the gripper', in: [['g', 'Gap between plates', 0, 20, .2, 12, 'mm'], ['e', 'Starting misalignment', 0, 6, .1, 3, 'mm'], ['u', 'Friction', .1, .9, .05, .3, '']],
    note: 'Rigid parts with 45° faces. Friction between printed plastics is commonly 0.2 to 0.4. Move the gap to see the offset disappear.',
    run(p, k) { const v1 = k === 1, tip = v1 ? 11.2 : 6.1, mouth = v1 ? 5.8 : 12.63, nose = v1 ? .5 : 7.5, full = v1 ? 6.25 : 12.25, stop = v1 ? 5.9 : 0, hit = mouth - nose, miss = p.e > hit, g = Math.max(p.g, miss ? tip : stop);
      const free = q => { const d = tip - q; return d <= 0 ? 99 : Math.max(0, mouth - Math.min(full, nose + d)); }, off = q => miss ? p.e : Math.min(p.e, free(Math.max(q, stop)));
      return { out: [['Offset now', f(off(g), 2) + ' mm'], ['Largest offset it can catch', f(hit, 1) + ' mm'], ['Sideways force per newton of closing', f((1 - p.u) / (1 + p.u), 2) + ' N'], ['Plates stop at', miss ? 'nose hits the rim' : f(stop, 1) + ' mm']],
        plot: { x: [20, 0, 'Gap between plates (mm)'], y: [0, 6, 'Offset (mm)'], lines: [{ d: range(20, 0, 100, off), n: 'Offset', c: 1 }], at: [g, off(g)] },
        act: s => { const n = v1 ? 'Male tip, version 1' : 'Male tip, version 14'; s.pose([[n, 0, 0, 0, -g, off(g)]]); } }; } } },

{ id: 'cell', t: 'Digital twin cell', d: 'Feb to Aug 2026', m: [2, 8], s: 'Three benches and three robot arms laid out as one line. Teamwork.',
  models: [['cell', 'Full cell', { az: -64, el: 24, cut: 'y', zoom: 1.25 }]],
  lead: 'A full-size model of a robot work cell, used to plan where arms, people and storage go before anything is bolted down.',
  how: ['The cell is 5.5 m long. Two operator stations with screens sit either side of a robot station, and each bench has a drawer unit below it.',
    'An arm can only help its neighbour where their reaches overlap. The left and middle arms stand 624 mm apart with 440 mm of reach each, so they share a strip 256 mm wide at its widest. That strip is where a part can be handed over, and also where the arms can collide.',
    'The arms bolt to a frame of 20 x 20 mm aluminium profile laid on the bench, not to the bench top. The frame spreads each arm\'s tipping load along the rails, and the slots let an arm slide sideways to change the overlap.',
    'The forearm rest, camera holders and screwdriver block shown elsewhere on this site were made for this cell.'],
  gives: ['The middle and right arms face opposite ways across a bench joint. If the benches settle or are pushed, the distance between those two arms changes and a taught handover drifts. Joining both arms to one continuous rail would remove that.'],
  by: 'This cell was teamwork. The CAD is by Ian.',
  facts: [['Overall size', '5.50 x 0.78 x 2.17 m'], ['Benches', '3, each 1.83 m wide'], ['Arms', '3 UFACTORY Lite 6'], ['Arm spacing', '624 mm, then 710 mm'], ['Mounting frame', '20 x 20 mm profile, 1700 mm rails'], ['Drawer units', '3, on casters']],
  calc: { h: 'Space two arms', in: [['d', 'Distance between arms', 300, 900, 1, 624, 'mm']],
    note: 'Reach of 440 mm is the published figure for the Lite 6. Both arms are treated as full circles at bench height. Moving the slider moves the middle arm in the model.',
    run(p) { const R = 440, L = d => d >= 2 * R ? 0 : (2 * R * R * Math.acos(d / 2 / R) - d / 2 * Math.sqrt(4 * R * R - d * d)) / (Math.PI * R * R) * 100;
      return { out: [['Widest shared strip', f(Math.max(0, 2 * R - p.d), 0) + ' mm'], ['Share of one arm\'s reach', f(L(p.d), 0) + '%'], ['Total span covered', f(p.d + 2 * R, 0) + ' mm']],
        plot: { x: [300, 900, 'Distance between arms (mm)'], y: [0, 70, 'Shared reach (%)'], lines: [{ d: range(300, 900, 80, L), n: 'Shared reach', c: 1 }], at: [p.d, L(p.d)] },
        act: s => s.pose([['Lite 6 arm, middle (bought)', 0, 0, 0, p.d - 624, 0]]) }; } } },

{ id: 'ring', t: 'Camera ring for a gripper', d: 'Jul 2026', m: [7, 7], s: 'A camera mount that wraps a commercial gripper without changing it.',
  models: [['ring', 'Version 1 on the gripper', { az: 140, el: 20, cut: 'z', grow: .4 }], ['ring4', 'Version 4 with housing', { az: 30, el: 22, cut: 'z' }]], explode: 1,
  lead: 'A curved band that hugs a UFACTORY gripper body and carries a camera, without drilling or changing the gripper.',
  how: ['Two lugs, 63 mm apart, line up with the mounting ears on the gripper body. The band follows the round body between them. The camera then moves with the fingers, so the view of the grip never changes.',
    'The camera hangs about 64 mm out from the line of the lugs, so its weight tries to tip the ring. The screws resist it as a pull on one side of each lug and a push on the other.',
    'A closed curve resists this better than two straight arms, because the band is loaded partly along its length. The curved shape also keeps clear of the moving jaws.',
    'Version 1 only had a tab with one hole. By version 4 the tab had become a shell that surrounds the camera, for 14% more material (24.7 to 28.2 cm³).'],
  gives: ['Two lugs resist tipping only through the width of their small pads. The band is stiff around the gripper and more flexible along it, so quick arm moves would show up as a nodding camera. A third support opposite the lugs would stop this.'],
  facts: [['Lug holes', '6.4 mm, 63 mm apart'], ['Lug line to camera', 'about 64 mm'], ['Volume, version 1', '24.7 cm³'], ['Volume, version 2', '26.0 cm³'], ['Volume, version 3', '25.8 cm³'], ['Volume, version 4', '28.2 cm³']],
  calc: { h: 'Load on the lugs', in: [['m', 'Camera mass', 20, 200, 5, 60, 'g'], ['a', 'Arm acceleration', 0, 10, .5, 2, 'm/s²']],
    note: 'Worst case, with acceleration in line with gravity. Pad width at each lug taken as 10 mm.',
    run(p) { const M = m => m / 1000 * (G + p.a) * 64;
      return { out: [['Camera force', f(p.m / 1000 * (G + p.a), 2) + ' N'], ['Tipping moment', f(M(p.m), 0) + ' N·mm'], ['Extra pull per screw', f(M(p.m) / 2 / 5, 1) + ' N']],
        plot: { x: [0, 200, 'Camera mass (g)'], y: [0, 260, 'Tipping moment (N·mm)'], lines: [{ d: range(0, 200, 4, M), n: 'At ' + f(p.a) + ' m/s²', c: 1 }], at: [p.m, M(p.m)] } }; } } },

{ id: 'fingers', t: 'Gripper with flexible fingers', d: 'Jul 2026', m: [7, 7], s: 'One envelope, four profiles, and a 64 to 1 spread in stiffness from shape alone.',
  models: [['fingers', 'Four profiles', { az: -62, el: 14, cut: 'y' }], ['fingers3', 'On the gripper', { az: -50, el: 16, cut: 'y', grow: .45 }]], explode: 2,
  lead: 'A motorised two-finger gripper and a family of fingers that fit it. The fingers share one base and one outer size. Only the side profile changes, which shows how much of a finger\'s softness comes from geometry.',
  how: ['A flat stepper motor turns one 24 mm gear that sits between two racks. The racks run in opposite directions, so both fingers always move by the same amount and the grip stays centred.',
    'The electronics travel with the gripper. A round board, 70 mm across, sits behind the motor and carries an Arduino Nano, a TMC2209 stepper driver, an LM2596 voltage regulator and a relay. The picture at the top shows it with the housing drawn back.',
    'A soft finger spreads its grip. When the pad gives way, the contact patch grows, pressure falls, and the object is held by a wider area instead of one hard line.',
    'The solid blank is the reference. The rib-back finger keeps a straight front wall and supports it with a curved rib that thickens toward the base, where bending is greatest.',
    'The curved shell has two thin walls that meet at the tip, a slender triangle. Pushed at the pad, one wall is stretched and the other squeezed, which makes the pair far stiffer than two separate walls.',
    'The kinked finger has two parallel walls and no diagonal between them. The walls can slide past each other like a parallelogram. It uses more material than the curved shell (13.6 against 8.7 cm³) and is still about 2.4 times softer. Where the material sits matters more than how much there is.'],
  gives: ['The slender walls carry the highest strain where they meet the base. A larger radius there would extend life without changing stiffness much. Printing the profile flat on the bed keeps the layers in the bending plane, which avoids splitting between layers.'],
  facts: [['Shared envelope', '28.5 x 29 x 55.9 mm'], ['Solid blank', '37.2 cm³'], ['Rib back', '11.4 cm³'], ['Curved shell', '8.7 cm³'], ['Kinked twin wall', '13.6 cm³'], ['Fitted on gripper V3', 'Rib back']],
  calc: { h: 'Push on the pads', in: [['F', 'Force on each pad', 0, 6, .1, 2, 'N'], ['E', 'Material stiffness', 10, 100, 5, 30, 'MPa']],
    note: 'From a 2D finite element model of each measured profile, 23 mm deep, base fixed, force spread over 14 mm near the tip. The 3D view shows the calculated shape at true scale. Small-deflection theory, so treat results above about 5 mm as a trend. The material is not recorded in the files; 30 MPa is typical of a flexible TPU filament.',
    run(p) { const d = i => p.F / (FK[i] * p.E / 30), n = ['Solid blank', 'Rib back', 'Curved shell', 'Kinked twin wall'];
      return { out: n.map((q, i) => [q, f(d(i), 2) + ' mm']),
        plot: { x: [0, 6, 'Force (N)'], y: [0, 10, 'Pad deflection (mm)'], lines: n.map((q, i) => ({ d: [[0, 0], [6, 6 / (FK[i] * p.E / 30)]], n: q, c: i === 1 })), v: p.F },
        act: (s, k) => { if (k === 0) s.bend(() => p.F * 30 / p.E); } }; } } },

{ id: 'tower', t: 'Lattice column study', d: 'Mar 2026', m: [3, 3], s: 'How much stiffness is lost when the core of a column becomes a lattice.',
  models: [['tower', 'Three columns', { az: -60, el: 18, cut: 'y' }]], cutHint: 1,
  lead: 'Three short columns with the same outside. One is solid, and two replace the core with a lattice of sloped walls, in two sizes. Use the See inside slider to look at the core.',
  how: ['In compression, load runs from plate to plate through whatever material is in the way. Stress peaks at the thinnest horizontal slice, not at the average one.',
    'Slicing the models shows the cost. The thinnest slice falls from 645 mm² in the solid to 321 mm² and 247 mm² in the lattices, so peak stress roughly doubles and then reaches 2.6 times the solid value at the same load.',
    'The lattice saves 34% and 44% of the material. Its stiffness falls faster, to at most 57% and 46%. Gram for gram, a solid is stiffer in pure compression.',
    'A lattice earns its place where bending or buckling matters, where parts must absorb energy, or where print time counts. This column is short and wide, so it would crush long before it buckles.'],
  gives: ['The lattice cells meet at sharp points, which concentrate stress. Small fillets at the joints would raise the strength for very little mass.'],
  facts: [['Outside size', '25.4 x 37.4 x 58.8 mm'], ['Solid', '40.4 cm³'], ['Lattice labelled 1', '26.5 cm³ (66%)'], ['Lattice labelled 0.5', '22.7 cm³ (56%)'], ['Thinnest slice', '645, 321 and 247 mm²']],
  bars: { h: 'Stiffness kept, compared with solid (%, upper bound)', d: [['Solid', 100], ['Lattice 1', 56.7], ['Lattice 0.5', 45.7]] },
  calc: { h: 'Squeeze the columns', in: [['F', 'Compressive load', 0, 20, .5, 5, 'kN']],
    note: 'Average stress on the thinnest slice, measured from 119 cuts through each model. The dashed line is a typical 50 MPa yield for PLA, an assumption. Local peaks at the joints will be higher.',
    run(p) { const A = [645.2, 320.5, 247.2], n = ['Solid', 'Lattice 1', 'Lattice 0.5'];
      return { out: n.map((q, i) => [q, f(p.F * 1000 / A[i], 1) + ' MPa']), plot: { x: [0, 20, 'Load (kN)'], y: [0, 85, 'Stress on thinnest slice (MPa)'], lines: [...n.map((q, i) => ({ d: [[0, 0], [20, 20000 / A[i]]], n: q, c: i === 2 })), { d: [[0, 50], [20, 50]], n: '', dash: 1 }], v: p.F } }; } } },

{ id: 'beam', t: 'I-beam', d: 'Mar 2026', m: [3, 3], s: 'Why the material goes to the edges.',
  models: [['beam', 'Beam', { az: -28, el: 20, cut: 'X', zoom: 1.25 }]],
  lead: 'A 3 m beam, 200 mm deep, with a dimensioned drawing. The section shows the first rule of bending: material far from the middle does the work.',
  how: ['Bending squeezes the top of a beam and stretches the bottom. At mid height the stress is zero. Stiffness grows with the square of distance from that line, so the flanges carry most of the load.',
    'With the same 114 cm² of steel in a square bar, the beam would be 5.5 times more flexible.',
    'The bolt holes sit 35 mm above and below the middle. Bending stress there is about a third of the peak, so the holes cost very little strength.',
    'Ten millimetre radii where web meets flange spread the shear that passes between them, and match how rolled sections are made.'],
  gives: ['The web is as thick as the flanges, 30 mm, and does little of the bending. Thinning it to 10 mm would remove about 25% of the steel for about 8% less stiffness. Shear and local buckling would then need a check.'],
  facts: [['Length', '3000 mm'], ['Depth and width', '200 x 120 mm'], ['Flange and web', '30 mm each'], ['Section area', '114 cm²'], ['Second moment of area', '5940 cm⁴'], ['Bolt centres', '2930 mm'], ['Mass in steel', '268 kg']],
  calc: { h: 'Load the middle of the beam', in: [['P', 'Load at mid span', 0, 200, 5, 50, 'kN']],
    note: 'Simply supported at the bolt lines, structural steel at 200 GPa, own weight not included.',
    run(p) { const L = 2930, E = 2e5, I = 5.94e7, d = (P, i) => P * 1000 * L ** 3 / 48 / E / i, sq = 114 ** 2 * 1e4 / 12;
      return { out: [['Sag, this beam', f(d(p.P, I), 2) + ' mm'], ['Sag, square bar of equal weight', f(d(p.P, sq), 2) + ' mm'], ['Peak bending stress', f(p.P * 1000 * L / 4 * 100 / I, 0) + ' MPa'], ['Stress at the bolt holes\' height', f(p.P * 1000 * L / 4 * 35 / I, 0) + ' MPa']],
        plot: { x: [0, 200, 'Load (kN)'], y: [0, 50, 'Sag at mid span (mm)'], lines: [{ d: [[0, 0], [200, d(200, I)]], n: 'I-beam', c: 1 }, { d: [[0, 0], [200, d(200, sq)]], n: 'Square bar' }], at: [p.P, d(p.P, I)] } }; } } },

{ id: 'quick', t: 'Quick-return mechanism', d: 'Mar 2026', m: [3, 3], s: 'Steady rotation in, slow push and fast return out.',
  models: [['quick', 'Mechanism', { az: -90, el: 58, cut: 'y', zoom: 1.1 }]], drive: 't',
  lead: 'A crank pin slides in a slotted arm that swings about a lower pivot. The slider moves slowly one way and returns quickly, as in a shaping machine.',
  how: ['The arm reaches its end positions when the crank is at a right angle to it. Those two crank positions are not opposite each other, so one stroke takes more of the turn than the other.',
    'With a 20 mm crank and pivots 36.5 mm apart, the arm takes 246° of the turn one way and 114° back, a ratio of 2.2. The short, steep link changes the end points, so the slider itself sees 223° and 137°, a ratio of 1.6.',
    'The speed difference comes from leverage. When the pin is far from the lower pivot it moves the arm slowly and with more force. When it passes close to the pivot it moves the arm fast with less force.'],
  gives: ['The pin both slides and presses on the slot wall, on a line contact, so that is where wear starts. A small block around the pin would turn the line into a flat face.', 'The slider link stands at up to 66° to the rail, so a good part of the force presses the slider sideways, and the time ratio drops from 2.2 to 1.6. A longer, flatter link would ease both.'],
  facts: [['Crank radius', '20 mm'], ['Slotted arm', '100 mm between centres'], ['Slider link', '40 mm between centres'], ['Rail length', '140 mm'], ['Pivot spacing', '36.5 mm, from the motion recording'], ['Stroke', '110 mm']],
  calc: { h: 'Turn the crank', in: [['t', 'Crank angle', 0, 360, 1, 60, '°'], ['n', 'Crank speed', 5, 120, 5, 30, 'rpm']],
    note: 'Part sizes are measured. The pivot spacing and rail height were read from a screen recording of the working assembly, to within about 1 mm.',
    run(p) { const w = p.n * Math.PI / 30, v = t => (quick(t * rad + 1e-4).x - quick(t * rad - 1e-4).x) / 2e-4 * w, q = quick(p.t * rad);
      return { out: [['Slider position', f(q.x, 1) + ' mm'], ['Slider speed', f(Math.abs(v(p.t)), 0) + ' mm/s'], ['Slow to fast stroke time, slider', '1.6 to 1'], ['Arm lean', f(Math.abs(q.a / rad), 1) + '°']],
        plot: { x: [0, 360, 'Crank angle (degrees)'], y: [-50, 90, 'Slider position (mm)'], lines: [{ d: range(0, 360, 120, t => quick(t * rad).x), n: 'Position', c: 1 }], at: [p.t, q.x] },
        act: s => { const t = p.t * rad, o = [-15, -60]; s.pose([['Crank disc', -15, -23.5, t, -15, -23.5], ['Slotted arm', ...o, -q.a, ...o], ['Link', ...o, -q.g, o[0] + q.tx, o[1] + q.ty], ['Slider', ...o, 0, o[0] + q.x, 60.2]]); } }; } } },

{ id: 'fourbar', t: 'Four-bar linkage', d: 'Mar 2026', m: [3, 3], s: 'A full turn in, a swing out, and one weak angle to watch.',
  models: [['fourbar', 'Linkage', { az: -180, el: 62, cut: 'y', zoom: .94 }]], drive: 't',
  lead: 'Four flat bars with pin holes. The shortest bar turns all the way round and the opposite bar rocks back and forth.',
  how: ['Whether a bar can make a full turn depends only on lengths. Shortest plus longest must not exceed the other two together. Here 100 + 400 = 500, and 300 + 275 = 575, so the short bar turns freely with 75 mm to spare.',
    'Fixing the 300 mm bar, next to the crank, gives a crank and rocker. Fixing the crank instead would let both neighbours spin.',
    'The coupler pushes the rocker well only when the two are close to a right angle. That angle is the transmission angle. As it shrinks, more of the push goes into the pins and less into motion.'],
  gives: ['The transmission angle drops to about 27° once per turn. A common design guide is to stay above 40°. Shortening the coupler from 400 to 250 mm would lift the lowest value to 44° and still allow a full turn.', 'One file is named 500, but the bar measures 400 mm between holes. At 500 mm the short bar would jam: 600 is more than 575.'],
  facts: [['Crank', '100 mm'], ['Coupler', '400 mm'], ['Rocker', '275 mm'], ['Ground link', '300 mm'], ['Bar section', '50 x 10 mm'], ['Pin holes', '25 mm']],
  calc: { h: 'Turn the crank', in: [['t', 'Crank angle', 0, 360, 1, 70, '°']],
    note: 'All lengths are measured between hole centres. Crank angle is measured from the ground link.',
    run(p) { const q = fourbar(p.t * rad), all = range(0, 360, 180, t => fourbar(t * rad).b / rad), mn = Math.min(...all.map(a => a[1])), mx = Math.max(...all.map(a => a[1]));
      return { out: [['Transmission angle', f(q.mu, 0) + '°'], ['Rocker position in its swing', f(q.b / rad - mn, 1) + '°'], ['Total rocker swing', f(mx - mn, 0) + '°'], ['Useful share of the push', f(Math.sin(q.mu * rad) * 100, 0) + '%']],
        plot: { x: [0, 360, 'Crank angle (degrees)'], y: [0, 90, 'Transmission angle (degrees)'], lines: [{ d: range(0, 360, 180, t => fourbar(t * rad).mu), n: 'Transmission angle', c: 1 }, { d: [[0, 40], [360, 40]], n: '40° guide', dash: 1 }], at: [p.t, q.mu] },
        act: s => { const a0 = Math.atan2(182.97 - FB.A[1], 42.98 - FB.A[0]), b0 = Math.atan2(-173.9 - FB.B[1], -137.6 - FB.B[0]), c0 = Math.atan2(-173.9 - 182.97, -137.6 - 42.98);
          s.pose([['Crank', ...FB.A, q.a - a0, ...FB.A], ['Rocker', ...FB.B, q.b - b0, ...FB.B], ['Coupler', 42.98, 182.97, Math.atan2(q.C[1] - q.P[1], q.C[0] - q.P[0]) - c0, ...q.P]]); } }; } } },

{ id: 'cam2', t: 'Cam with guided follower', d: 'Mar 2026', m: [3, 3], s: 'A second cam that can turn all the way round, and the guide that would jam it.',
  models: [['cam2', 'Cam, follower and bracket', { az: 112, el: 12, cut: 'Y', zoom: 1.2 }]], drive: 't',
  lead: 'A plate cam that pushes a pointed rod through a hole in its own bracket. It follows the first cam on this site and adds what that one was missing: a guide for the rod and room for a full turn.',
  how: ['The cam is two circles joined by straight flanks. The large circle has a 40 mm radius around the shaft and the nose has an 18 mm radius, 80 mm out. The difference in reach, 98 against 40 mm, gives 58 mm of lift.',
    'The rod rests for 212° of each turn, while the large circle passes under it. All the lift and return happen in the other 148°.',
    'A pointed tip follows the outline exactly, so the lift is the shape of the cam and nothing is lost at the edge of a foot, as happened on the first cam.',
    'The cam can only push at a right angle to its own surface. On the straight flank that push leans up to 62° away from the rod. The part that leans sideways does not lift anything. The guide has to hold it.'],
  gives: ['The guide is 12 mm long and sits 140 to 200 mm above the point of contact. Side push at the tip acts on it like a long lever, and the friction at the two edges of the hole grows faster than the lift. With ordinary dry friction the rod would jam as soon as the push leans more than 11 to 15°, depending on the cam position, so this cam would not lift the rod in practice.',
    'Extending the guide down toward the cam to about 75 mm would stop the jamming, and the guide length slider shows it. A larger nose or a wider base circle would also lower the push angle. The usual design limit is about 30°.',
    'The tip is a sharp point, so all the force lands on a tiny spot and wears both parts. A small roller would solve that.',
    'The cam hangs on a 6 mm boss in a hole of the same 24 mm diameter, and the rod and its hole are both 20 mm. Neither has room to move, nothing keeps the cam from dropping out, and there is no shaft or key to turn it.'],
  facts: [['Base circle radius', '40 mm'], ['Nose radius', '18 mm'], ['Nose centre offset', '80 mm'], ['Lift', '58 mm'], ['Rest', '212° of each turn'], ['Cam thickness', '30 mm'], ['Follower', '300 mm long, 20 mm rod'], ['Guide length', '12 mm']],
  calc: { h: 'Turn the cam', in: [['t', 'Cam angle from top', -180, 180, 1, -30, '°'], ['b', 'Guide length', 12, 100, 1, 12, 'mm']],
    note: 'The rod jams wherever the push angle is above the jamming limit while it is rising. Dry friction of 0.15 at the guide is assumed, and friction at the tip is left out, which makes this slightly optimistic. The guide is extended toward the cam. The model shows the original 12 mm guide.',
    run(p) { const q = cam2(p.t * rad), lim = t => Math.atan(1 / (C2.mu * cam2Arm(cam2(t * rad).y, p.b))) / rad, k = Math.cos(q.p) - C2.mu * Math.sin(q.p) * cam2Arm(q.y, p.b);
      return { out: [['Lift', f(q.y - C2.R, 1) + ' mm'], ['Push angle', f(q.p / rad, 0) + '°'], ['Jamming limit', f(lim(p.t), 0) + '°'], ['Cam force to lift the rod', k <= 0 ? 'jams' : f(1 / k, 1) + ' times its load']],
        plot: { x: [-180, 180, 'Cam angle (degrees)'], y: [0, 90, 'Angle (degrees)'], lines: [{ d: range(-180, 180, 360, t => cam2(t * rad).p / rad), n: 'Push angle', c: 1 }, { d: range(-180, 180, 180, lim), n: 'Jamming limit', dash: 1 }], at: [p.t, q.p / rad] },
        act: s => { s.spin('Cam', 0, -173.88, p.t * rad - .015); s.pose([['Follower', 0, 0, 0, 0, 0, q.y - 97.96]]); } }; } } },

{ id: 'camarm', t: 'Camera arm with edge clamp', d: 'Jan to Feb 2026', m: [1, 2], s: 'A desk clamp and boom, redesigned from five parts down to one.',
  models: [['camarm', 'First layout, five parts', { az: -40, el: 16, cut: 'x', grow: .35 }], ['camarm3', 'Longer arm', { az: -40, el: 26, cut: 'y' }], ['camarm4', 'One-piece holder', { az: -50, el: 16, cut: 'y' }], ['camarm5', 'Two-piece clip', { az: -50, el: 18, cut: 'y', grow: .3 }]], explode: 1,
  lead: 'A mount that hooks over an edge and holds a camera out over a work area. Four versions show the same problem solved with fewer and shorter parts.',
  how: ['The arm is a cantilever, so length is what hurts. Sag grows with the cube of length. Going from 202 to 301 mm makes the same arm about 3.3 times more flexible.',
    'The arm is a hollow frame, two side walls 6 mm thick and 32.5 mm tall. Standing the walls on edge gives far more stiffness than the same plastic laid flat.',
    'A 9.75 mm square pin locks the arm to the post. In a square hole it cannot turn, and it stops both pull-out and rotation with one part.',
    'The later one-piece holder removes the arm. A 15 x 30 mm post stands on its own clamp, and a curved root spreads the bending where post meets jaw. The last version splits the clamp into a post and a lower jaw joined by screws, so it can grip edges of different thickness.'],
  gives: ['A clamp with a fixed gap only fits one edge thickness and relaxes with time, because loaded plastic creeps. The screwed jaw in the last version fixes both.'],
  facts: [['First arm', '202.5 mm, 83.4 cm³'], ['Longer arm', '301.5 mm, 143.7 cm³'], ['Arm section', 'two walls, 6.1 x 32.5 mm'], ['One-piece holder', '134.5 mm tall, 72.2 cm³'], ['Two-piece clip', '37.1 + 11.8 cm³']],
  calc: { h: 'Hang a camera on the arm', in: [['m', 'Camera mass', 50, 500, 10, 150, 'g'], ['L', 'Free length of arm', 100, 300, 5, 270, 'mm']],
    note: 'Cantilever with the measured wall section, plastic at 2.5 GPa (typical PLA or PETG, not recorded in the files), arm mass included at 1.24 g/cm³. Joint looseness is not included and is often larger.',
    run(p) { const I = 34933, E = 2500, d = L => p.m / 1000 * G * L ** 3 / 3 / E / I, ma = 396.9 * p.L * 1.24e-6, k = 3 * E * I / p.L ** 3 * 1000;
      return { out: [['Sag at the camera', f(d(p.L), 3) + ' mm'], ['Natural frequency', f(Math.sqrt(k / (p.m / 1000 + .24 * ma)) / 2 / Math.PI, 0) + ' Hz'], ['Peak stress at the root', f(p.m / 1000 * G * p.L * 16.25 / I, 2) + ' MPa']],
        plot: { x: [100, 300, 'Free length (mm)'], y: [0, .5, 'Sag (mm)'], lines: [{ d: range(100, 300, 40, d), n: f(p.m, 0) + ' g camera', c: 1 }], at: [p.L, d(p.L)] } }; } } },

{ id: 'armrest', t: 'Forearm rest', d: 'Feb 2026', m: [2, 2], s: 'A tapered cradle that turns a hard edge into a wide contact.',
  models: [['armrest', 'On its profile', { az: -46, el: 28, cut: 'y', grow: .3 }]], explode: 1,
  lead: 'A tapered trough that supports a forearm during long teleoperation or bench work, mounted on 20 x 20 mm aluminium profile.',
  how: ['Comfort here is a pressure problem. The same arm weight on a narrow edge presses hard on skin and blood vessels. A cradle spreads it over a wide patch.',
    'The trough narrows from 129 mm to 83 mm along 190 mm, following a forearm from elbow to wrist. A constant width would touch only at one end.',
    'The raised sides keep the arm centred without muscle effort. The rounded lip removes the edge where the arm slides in.',
    'Mounting on slotted profile makes height and angle adjustable, since no single position suits every user.'],
  gives: ['The shell is about 16 mm thick and 505 cm³, or roughly 630 g if printed solid. The load is only an arm. A 5 mm shell with two ribs underneath would carry it with far less plastic and print time.'],
  facts: [['Size', '190 x 129 x 81 mm'], ['Volume', '505 cm³'], ['Shell thickness', 'about 16 mm'], ['Width, elbow to wrist', '129 to 83 mm'], ['Mount', '20 x 20 mm profile']],
  calc: { h: 'Spread the load', in: [['W', 'Load from the forearm', 5, 40, 1, 15, 'N'], ['w', 'Contact width', 5, 100, 5, 60, 'mm']],
    note: 'Even pressure over 150 mm of length. A relaxed forearm and hand weigh about 15 N for a 70 kg person. The dashed line is 4.3 kPa (32 mmHg), a commonly quoted limit for skin blood flow.',
    run(p) { const q = w => p.W / (w * 150) * 1000;
      return { out: [['Average pressure', f(q(p.w), 2) + ' kPa'], ['On a 10 mm edge instead', f(q(10), 1) + ' kPa'], ['Reduction', f(p.w / 10, 1) + ' times']],
        plot: { x: [5, 100, 'Contact width (mm)'], y: [0, 20, 'Pressure (kPa)'], lines: [{ d: range(5, 100, 60, q).filter(a => a[1] <= 20), n: 'Pressure', c: 1 }, { d: [[5, 4.3], [100, 4.3]], n: '', dash: 1 }], at: q(p.w) <= 20 ? [p.w, q(p.w)] : null } }; } } },

{ id: 'door', t: 'Sliding-link door', d: 'Oct 2025', m: [-2, -2], s: 'A sleeve that rides along the door and swings it open.',
  models: [['door', 'Full-size frame', { az: -112, el: 36, cut: 'z', zoom: 1.1 }], ['door1', 'Small prototype', { az: -60, el: 50, cut: 'z' }]], drive: 'a',
  lead: 'A door opener with one hinge, one link and one sleeve. Pushing the sleeve along the door swings it, and holding the sleeve holds the door at any angle.',
  how: ['The hinge, the fixed pivot and the sleeve form a triangle with two fixed sides, 750 mm and 994 mm. The third side is the sleeve\'s position along the door. Change it and the angle has to change with it.',
    'With the door closed the leverage is highest. Each newton on the sleeve gives about 0.75 N·m at the hinge, which is when the door needs a push to start.',
    'The sleeve moves about 410 mm to open the door 90°. A long, gentle travel like this suits a slow actuator such as a screw or a cable.',
    'The frame and door are braced with diagonals. A rectangle of bars can lean into a parallelogram. A diagonal turns it into triangles, which can only change shape by stretching a bar.'],
  gives: ['Leverage falls to zero as the door reaches fully open. From there, pulling the sleeve cannot start the door closing. A stop at about 80° avoids this dead point.', 'The sleeve can also jam if it is short compared with its offset from the pushing force. At 250 mm long it has a good margin.'],
  facts: [['Frame', '2750 x 1200 x 1130 mm'], ['Door', '1100 x 1000 mm'], ['Hinge to fixed pivot', '750 mm'], ['Link', '994 mm between pins'], ['Sleeve', '250 mm long'], ['Prototype link', '120 mm between pins']],
  calc: { h: 'Open the door', in: [['a', 'Door angle', 0, 90, 1, 35, '°'], ['F', 'Force on the sleeve', 10, 200, 5, 50, 'N']],
    note: 'Friction is not included. Pivot positions are measured from the full-size assembly.',
    run(p) { const q = (90 + p.a) * rad, arm = a => doorArm((90 + a) * rad) / 1000;
      return { out: [['Sleeve travel so far', f(doorS(Math.PI / 2) - doorS(q), 0) + ' mm'], ['Leverage', f(arm(p.a), 2) + ' N·m per N'], ['Turning moment on the door', f(arm(p.a) * p.F, 1) + ' N·m']],
        plot: { x: [0, 90, 'Door angle (degrees)'], y: [0, 1, 'Leverage (N·m per N)'], lines: [{ d: range(0, 90, 60, arm), n: 'Leverage', c: 1 }], at: [p.a, arm(p.a)] },
        act: (s, k) => { if (k) return; const S = doorS(q), x = S * Math.cos(q), y = S * Math.sin(q), t = q - DR.p0;
          s.pose([['Door', 0, 0, t, 0, 0], ['Sleeve', 20.35, 675.4, t, x, y], ['Link', 750, 0, Math.atan2(y, x - 750) - Math.atan2(675.4, 20.35 - 750), 750, 0]]); } }; } } },

{ id: 'cam', t: 'Cam and follower', d: 'Sep 2025', m: [-3, -3], s: 'Lift set by shape, and what happens when the foot is too small.',
  models: [['cam', 'Cam, base and follower', { az: -112, el: 14, cut: 'y' }]], drive: 't',
  lead: 'An egg-shaped plate cam on a bracket, with a flat-footed rod that rides on it. Three parts that turn rotation into a timed lift.',
  how: ['The cam is two circles joined by straight flanks. The large circle, 50 mm in radius, is centred on the shaft, so the rod rests while it passes. The small circle, 28 mm in radius and 101 mm out, makes the lift of 79 mm.',
    'A flat foot always pushes straight along the rod, so there is very little side force on its guide. The contact point moves across the foot as the cam turns.'],
  gives: ['That contact point wants to move much further than the foot allows. A flat foot on this cam would need a radius of about 98 mm and this one has 20 mm. The cam therefore runs onto the edge of the foot, which wears fast, and the lift comes late. The chart compares the two.',
    'The nose reaches 129 mm from the shaft, but the shaft sits only 58 mm above the base plate, so a full turn is blocked. Raising the bracket by 75 mm or letting the cam overhang the plate fixes it.', 'The boss is 30.8 mm in a 35.3 mm hole. That 4.5 mm of play would let the cam knock. A sleeve or a tighter hole is needed.'],
  facts: [['Base circle radius', '49.9 mm'], ['Nose radius', '27.6 mm'], ['Nose centre offset', '101 mm'], ['Lift', '78.7 mm'], ['Follower foot', '40.5 mm diameter'], ['Shaft clearance', '35.3 mm hole, 30.8 mm boss']],
  calc: { h: 'Turn the cam', in: [['t', 'Cam angle from top', -100, 100, 1, 25, '°']],
    note: 'Calculated from the measured cam outline. The follower is placed in line with the shaft; the files do not include a guide for it. Travel is limited to the range that clears the base plate.',
    run(p) { const q = camLift(p.t * rad);
      return { out: [['Lift', f(q.y - CM.R, 1) + ' mm'], ['Lift with a foot wide enough', f(camIdeal(p.t * rad) - CM.R, 1) + ' mm'], ['Contact on the foot', Math.abs(q.at) > CM.w - .3 ? 'on the edge' : f(Math.abs(q.at), 0) + ' mm from centre']],
        plot: { x: [-100, 100, 'Cam angle (degrees)'], y: [0, 85, 'Lift (mm)'], lines: [{ d: range(-100, 100, 200, t => camIdeal(t * rad) - CM.R), n: 'Wide foot' }, { d: range(-100, 100, 200, t => camLift(t * rad).y - CM.R), n: 'This foot', c: 1 }], at: [p.t, q.y - CM.R] },
        act: s => { s.spin('Cam', 0, -52.1, p.t * rad); s.pose([['Follower', 0, 0, 0, 0, 0, q.y - 128.58]]); } }; } } },

{ id: 'crank', t: 'Crank and slider, two sizes', d: 'Aug to Sep 2025', m: [-4, -3], s: 'The oldest files here, and the mechanism at the heart of a piston engine.',
  models: [['crank', '100 mm crank', { az: -68, el: 36, cut: 'y' }], ['crank2', '50 mm crank', { az: -68, el: 36, cut: 'y' }]], drive: 't',
  lead: 'Six parts that turn rotation into straight motion: a bearing block, a crank, a pin, a connecting rod, a slider and its guideway. Modelled twice, the second time at half the crank and rod length.',
  how: ['The slider moves twice the crank radius on every half turn, so a 100 mm crank gives a 200 mm stroke and a 50 mm crank gives 100 mm.',
    'The motion is not a pure sine wave. The rod tilts as the crank turns, so the slider moves faster near the far end of the stroke and lingers near the close end. A longer rod reduces this. In both versions the rod is four times the crank, a typical engine ratio.',
    'Because that ratio is the same, both versions move in almost exactly the same pattern. At equal crank speed the small one simply runs at half the slider speed and half the acceleration.',
    'At both ends of the stroke the crank and rod line up. The slider cannot turn the crank from there, so engines use a flywheel to carry the crank past.',
    'The side walls of the guideway take the sideways push of the tilted rod and keep the slider on its line.'],
  gives: ['In the large version the slider hangs about 1 mm past the end of the guideway at full reach. The small version fixes this: its slider stays 10 mm inside the guideway at both ends.',
    'The crank pin is held at one end only, so the rod force bends it. Supporting the pin on both sides, as in an engine crankshaft, would cut that bending sharply.',
    'In the small version the pins end flush with the links and have no heads or clips, so nothing stops a link from lifting off. The slider and its slot are both exactly 40 mm wide, which leaves no room to slide. The bearing block also sits 10 mm lower than the guideway, so the two cannot share one flat base.'],
  facts: [['Crank radius', '100 mm and 50 mm'], ['Connecting rod', '400 mm and 200 mm'], ['Stroke', '200 mm and 100 mm'], ['Pin diameter', '51 mm and 20 mm'], ['Guideway length', '300 mm and 160 mm'], ['Slider past the guideway', '1 mm over, then 10 mm inside']],
  calc: { h: 'Turn the crank', in: [['t', 'Crank angle', 0, 360, 1, 50, '°'], ['n', 'Crank speed', 10, 300, 10, 60, 'rpm']],
    note: 'Constant crank speed, all lengths measured between hole centres. The numbers follow the version shown above.',
    run(p, k) { const c = CK[k] || CK[0], w = p.n * Math.PI / 30, v = t => crankV(t * rad, c) * w / 1000, x = crankX(p.t * rad, c), tilt = Math.asin((c.r * Math.sin(p.t * rad) - c.e) / c.l), m = 100.1 * w / 1000 * 1.1;
      return { out: [['Distance from far end', f(crankX(0, c) - x, 1) + ' mm'], ['Slider speed', f(Math.abs(v(p.t)), 2) + ' m/s'], ['Rod tilt', f(Math.abs(tilt) / rad, 1) + '°'], ['Side push on the guide', f(Math.abs(Math.tan(tilt)) * 100, 0) + '% of the slider load']],
        plot: { x: [0, 360, 'Crank angle (degrees)'], y: [-m, m, 'Slider speed (m/s)'], lines: [{ d: range(0, 360, 120, v), n: 'Slider', c: 1 }, { d: range(0, 360, 120, t => -c.r * w / 1000 * Math.sin(t * rad)), n: 'Pure sine', dash: 1 }], at: [p.t, v(p.t)] },
        act: s => { const t = p.t * rad, { O, q } = c, a0 = Math.atan2(q[1] - O[1], q[0] - O[0]), px = O[0] + c.r * Math.cos(t), py = O[1] + c.r * Math.sin(t), sx = O[0] + x, r0 = Math.atan2(c.y - q[1], c.x - q[0]);
          s.pose([['Crank', ...O, t - a0, ...O], ['Crank pin', ...q, 0, px, py], ['Connecting rod', ...q, Math.atan2(c.y - py, sx - px) - r0, px, py], ['Slider', c.x, c.y, 0, sx, c.y]]); } }; } } }
];

const SMALL = [
  ['s_car', 'Car body', 'Sep 2026', 'A 250 mm printed shell with wheel arches and faceted surfaces.', { az: -50, el: 24 }],
  ['s_hook', 'Controller wall mount', 'Dec 2025', 'Two hooks and a shelf on a triangulated back plate, 7 cm³.', { az: -40, el: 30 }],
  ['s_block', 'Screwdriver block', 'Feb 2026', 'Eight 25 mm sockets in a 300 mm bench block.', { az: -40, el: 26 }],
  ['s_p2', 'Ribbed clevis', 'Feb 2026', 'Two ribs carry the pin load down into a flat base.', { az: -50, el: 24 }],
  ['s_p3', 'Saddle bracket', 'Feb 2026', 'A thin half-pipe seat with a handle and a slotted end.', { az: -50, el: 24 }],
  ['s_p1', 'Flanged boss', 'Feb 2026', 'A tube on a plate with two bolt ears.', { az: -50, el: 30 }]
];
