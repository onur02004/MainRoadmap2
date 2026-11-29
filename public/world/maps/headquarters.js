export const HEADQUARTERS_MAP = {
  id: "headquarters",
  name: "The Commons",
  bounds: { minX: -22, maxX: 22, minZ: -17, maxZ: 17 },
  spawn: { x: 0, z: 8, rotation: 0 },
  rooms: [
    { id: "commons", name: "The Commons", bounds: { minX: -8, maxX: 8, minZ: 3, maxZ: 15 }, color: "#243c3b" },
    { id: "studio", name: "Open Studio", bounds: { minX: -20, maxX: -8, minZ: -13, maxZ: 2 }, color: "#26364b" },
    { id: "meeting", name: "Meeting Room", bounds: { minX: -7, maxX: 7, minZ: -13, maxZ: 2 }, color: "#44354b" },
    { id: "lounge", name: "Lounge", bounds: { minX: 8, maxX: 20, minZ: -13, maxZ: 2 }, color: "#4b3b2d" },
    { id: "terrace", name: "Terrace", bounds: { minX: -20, maxX: 20, minZ: 15, maxZ: 17 }, color: "#29453a" }
  ],
  walls: [
    // Outer shell
    { x: 0, z: -17, w: 44, d: 0.35, h: 4 },
    { x: 0, z: 17, w: 44, d: 0.35, h: 4 },
    { x: -22, z: 0, w: 0.35, d: 34, h: 4 },
    { x: 22, z: 0, w: 0.35, d: 34, h: 4 },
    // Room dividers, with doorway gaps
    { x: -8, z: -9.5, w: 0.25, d: 7, h: 3.2 },
    { x: -8, z: -0.5, w: 0.25, d: 5, h: 3.2 },
    { x: 8, z: -9.5, w: 0.25, d: 7, h: 3.2 },
    { x: 8, z: -0.5, w: 0.25, d: 5, h: 3.2 },
    { x: -5.5, z: -13, w: 5, d: 0.25, h: 3.2 },
    { x: 5.5, z: -13, w: 5, d: 0.25, h: 3.2 },
    { x: -14, z: 2, w: 12, d: 0.25, h: 3.2 },
    { x: 14, z: 2, w: 12, d: 0.25, h: 3.2 }
  ],
  furniture: [
    { type: "desk", x: -15, z: -8, rotation: 0 },
    { type: "desk", x: -11, z: -8, rotation: 0 },
    { type: "desk", x: -15, z: -2, rotation: Math.PI },
    { type: "desk", x: -11, z: -2, rotation: Math.PI },
    { type: "meeting-table", x: 0, z: -7, rotation: 0 },
    { type: "sofa", x: 13, z: -8, rotation: 0 },
    { type: "sofa", x: 17, z: -8, rotation: 0 },
    { type: "coffee-table", x: 15, z: -4, rotation: 0 },
    { type: "plant", x: -5.5, z: 8, rotation: 0 },
    { type: "plant", x: 5.5, z: 8, rotation: 0 },
    { type: "plant", x: -19, z: -14, rotation: 0 },
    { type: "plant", x: 19, z: -14, rotation: 0 }
  ]
};

export function getRoomAt(x, z) {
  return HEADQUARTERS_MAP.rooms.find(room =>
    x >= room.bounds.minX && x <= room.bounds.maxX &&
    z >= room.bounds.minZ && z <= room.bounds.maxZ
  ) || HEADQUARTERS_MAP.rooms[0];
}
