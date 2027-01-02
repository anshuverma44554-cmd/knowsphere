import * as THREE from 'three';

/**
 * Generates a subtle procedural brushed-mineral roughness & bump texture
 * on an offscreen canvas (zero external assets or network requests).
 */
export function createSurfaceTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed architectural streaks
  for (let y = 0; y < size; y += 1) {
    const streak = 114 + Math.sin(y * 0.45) * 10 + (Math.random() - 0.5) * 26;
    const v = Math.max(60, Math.min(195, Math.round(streak)));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }

  // Fine mineral grain speckles
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 20;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 1.5);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a minimalist museum-studio softbox environment map via PMREM
 * so satin/anodized curved ribbons show authentic reflections without HDR files.
 */
export function createStudioEnvironment(renderer, mode = 'dark') {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(mode === 'dark' ? '#0d1417' : '#d8d5cc');

  // Overhead warm architectural skylight panel
  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 6),
    new THREE.MeshBasicMaterial({
      color: mode === 'dark' ? '#fff4e4' : '#fdfbf6',
      side: THREE.DoubleSide,
    })
  );
  topPanel.position.set(0, 8, 2);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  // Cool slate-cobalt flank reflector strip
  const leftStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 12),
    new THREE.MeshBasicMaterial({
      color: mode === 'dark' ? '#6d8be0' : '#7a95d6',
      side: THREE.DoubleSide,
    })
  );
  leftStrip.position.set(-9, 1, 2);
  leftStrip.lookAt(0, 0, 0);
  envScene.add(leftStrip);

  // Subtle warm-ivory grazing side reflector
  const rightStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 10),
    new THREE.MeshBasicMaterial({
      color: mode === 'dark' ? '#d9d3c7' : '#ece7dc',
      side: THREE.DoubleSide,
    })
  );
  rightStrip.position.set(9, -1, -3);
  rightStrip.lookAt(0, 0, 0);
  envScene.add(rightStrip);

  // Subtle dark floor bounce to deepen underside shadows
  const floorPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({
      color: mode === 'dark' ? '#070b0d' : '#565a59',
      side: THREE.DoubleSide,
    })
  );
  floorPanel.position.set(0, -8, 0);
  floorPanel.rotation.x = -Math.PI / 2;
  envScene.add(floorPanel);

  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();

  // Clean up temporary geometry/materials inside envScene
  envScene.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  });

  return envRT;
}

/**
 * Builds a real architectural beveled ribbon BufferGeometry swept along a
 * 3D CatmullRomCurve3 using parallel-transport (Bishop) frames to avoid twists.
 */
