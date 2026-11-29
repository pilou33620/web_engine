// Essai sans navigateur (plateau.js) : un ruban de bras de mer aux virages serrés ne se replie plus (bornerLargeur : aucun bord
// qui revient en arrière) ; une mare (C.mares) est dessinée dans sa case, sans arbre ni champ dessus ; etat.degages dégage le décor
// d'une case sans rebâtir les cases. Le moteur de rendu WebGL est remplacé par un faux, les poses du décor sont relevées.
// Usage : node outils/essai-plateau-eau.mjs   (n'imprime qu'un bilan)
import { register } from 'node:module';

const crochets = `
export async function load(url, ctx, suivant) {
  const r = await suivant(url, ctx);
  const remplacer = (a, b) => { const s = String(r.source); if (!s.includes(a)) throw new Error('essai à refaire, introuvable : ' + a); return { ...r, source: s.replace(a, b) }; };
  if (url.endsWith('/rendu/scene.js')) return remplacer('new THREE.WebGLRenderer(', 'new globalThis.FauxRendu(');
  if (url.endsWith('/rendu/plateau.js')) return remplacer('? null : put(L, g, col, x, y, z, ry, simple ? 0 : ep);', '? null : (globalThis.poses.push([col, x, z]), put(L, g, col, x, y, z, ry, simple ? 0 : ep));');
  return r;
}`;
register('data:text/javascript,' + encodeURIComponent(crochets));
const rien = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : rien), apply: () => rien, construct: () => rien, set: () => true });
Object.assign(globalThis, {
  FauxRendu: function () { return rien; }, poses: [], document: { getElementById: () => ({ clientWidth: 800, clientHeight: 600, addEventListener() {} }) },
  addEventListener() {}, requestAnimationFrame() {}, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, location: { search: '' },
  ResizeObserver: class { observe() {} },
});
globalThis.navigator ??= {};
const { posCase } = await import('../lib/rendu/scene.js');
const plateau = await import('../lib/rendu/plateau.js');
const echecs = [];
const verifier = (ok, msg) => { if (!ok) echecs.push(msg); };

// 1. un tracé en zigzag fait comme troncon() : une courbe par case, du milieu d'un bord au milieu de l'autre par un point
// décalé, coudée d'une case à l'autre ; à 0,44 de demi-largeur (l'embouchure d'un bras), le bord intérieur se repliait
const pts = [];
for (let n = 0; n < 8; n++) {
  const A = [n, (n % 2) * 0.9], B = [n + 1, ((n + 1) % 2) * 0.9], M = [n + 0.5 + (n % 3 - 1) * 0.3, (n % 2 ? -0.5 : 1.4)];
  for (let s = n ? 1 : 0; s <= 12; s++) { const t = s / 12; pts.push([(1 - t) ** 2 * A[0] + 2 * t * (1 - t) * M[0] + t * t * B[0], (1 - t) ** 2 * A[1] + 2 * t * (1 - t) * M[1] + t * t * B[1], 0]); }
}
// (et une descente : le même point répété à deux hauteurs)
pts.splice(30, 0, [pts[30][0], pts[30][1], -0.1]);
// (un bord qui revient en arrière, d'un point au suivant, par rapport à l'axe du ruban : le ruban s'y replie)
const retournes = larg => {
  const P = plateau.ruban(pts, larg).attributes.position.array;
  let n = 0;
  for (let o = 0; o < P.length; o += 18) {
    const ax = P[o], az = P[o + 2], bx = P[o + 3], bz = P[o + 5], cx = P[o + 6], cz = P[o + 8], dx = P[o + 15], dz = P[o + 17];
    const ux = (bx + dx - ax - cx) / 2, uz = (bz + dz - az - cz) / 2;
    if (Math.hypot(ux, uz) < 1e-6) continue;
    if ((bx - ax) * ux + (bz - az) * uz <= 0 || (dx - cx) * ux + (dz - cz) * uz <= 0) n++;
  }
  return n;
};
const large = pts.map(() => 0.44), borne = plateau.bornerLargeur(pts, large);
const avant = retournes(large), apres = retournes(borne);
verifier(avant > 0, `le zigzag non borné devrait se replier (${avant} segments repliés)`);
verifier(apres === 0, `ruban borné : ${apres} segments repliés`);
verifier(Math.max(...borne) > 0.3, `largeur gardée hors des virages (${Math.max(...borne).toFixed(2)})`);
verifier(borne.every(w => w > 0.02), 'pas de largeur nulle (descente)');

