// Places to stand. p = where your feet are, look = what you face, both in the wonder's own metres (front = +Z).
// p scales with the wonder; you do not: your eyes stay 1.7 m above the floor, so an over-scale wonder makes you small.
// edge = for street spots, the nearest point of the building. You keep your true distance from it, so ×4 really looms four times taller.
const dk = 67.0, tw = 227;
export const cableY = (x) => { const a = Math.abs(x); if (a <= 640) return 223 - 143 * (1 - (a / 640) ** 2); const u = (a - 640) / 343; return 223 + (71 - 223) * u - 36 * u * (1 - u); };
export const SPOTS = {
  eiffel: [
    { id: 'arches', name: 'Under the arches', p: [0, 0, 6], look: [0, 190, -20], fov: 78 },
    { id: 'foot', name: 'At the south pillar', edge: [92, 0, 92], p: [104, 0, 104], look: [0, 200, 0], fov: 72 },
    { id: 'first', name: 'First floor, 57 m', p: [0, 62.2, 43], look: [0, 30, 400] },
    { id: 'summit', name: 'Summit, 276 m', p: [0, 280.2, -7.2], look: [0, 130, -900] }],
  ferris: [
    { id: 'boarding', name: 'Boarding deck', p: [22, 1.2, 40], look: [0, 150, 0], fov: 78 },
    { id: 'ride', name: 'Ride a capsule', ride: 'capsule', p: [0, 0, 0], look: [0, 60, 900] },
    { id: 'hub', name: 'Facing the hub, 137 m', p: [0, 135, 44], look: [0, 137, 0], fov: 78 }],
  geosphere: [
    { id: 'inside', name: 'Inside, on the ride deck', p: [0, 29.75, 3.6], look: [0, 38, -20], fov: 80, ghost: true },
    { id: 'below', name: 'Directly beneath it', p: [0, 0.8, 0], look: [6, 14, 6], fov: 84 },
    { id: 'legs', name: 'At the legs', edge: [11.5, 0, 25.6], p: [18, 0, 40], look: [0, 32, 0], fov: 72 },
    { id: 'helix', name: 'Ride the spiral up', ride: 'helix', p: [0, 0, 0], look: [0, 0, 0], ghost: true }],
  pantheon: [
    { id: 'oculus', name: 'Under the oculus', p: [0, 0, 0], look: [0, 43, -9], fov: 84 },
    { id: 'floor', name: 'Rotunda, eye level', p: [0, 0, 12], look: [0, 9, -20], fov: 74 },
    { id: 'doors', name: 'Through the bronze doors', p: [0, 0, 31], look: [0, 6, 0], fov: 66 },
    { id: 'portico', name: 'In the portico', p: [-9.2, 0, 53], look: [2, 8, 30], fov: 74 },
    { id: 'rim', name: 'On the roof, looking in', p: [0, 44.7, 4.7], look: [0, 0, -3], fov: 78 }],
  giza: [
    { id: 'front', name: 'Facing Khufu', edge: [-34, 0, 7.3], p: [-34, 0, 128], look: [-6, 74, 7], fov: 82 },
    { id: 'foot', name: 'Foot of Khufu', edge: [-52, 0, 7.3], p: [-52, 0, 26], look: [-6, 130, -30], fov: 78 },
    { id: 'corner', name: 'Khufu’s corner', edge: [-115, 0, 7.3], p: [-136, 0, 26], look: [0, 112, -40], fov: 74 },
    { id: 'king', name: 'In the King’s Chamber', p: [-11.6, 43.0, 5.6], look: [-11.6, 45, -2.6], fov: 82 },
    { id: 'summit', name: 'Khufu’s summit', p: [0, 138.5, 0], look: [-354, 90, -334], fov: 70 },
    { id: 'between', name: 'Between Khufu and Khafre', p: [-185, 0, -150], look: [-354, 110, -334], fov: 74 }],
  bridge: [
    { id: 'base', name: 'At the foot of the tower', p: [-622, 12, 0], look: [-648, 190, 0], fov: 84 },
    { id: 'shore', name: 'On the shore beside it', edge: [-640, 0, 20], p: [-560, 0, 300], look: [-630, 150, 0], fov: 74 },
    { id: 'deck', name: 'On the roadway, mid-span', p: [0, dk, 3], look: [-640, 128, 0], fov: 66 },
    { id: 'gate', name: 'Roadway, at the tower', p: [-545, dk, 4], look: [-640, 165, 0], fov: 78 },
    { id: 'under', name: 'Under the deck', p: [-120, 0.1, 10], look: [-640, 86, 0], fov: 70 },
    { id: 'top', name: 'Tower top, 230 m', p: [-637.4, tw + 3, 16.2], look: [640, 120, -10], fov: 74 },
    { id: 'cable', name: 'Walk the main cable', ride: 'cable', p: [0, 0, 0], look: [0, 0, 0], fov: 78 }],
};