function createArchitecturalRibbonGeometry({
  points,
  segments = 140,
  width = 0.24,
  thickness = 0.042,
  twistTurns = 0.35,
  taper = 0.32,
  phaseOffset = 0,
}) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const frames = [];

  // Compute tangents & parallel-transport normals
  const tangents = [];
  for (let i = 0; i <= segments; i += 1) {
    tangents.push(curve.getTangentAt(i / segments).normalize());
  }

  let normal = new THREE.Vector3(0, 1, 0);
  if (Math.abs(tangents[0].dot(normal)) > 0.9) {
    normal = new THREE.Vector3(1, 0, 0);
  }
  normal = normal.clone().cross(tangents[0]).cross(tangents[0]).negate().normalize();

  const axis = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    if (i > 0) {
      axis.crossVectors(tangents[i - 1], tangents[i]);
      const axisLen = axis.length();
      if (axisLen > 1e-6) {
        axis.divideScalar(axisLen);
        const cosAngle = THREE.MathUtils.clamp(tangents[i - 1].dot(tangents[i]), -1, 1);
        const angle = Math.acos(cosAngle);
        normal = normal.clone().applyAxisAngle(axis, angle);
      }
      // Re-orthogonalize
      const proj = tangents[i].clone().multiplyScalar(normal.dot(tangents[i]));
      normal = normal.clone().sub(proj).normalize();
    }
    const binormal = new THREE.Vector3().crossVectors(tangents[i], normal).normalize();
    frames.push({ point: curve.getPointAt(i / segments), normal: normal.clone(), binormal, tangent: tangents[i] });
  }

  // 8-point chamfered rectangular profile (real beveled architectural cross-section)
  const bevel = 0.18;
  const baseProfile = [
    [-1 + bevel, -1],
    [1 - bevel, -1],
    [1, -1 + bevel],
    [1, 1 - bevel],
    [1 - bevel, 1],
    [-1 + bevel, 1],
    [-1, 1 - bevel],
    [-1, -1 + bevel],
  ];
  const ringLen = baseProfile.length;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const { point, normal: n, binormal: b, tangent: t } = frames[i];

    // Smooth architectural taper at start & end
    const endProfile = Math.sin(u * Math.PI);
    const scaleProfile = (1 - taper) + taper * Math.pow(endProfile, 0.55);
    const hw = width * 0.5 * scaleProfile;
    const ht = thickness * 0.5 * (0.65 + 0.35 * scaleProfile);

    // Sculptural bank/twist along the curve
    const twistAngle = u * Math.PI * 2 * twistTurns + phaseOffset;
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);

    const rotN = n.clone().multiplyScalar(cosT).add(b.clone().multiplyScalar(sinT));
    const rotB = new THREE.Vector3().crossVectors(t, rotN).normalize();

    for (let j = 0; j < ringLen; j += 1) {
      const [px, py] = baseProfile[j];
      const vx = point.x + rotN.x * (px * hw) + rotB.x * (py * ht);
      const vy = point.y + rotN.y * (px * hw) + rotB.y * (py * ht);
      const vz = point.z + rotN.z * (px * hw) + rotB.z * (py * ht);
      positions.push(vx, vy, vz);
      uvs.push(u, j / ringLen);
    }
  }

  for (let i = 0; i < segments; i += 1) {
    const rowA = i * ringLen;
    const rowB = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j += 1) {
      const nextJ = (j + 1) % ringLen;
      const a = rowA + j;
      const b = rowA + nextJ;
      const c = rowB + nextJ;
      const d = rowB + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    geometry,
    curve,
    totalIndices: indices.length,
    frames,
  };
}

/**
 * Generates an interlocking set of sweeping parametric ribbon curves
 * designed around a navigable central negative-space atrium.
 */
