// Rule 8 horizon regression matrix (shared game fixture).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('../lib/game_fixture.cjs');

// Rule 8: scenery without colliders must be outside the ride's reachable road margin,
// including a box corner and the case where the shortest radial push follows a road.
for (const [name, position, dims, road] of [
  ['diagonal corner', [180,180], [40,40], [115,115,116,116]],
  ['radial road', [110,0], [30,30], [90,0,500,0]],
  ['zero origin', [0,0], [30,30], [-10,0,10,0]],
]) {
  test('horizon foot clearance: '+name, () => {
    const d=setup();
    const result=JSON.parse(d.run(`(() => {
      const [ax,az,bx,bz]=${JSON.stringify(road)}, dx=bx-ax, dz=bz-az;
      cityWorldGroup=new THREE.Group(); const old=world.edges; world.edges=[{ax,az,dx,dz}];
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(${dims[0]},100,${dims[1]}),new THREE.MeshBasicMaterial());
      mesh.position.set(${position[0]},50,${position[1]});mesh.userData.horizon=true;
      cityWorldGroup.add(mesh);
      clearHorizonFromRoads(80);
      const box = new THREE.Box3().setFromObject(mesh), center=box.getCenter(new THREE.Vector3());
      const foot=Math.hypot((box.max.x-box.min.x)/2,(box.max.z-box.min.z)/2);
      const t=Math.max(0,Math.min(1,((center.x-ax)*dx+(center.z-az)*dz)/(dx*dx+dz*dz)));
      const distance=Math.hypot(center.x-ax-t*dx,center.z-az-t*dz);
      world.edges=old;
      return JSON.stringify({distance,foot,position:[center.x,center.z]});
    })()`));
    assert.ok(result.distance >= 80+result.foot-1e-6,'entire horizon footprint must clear the road: '+JSON.stringify(result));
  });
}