// 2. une mare au milieu d'une forêt de 9 × 9 cases, une autre décalée dans une plaine cultivée
const l = 9, h = 9, N = l * h, c = (x, y) => y * l + x;
const foret = Array.from({ length: N }, (_, i) => (i === c(2, 2) ? 0 : 1));
const carte = { l, h, terrain: Array(N).fill(4), foret, arbres: foret.map(f => f * 6), riviere: Array(N).fill(0), fertile: foret.map(f => 1 - f), gisement: Array(N).fill(null), rivieres: [],
  mares: [{ case: c(4, 4), taille: 0.45 }, { case: c(2, 2), taille: 0.3, dx: 0.9, dz: 0 }, 70] };
const TRONC = 0x6e4a2c, SABLE = 0xd2c88f;
const etat = degages => ({ cases: { arbres: carte.arbres, foret: carte.foret, proprio: Array(N).fill(-1) }, batiments: [], routes: [], forts: [], saison: 2, royaumes: [], degages });
plateau.construire(carte, etat());
const tout = poses.splice(0), pres = (q, r) => p => Math.hypot(p[1] - q.x, p[2] - q.z) < r;
const q = posCase(c(4, 4)), q2 = posCase(c(2, 2));
verifier(tout.some(p => p[0] === SABLE && pres(q, 1e-6)(p)), 'mare dessinée au milieu de sa case');
verifier(tout.some(p => p[0] === SABLE && Math.abs(p[1] - q2.x - 0.4) < 1e-6), 'mare décalée gardée sur le replat (0,7 − 0,3)');
verifier(tout.filter(p => p[0] === SABLE).length === 3, 'trois mares');
verifier(!tout.some(p => p[0] === TRONC && pres(q, 0.45)(p)), 'aucun arbre dans la mare');
verifier(!tout.some(p => p[0] !== SABLE && p[0] !== 0xffffff && pres(q2, 0.8)(p) && p[0] !== 0x7a7266 && p[0] !== TRONC), 'pas de champ sur la case de la mare');
verifier(tout.some(p => p[0] === TRONC && pres(q, 1.5)(p)), 'la forêt autour de la mare');

// 3. etat.degages : le décor de la case refait sans ses arbres ; les cases ne sont pas rebâties (pas de nouvelle mare posée)
const q3 = posCase(c(6, 6)), arbres = ps => ps.filter(p => p[0] === TRONC && pres(q3, 0.9)(p)).length;
verifier(arbres(tout) > 0, 'des arbres sur la case avant');
plateau.majEtat(etat([c(6, 6)]));
const deg = poses.splice(0);
verifier(arbres(deg) === 0 && deg.some(p => p[0] === TRONC), 'case dégagée, le reste du décor refait');
verifier(!deg.some(p => p[0] === SABLE), 'cases (et mares) non rebâties');
plateau.majEtat(etat([c(6, 6)]));
verifier(poses.splice(0).length === 0, 'rien de refait sans changement');
plateau.construire(carte, etat([c(6, 6)]));
verifier(arbres(poses.splice(0)) === 0, 'construire() lit etat.degages');

console.log(`eau du plateau : ${echecs.length ? 'ÉCHEC\n  ' + echecs.join('\n  ') : 'OK'} (ruban : ${avant} segments repliés sans borne, ${apres} avec)`);
process.exit(echecs.length ? 1 : 0);