function buildArchitecturalRibbonSpecs(isMobile) {
  const segScale = isMobile ? 0.65 : 1;
  const specs = [];

  // Layer 1: Inner Atrium Vault (3 sweeping asymmetric arches forming an open chamber)
  for (let k = 0; k < 3; k += 1) {
    const angleBase = (k / 3) * Math.PI * 2 + 0.25;
    const pts = [];
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const u = i / (count - 1);
      const sweep = angleBase + (u - 0.5) * Math.PI * 1.48;
      const r = 1.05 + 0.34 * Math.sin(u * Math.PI) + 0.14 * Math.cos(u * Math.PI * 2 + k);
      const y = (u - 0.5) * 2.15 + 0.28 * Math.sin(u * Math.PI * 2 + k * 1.4);
      pts.push(new THREE.Vector3(Math.cos(sweep) * r, y, Math.sin(sweep) * r));
    }
    specs.push({
      points: pts,
      segments: Math.round(130 * segScale),
      width: 0.24,
      thickness: 0.044,
      twistTurns: 0.42,
      taper: 0.42,
      phaseOffset: k * 0.9,
      materialRole: k === 1 ? 'cobalt' : k === 0 ? 'primary' : 'secondary',
      delay: 0.02 + k * 0.07,
      layer: 'inner',
    });
  }

  // Layer 2: Mid Cantilever Fins (2 bold counter-balanced horizontal-diagonal spans)
  for (let k = 0; k < 2; k += 1) {
    const tilt = k === 0 ? 0.48 : -0.54;
    const yaw = k === 0 ? 0.2 : Math.PI * 0.85;
    const pts = [];
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      const u = i / (count - 1);
      const a = (u - 0.5) * Math.PI * 1.65 + yaw;
      const r = 1.62 + 0.32 * Math.sin(u * Math.PI * 2 + k);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = Math.sin(a * 0.9 + k * 1.5) * 0.72 + (u - 0.5) * Math.sin(tilt) * 1.1;
      pts.push(new THREE.Vector3(x, y, z));
    }
    specs.push({
      points: pts,
      segments: Math.round(150 * segScale),
      width: k === 0 ? 0.31 : 0.21,
      thickness: 0.038,
      twistTurns: k === 0 ? 0.28 : -0.32,
      taper: 0.5,
      phaseOffset: k * 1.2 + 0.4,
      materialRole: k === 0 ? 'secondary' : 'primary',
      delay: 0.1 + k * 0.08,
      layer: 'mid',
    });
  }

  // Layer 3: Outer Architectural Horizon Bands (slender sweeping sculptural arcs framing space)
  for (let k = 0; k < 2; k += 1) {
    const pts = [];
    const count = 10;
    const dir = k === 0 ? 1 : -1;
    for (let i = 0; i < count; i += 1) {
      const u = i / (count - 1);
      const a = dir * (u - 0.5) * Math.PI * 1.38 + (k === 0 ? 2.1 : 5.2);
      const r = 2.25 + 0.25 * Math.cos(u * Math.PI * 2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = (k === 0 ? -0.38 : 0.42) + Math.sin(u * Math.PI) * (k === 0 ? 0.85 : -0.85);
      pts.push(new THREE.Vector3(x, y, z));
    }
    specs.push({
      points: pts,
      segments: Math.round(135 * segScale),
      width: 0.125,
      thickness: 0.028,
      twistTurns: 0.22 * dir,
      taper: 0.62,
      phaseOffset: k * 0.65,
      materialRole: k === 0 ? 'primary' : 'cobalt',
      delay: 0.18 + k * 0.07,
      layer: 'outer',
    });
  }

  return specs;
}

export function getArchitecturePalette(mode = 'dark') {
  if (mode === 'light') {
    return {
      bg: '#F0F2EF',
      fogColor: '#E9ECE8',
      fogDensity: 0.048,
      primary: { color: '#273136', metalness: 0.44, roughness: 0.34, clearcoat: 0.28 },
      secondary: { color: '#C6CCC7', metalness: 0.2, roughness: 0.5, clearcoat: 0.14 },
      cobalt: { color: '#0B7D73', metalness: 0.36, roughness: 0.28, clearcoat: 0.44 },
      edgeColor: '#141A1D',
      edgeOpacity: 0.22,
      filamentColor: '#2E383D',
      filamentOpacity: 0.24,
      nodeColor: '#141A1D',
      accentNodeColor: '#5A49B8',
      fragmentColor: '#3F4A4F',
      keyLight: { color: '#FBFDFB', intensity: 2.55 },
      fillLight: { color: '#8C9EE0', intensity: 0.92 },
      rimLight: { color: '#D7F5F2', intensity: 1.45 },
      hemiTop: '#F7F9F6',
      hemiBottom: '#8B9492',
      hemiIntensity: 0.68,
      shadowOpacity: 0.22,
      exposure: 1.02,
    };
  }

  // Deep charcoal architectural gallery with electric teal & restrained violet accents
  return {
    bg: '#0D1114',
    fogColor: '#0D1114',
    fogDensity: 0.082,
    primary: { color: '#1F2A30', metalness: 0.6, roughness: 0.3, clearcoat: 0.32 },
    secondary: { color: '#CFD5D4', metalness: 0.64, roughness: 0.26, clearcoat: 0.34 },
    cobalt: { color: '#16A89B', metalness: 0.52, roughness: 0.24, clearcoat: 0.52 },
    edgeColor: '#E5ECEB',
    edgeOpacity: 0.18,
    filamentColor: '#B8C4C2',
    filamentOpacity: 0.22,
    nodeColor: '#E5ECEB',
    accentNodeColor: '#9C8BFF',
    fragmentColor: '#8B9CA0',
    keyLight: { color: '#F4FAFA', intensity: 2.9 },
    fillLight: { color: '#8D7DE8', intensity: 1.15 },
    rimLight: { color: '#7AE8DE', intensity: 1.75 },
    hemiTop: '#2E3F47',
    hemiBottom: '#080B0D',
    hemiIntensity: 0.62,
    shadowOpacity: 0.32,
    exposure: 1.1,
  };
}

/**
 * Constructs the complete Three.js KNOWSPHERE architectural sculpture group
 * plus reusable material handles for smooth theme switching & intro animation.
 */
export function buildKnowledgeArchitecture({ isMobile = false, theme = 'dark' } = {}) {
  const palette = getArchitecturePalette(theme);
  const surfaceTex = createSurfaceTexture();

  const root = new THREE.Group();
  const structureGroup = new THREE.Group();
  root.add(structureGroup);

  const materials = {
    primary: new THREE.MeshPhysicalMaterial({
      color: palette.primary.color,
      metalness: palette.primary.metalness,
      roughness: palette.primary.roughness,
      clearcoat: palette.primary.clearcoat,
      clearcoatRoughness: 0.35,
      roughnessMap: surfaceTex,
      bumpMap: surfaceTex,
      bumpScale: 0.008,
      side: THREE.DoubleSide,
    }),
    secondary: new THREE.MeshPhysicalMaterial({
      color: palette.secondary.color,
      metalness: palette.secondary.metalness,
      roughness: palette.secondary.roughness,
      clearcoat: palette.secondary.clearcoat,
      clearcoatRoughness: 0.28,
      roughnessMap: surfaceTex,
      bumpMap: surfaceTex,
      bumpScale: 0.006,
      side: THREE.DoubleSide,
    }),
    cobalt: new THREE.MeshPhysicalMaterial({
      color: palette.cobalt.color,
      metalness: palette.cobalt.metalness,
      roughness: palette.cobalt.roughness,
      clearcoat: palette.cobalt.clearcoat,
      clearcoatRoughness: 0.22,
      roughnessMap: surfaceTex,
      bumpMap: surfaceTex,
      bumpScale: 0.005,
      side: THREE.DoubleSide,
    }),
    edge: new THREE.LineBasicMaterial({
      color: palette.edgeColor,
      transparent: true,
      opacity: palette.edgeOpacity,
    }),
    filament: new THREE.LineBasicMaterial({
      color: palette.filamentColor,
      transparent: true,
      opacity: palette.filamentOpacity,
    }),
    node: new THREE.MeshStandardMaterial({
      color: palette.nodeColor,
      metalness: 0.72,
      roughness: 0.26,
    }),
    accentNode: new THREE.MeshStandardMaterial({
      color: palette.accentNodeColor,
      metalness: 0.55,
      roughness: 0.28,
    }),
    fragment: new THREE.MeshStandardMaterial({
      color: palette.fragmentColor,
      metalness: 0.6,
      roughness: 0.38,
      transparent: true,
      opacity: 0.9,
    }),
  };

  // 1. Extruded Architectural Ribbons + Crisp Drafting Edge Lines
  const ribbonSpecs = buildArchitecturalRibbonSpecs(isMobile);
  const ribbons = [];
  const curveAnchors = [];

  ribbonSpecs.forEach((spec, idx) => {
    const built = createArchitecturalRibbonGeometry(spec);
    const mesh = new THREE.Mesh(built.geometry, materials[spec.materialRole]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Fine drafting crease lines tracing ribbon geometry
    const edgeGeom = new THREE.EdgesGeometry(built.geometry, 26);
    const edgeLines = new THREE.LineSegments(edgeGeom, materials.edge);

    const ribbonGroup = new THREE.Group();
    ribbonGroup.add(mesh);
    ribbonGroup.add(edgeLines);
    structureGroup.add(ribbonGroup);

    // Collect sparse anchor coordinates along the ribbon spine
    const anchorCount = isMobile ? 5 : 8;
    const localAnchors = [];
    for (let a = 1; a <= anchorCount; a += 1) {
      const u = a / (anchorCount + 1);
      localAnchors.push(built.curve.getPointAt(u));
    }
    curveAnchors.push(localAnchors);

    ribbons.push({
      id: idx,
      group: ribbonGroup,
      mesh,
      edgeLines,
      geometry: built.geometry,
      totalIndices: built.totalIndices,
      delay: spec.delay,
      layer: spec.layer,
      baseRotY: 0,
    });
  });

  // 2. Precision Architectural Tension Filaments (linking ribbons across layers)
  const filamentPositions = [];
  const nodePositions = [];
  const accentNodePositions = [];

  // Cross-layer structural tension spans (inner <-> mid <-> outer)
  const layerPairs = [
    [0, 3],
    [1, 3],
    [2, 4],
    [0, 4],
    [3, 5],
    [4, 6],
    [1, 5],
    [2, 6],
  ];

  layerPairs.forEach(([aIdx, bIdx], pairIdx) => {
    const listA = curveAnchors[aIdx];
    const listB = curveAnchors[bIdx];
    const step = isMobile ? 2 : 1;
    for (let i = 0; i < Math.min(listA.length, listB.length); i += step) {
      const pa = listA[i];
      const pb = listB[(i + pairIdx) % listB.length];
      filamentPositions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);

      if (i % 2 === 0) {
        accentNodePositions.push(pa);
      } else {
        nodePositions.push(pb);
      }
    }
  });

  // Delicate architectural vertical datum lines inside the atrium
  const datumCount = isMobile ? 4 : 8;
  for (let i = 0; i < datumCount; i += 1) {
    const angle = (i / datumCount) * Math.PI * 2 + 0.3;
    const r = 0.62 + (i % 2) * 0.28;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const h = 1.6 + (i % 3) * 0.45;
    filamentPositions.push(x, -h, z, x, h, z);
  }

  const filamentGeom = new THREE.BufferGeometry();
  filamentGeom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(filamentPositions, 3)
  );
  const filaments = new THREE.LineSegments(filamentGeom, materials.filament);
  structureGroup.add(filaments);

  // 3. Precision Joinery Micro-Nodes (sharp octahedral pins, zero glowing spheres)
  const nodeGeom = new THREE.OctahedronGeometry(0.032, 0);
  const joineryNodes = new THREE.InstancedMesh(
    nodeGeom,
    materials.node,
    Math.max(1, nodePositions.length)
  );
  const dummy = new THREE.Object3D();
  nodePositions.forEach((pos, idx) => {
    dummy.position.copy(pos);
    dummy.rotation.set(idx * 0.4, idx * 0.7, 0);
    dummy.scale.setScalar(0.85 + (idx % 3) * 0.18);
    dummy.updateMatrix();
    joineryNodes.setMatrixAt(idx, dummy.matrix);
  });
  joineryNodes.instanceMatrix.needsUpdate = true;
  structureGroup.add(joineryNodes);

  const accentNodes = new THREE.InstancedMesh(
    nodeGeom,
    materials.accentNode,
    Math.max(1, accentNodePositions.length)
  );
  accentNodePositions.forEach((pos, idx) => {
    dummy.position.copy(pos);
    dummy.rotation.set(idx * 0.6, idx * 0.3, idx * 0.2);
    dummy.scale.setScalar(1.0 + (idx % 2) * 0.25);
    dummy.updateMatrix();
    accentNodes.setMatrixAt(idx, dummy.matrix);
  });
  accentNodes.instanceMatrix.needsUpdate = true;
  structureGroup.add(accentNodes);

  // 4. Fine Architectural Fragments (slender bevelled metallic slats emerging & aligning)
  const fragmentCount = isMobile ? 28 : 54;
  const fragmentGeom = new THREE.BoxGeometry(0.018, 0.018, 0.32);
  const fragments = new THREE.InstancedMesh(
    fragmentGeom,
    materials.fragment,
    fragmentCount
  );
  const fragmentSeeds = [];
  for (let i = 0; i < fragmentCount; i += 1) {
    const phi = i * 2.3999632;
    const elev = ((i / fragmentCount) - 0.5) * Math.PI * 0.85;
    const startR = 3.2 + (i % 5) * 0.68;
    const endR = 1.15 + (i % 4) * 0.36;

    fragmentSeeds.push({
      startPos: new THREE.Vector3(
        Math.cos(phi) * Math.cos(elev) * startR,
        Math.sin(elev) * startR * 0.72,
        Math.sin(phi) * Math.cos(elev) * startR
      ),
      endPos: new THREE.Vector3(
        Math.cos(phi) * Math.cos(elev) * endR,
        Math.sin(elev) * endR * 0.82,
        Math.sin(phi) * Math.cos(elev) * endR
      ),
      rot: new THREE.Euler(phi * 0.4, elev * 0.9, phi * 0.2),
      scale: 0.55 + (i % 4) * 0.28,
      delay: (i % 7) * 0.032,
      driftPhase: i * 0.77,
    });
  }
  root.add(fragments);

  // Helper to update fragment emergence progress (0 = scattered, 1 = integrated)
  const updateFragments = (progress, elapsedSec = 0) => {
    const tempVec = new THREE.Vector3();
    for (let i = 0; i < fragmentCount; i += 1) {
      const f = fragmentSeeds[i];
      const local = THREE.MathUtils.clamp((progress - f.delay) / (1 - f.delay), 0, 1);
      const eased = 1 - Math.pow(1 - local, 3);
      tempVec.lerpVectors(f.startPos, f.endPos, eased);

      // Gentle ambient drift in outer spatial field
      const drift = (1 - eased) * 0.14 + 0.015;
      tempVec.y += Math.sin(elapsedSec * 0.9 + f.driftPhase) * drift;
      tempVec.x += Math.cos(elapsedSec * 0.65 + f.driftPhase) * drift * 0.6;

      dummy.position.copy(tempVec);
      dummy.rotation.set(
        f.rot.x + (1 - eased) * 0.7,
        f.rot.y + elapsedSec * 0.08 * (1 - eased),
        f.rot.z
      );
      // Scale delicately down once locked inside structure so slats complement, never clutter
      const s = f.scale * (0.35 + 0.65 * Math.sin(Math.min(1, local * 1.15) * Math.PI * 0.5));
      dummy.scale.set(s, s, s * (0.7 + 0.5 * (1 - eased)));
      dummy.updateMatrix();
      fragments.setMatrixAt(i, dummy.matrix);
    }
    fragments.instanceMatrix.needsUpdate = true;
  };

  // Initialize fragments at their quiet resting architectural state
  updateFragments(1, 0);

  // 5. Subtle grounding shadow plane below the sculpture
  const shadowPlaneGeom = new THREE.CircleGeometry(4.5, 48);
  const shadowPlaneMat = new THREE.ShadowMaterial({
    opacity: palette.shadowOpacity,
  });
  const shadowPlane = new THREE.Mesh(shadowPlaneGeom, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -2.25;
  shadowPlane.receiveShadow = true;
  root.add(shadowPlane);

  // Helper to apply progressive ribbon draw-range during cinematic assembly
  const setAssemblyProgress = (progress, elapsedSec = 0) => {
    ribbons.forEach((ribbon) => {
      const local = THREE.MathUtils.clamp((progress - ribbon.delay) / 0.62, 0, 1);
      const eased = 1 - Math.pow(1 - local, 3);
      const drawCount = Math.floor((ribbon.totalIndices * eased) / 3) * 3;
      ribbon.geometry.setDrawRange(0, drawCount);
      ribbon.edgeLines.visible = eased > 0.14;
      ribbon.group.rotation.y = (1 - eased) * 0.24;
    });

    const filLocal = THREE.MathUtils.clamp((progress - 0.26) / 0.55, 0, 1);
    materials.filament.opacity = palette.filamentOpacity * filLocal;
    materials.edge.opacity = palette.edgeOpacity * THREE.MathUtils.clamp((progress - 0.18) / 0.5, 0, 1);

    const nodeScale = THREE.MathUtils.clamp((progress - 0.34) / 0.5, 0, 1);
    joineryNodes.visible = nodeScale > 0.05;
    accentNodes.visible = nodeScale > 0.05;
    updateFragments(THREE.MathUtils.clamp(progress * 1.12, 0, 1), elapsedSec);
  };

  // Apply dynamic theme switch without rebuilding geometry
  const applyTheme = (nextTheme) => {
    const next = getArchitecturePalette(nextTheme);
    materials.primary.color.set(next.primary.color);
    materials.primary.metalness = next.primary.metalness;
    materials.primary.roughness = next.primary.roughness;
    materials.primary.clearcoat = next.primary.clearcoat;

    materials.secondary.color.set(next.secondary.color);
    materials.secondary.metalness = next.secondary.metalness;
    materials.secondary.roughness = next.secondary.roughness;
    materials.secondary.clearcoat = next.secondary.clearcoat;

    materials.cobalt.color.set(next.cobalt.color);
    materials.cobalt.metalness = next.cobalt.metalness;
    materials.cobalt.roughness = next.cobalt.roughness;
    materials.cobalt.clearcoat = next.cobalt.clearcoat;

    materials.edge.color.set(next.edgeColor);
    materials.edge.opacity = next.edgeOpacity;
    materials.filament.color.set(next.filamentColor);
    materials.filament.opacity = next.filamentOpacity;
    materials.node.color.set(next.nodeColor);
    materials.accentNode.color.set(next.accentNodeColor);
    materials.fragment.color.set(next.fragmentColor);
    shadowPlaneMat.opacity = next.shadowOpacity;
    return next;
  };

  const dispose = () => {
    ribbons.forEach((ribbon) => {
      ribbon.geometry.dispose();
      ribbon.edgeLines.geometry.dispose();
    });
    filamentGeom.dispose();
    nodeGeom.dispose();
    fragmentGeom.dispose();
    shadowPlaneGeom.dispose();
    shadowPlaneMat.dispose();
    surfaceTex.dispose();
    Object.values(materials).forEach((mat) => mat.dispose());
  };

  return {
    root,
    structureGroup,
    ribbons,
    materials,
    setAssemblyProgress,
    updateFragments,
    applyTheme,
    dispose,
  };
}

/**
 * Adds a refined 3-point architectural studio lighting rig to a scene.
 */
export function createStudioLighting(scene, theme = 'dark') {
  const palette = getArchitecturePalette(theme);

  const hemi = new THREE.HemisphereLight(
    palette.hemiTop,
    palette.hemiBottom,
    palette.hemiIntensity
  );
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(
    palette.keyLight.color,
    palette.keyLight.intensity
  );
  keyLight.position.set(5.5, 6.2, 5.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 22;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(
    palette.fillLight.color,
    palette.fillLight.intensity
  );
  fillLight.position.set(-5.5, 1.5, 3.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(
    palette.rimLight.color,
    palette.rimLight.intensity
  );
  rimLight.position.set(-2.2, 3.4, -5.8);
  scene.add(rimLight);

  const applyTheme = (nextTheme) => {
    const next = getArchitecturePalette(nextTheme);
    hemi.color.set(next.hemiTop);
    hemi.groundColor.set(next.hemiBottom);
    hemi.intensity = next.hemiIntensity;
    keyLight.color.set(next.keyLight.color);
    keyLight.intensity = next.keyLight.intensity;
    fillLight.color.set(next.fillLight.color);
    fillLight.intensity = next.fillLight.intensity;
    rimLight.color.set(next.rimLight.color);
    rimLight.intensity = next.rimLight.intensity;
  };

  return { hemi, keyLight, fillLight, rimLight, applyTheme };
}
