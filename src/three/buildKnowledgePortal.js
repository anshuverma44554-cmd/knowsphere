import * as THREE from 'three';
import {
  createSurfaceTexture,
  getArchitecturePalette,
} from './buildKnowledgeArchitecture.js';

/**
 * Generates an extruded beveled architectural portal arch frame with an
 * elongated sculptural vault aperture (zero flat rectangles or torus rings).
 */
function createPortalFrameGeometry({ outerW, outerH, innerW, innerH, depth, archLift }) {
  const shape = new THREE.Shape();
  const hw = outerW * 0.5;
  const hh = outerH * 0.5;
  const ihw = innerW * 0.5;
  const ihh = innerH * 0.5;
  const cornerR = outerW * 0.055;
  const vaultBaseY = ihh - archLift * 1.1;

  // Single closed inverted-U arch contour (no hole overlap, crisp bevels everywhere)
  shape.moveTo(-hw, -hh);
  shape.lineTo(-hw, hh - cornerR);
  shape.quadraticCurveTo(-hw, hh, -hw + cornerR, hh);
  shape.lineTo(hw - cornerR, hh);
  shape.quadraticCurveTo(hw, hh, hw, hh - cornerR);
  shape.lineTo(hw, -hh);
  shape.lineTo(ihw, -hh);
  shape.lineTo(ihw, vaultBaseY);
  shape.bezierCurveTo(ihw, ihh * 0.96, ihw * 0.42, ihh * 1.04, 0, ihh * 1.04);
  shape.bezierCurveTo(-ihw * 0.42, ihh * 1.04, -ihw, ihh * 0.96, -ihw, vaultBaseY);
  shape.lineTo(-ihw, -hh);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 28,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

/* Deterministic PRNG for composed architectural composition */
function createSeededRandom(seed = 84211) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Samples anchor points along a portal arch perimeter so the floating
 * knowledge network morphs cleanly onto the actual architectural ribs.
 */
function samplePortalAnchor(frame, idx, totalPerFrame) {
  const u = idx / totalPerFrame;
  const ihw = frame.innerW * 0.5 + 0.24;
  const bottomY = -frame.outerH * 0.48;
  const topY = frame.innerH * 0.5 + 0.16;

  // Sweep symmetrically up left jamb -> vaulted crown -> down right jamb
  let x;
  let y;
  if (u < 0.34) {
    const s = u / 0.34;
    x = -ihw;
    y = bottomY + (topY * 0.42 - bottomY) * s;
  } else if (u < 0.66) {
    const s = (u - 0.34) / 0.32;
    const angle = Math.PI - s * Math.PI;
    x = Math.cos(angle) * ihw;
    y = topY * 0.42 + Math.sin(angle) * (topY * 0.58);
  } else {
    const s = (u - 0.66) / 0.34;
    x = ihw;
    y = topY * 0.42 - (topY * 0.42 - bottomY) * s;
  }

  // Apply the frame's slight Z twist
  const cosT = Math.cos(frame.twistZ);
  const sinT = Math.sin(frame.twistZ);
  return new THREE.Vector3(
    x * cosT - y * sinT,
    x * sinT + y * cosT + frame.posY,
    frame.z
  );
}

/**
 * Constructs the morphing 3D knowledge network -> monumental architectural
 * portal corridor, reusing KNOWSPHERE's studio PBR materials & textures.
 */
export function buildKnowledgePortal({ isMobile = false } = {}) {
  const palette = getArchitecturePalette('dark');
  const surfaceTex = createSurfaceTexture();
  surfaceTex.repeat.set(2.5, 2.5);

  const rand = createSeededRandom(31337);
  const root = new THREE.Group();

  // Shared refined PBR materials matching KNOWSPHERE architectural identity
  const matPrimary = new THREE.MeshPhysicalMaterial({
    color: palette.primary.color,
    metalness: 0.52,
    roughness: 0.34,
    clearcoat: 0.28,
    clearcoatRoughness: 0.32,
    roughnessMap: surfaceTex,
    bumpMap: surfaceTex,
    bumpScale: 0.008,
    transparent: true,
    opacity: 0,
  });

  const matSecondary = new THREE.MeshPhysicalMaterial({
    color: '#CBC6BB',
    metalness: 0.56,
    roughness: 0.32,
    clearcoat: 0.26,
    clearcoatRoughness: 0.3,
    roughnessMap: surfaceTex,
    bumpMap: surfaceTex,
    bumpScale: 0.007,
    transparent: true,
    opacity: 0,
  });

  const matCobalt = new THREE.MeshPhysicalMaterial({
    color: '#16A89B',
    metalness: 0.48,
    roughness: 0.24,
    clearcoat: 0.5,
    clearcoatRoughness: 0.2,
    roughnessMap: surfaceTex,
    bumpMap: surfaceTex,
    bumpScale: 0.006,
    transparent: true,
    opacity: 0,
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: '#ECE8DF',
    transparent: true,
    opacity: 0,
  });

  const roleMaterials = {
    primary: matPrimary,
    secondary: matSecondary,
    cobalt: matCobalt,
  };

  // 1. Seven receding monumental portal frames forming an architectural colonnade
  const frameConfigs = [
    { z: 1.6, outerW: 5.4, outerH: 5.2, innerW: 3.1, innerH: 3.9, depth: 0.22, archLift: 1.25, twistZ: -0.025, role: 'primary', delay: 0.0 },
    { z: -0.35, outerW: 4.9, outerH: 4.9, innerW: 2.8, innerH: 3.65, depth: 0.2, archLift: 1.18, twistZ: 0.02, role: 'secondary', delay: 0.07 },
    { z: -2.25, outerW: 4.55, outerH: 4.65, innerW: 2.55, innerH: 3.4, depth: 0.26, archLift: 1.12, twistZ: -0.015, role: 'cobalt', delay: 0.14 },
    { z: -4.25, outerW: 4.25, outerH: 4.45, innerW: 2.35, innerH: 3.2, depth: 0.2, archLift: 1.05, twistZ: 0.022, role: 'primary', delay: 0.2 },
    { z: -6.2, outerW: 4.05, outerH: 4.3, innerW: 2.2, innerH: 3.05, depth: 0.22, archLift: 0.98, twistZ: -0.018, role: 'secondary', delay: 0.26 },
    { z: -8.15, outerW: 3.9, outerH: 4.15, innerW: 2.1, innerH: 2.95, depth: 0.24, archLift: 0.92, twistZ: 0.012, role: 'cobalt', delay: 0.32 },
    { z: -10.1, outerW: 3.8, outerH: 4.05, innerW: 2.02, innerH: 2.86, depth: 0.26, archLift: 0.88, twistZ: 0, role: 'primary', delay: 0.38 },
  ].map((cfg) => ({
    ...cfg,
    posY: 0.18,
  }));

  const portalGroup = new THREE.Group();
  const portals = [];

  frameConfigs.forEach((cfg) => {
    const geom = createPortalFrameGeometry(cfg);
    // Clone material per portal so individual wave opacity animates smoothly
    const mat = roleMaterials[cfg.role].clone();
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = !isMobile;

    const edgesGeom = new THREE.EdgesGeometry(geom, 24);
    const localEdgeMat = edgeMat.clone();
    const edges = new THREE.LineSegments(edgesGeom, localEdgeMat);

    const group = new THREE.Group();
    group.position.set(0, cfg.posY, cfg.z);
    group.rotation.z = cfg.twistZ;
    group.add(mesh);
    group.add(edges);
    portalGroup.add(group);

    portals.push({
      cfg,
      group,
      mesh,
      geom,
      edgesGeom,
      mat,
      edgeMat: localEdgeMat,
    });
  });

  root.add(portalGroup);

  // 2. Grounded architectural floor plane & delicate perspective rails
  const floorGeom = new THREE.PlaneGeometry(34, 34);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#111A1E',
    metalness: 0.24,
    roughness: 0.72,
    transparent: true,
    opacity: 0,
  });
  const floor = new THREE.Mesh(floorGeom, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -2.02, -4.5);
  floor.receiveShadow = !isMobile;
  root.add(floor);

  // Subtle recessed architectural rail datum lines leading the eye through the portal
  const railCoords = [];
  [-1.65, -0.95, 0.95, 1.65].forEach((rx) => {
    railCoords.push(rx, -2.0, 5.5, rx, -2.0, -14.5);
  });
  frameConfigs.forEach((cfg) => {
    railCoords.push(-3.4, -2.0, cfg.z, 3.4, -2.0, cfg.z);
  });
  const railGeom = new THREE.BufferGeometry();
  railGeom.setAttribute('position', new THREE.Float32BufferAttribute(railCoords, 3));
  const railMat = new THREE.LineBasicMaterial({
    color: '#D8D4C9',
    transparent: true,
    opacity: 0,
  });
  const rails = new THREE.LineSegments(railGeom, railMat);
  root.add(rails);

  // 3. Soft horizon threshold glow panel at the far end of the portal corridor
  // (transitions gently toward the user's active theme color as camera approaches!)
  const horizonGeom = new THREE.PlaneGeometry(6.8, 6.2);
  const horizonMat = new THREE.MeshBasicMaterial({
    color: '#ECE9E2',
    transparent: true,
    opacity: 0,
  });
  const horizonPlane = new THREE.Mesh(horizonGeom, horizonMat);
  horizonPlane.position.set(0, 0.25, -13.4);
  root.add(horizonPlane);

  // 4. Knowledge Network Points (sharp precision octahedral markers, zero cartoon spheres)
  const pointsPerFrame = isMobile ? 14 : 24;
  const pointCount = frameConfigs.length * pointsPerFrame;
  const nodeData = [];

  for (let f = 0; f < frameConfigs.length; f += 1) {
    const cfg = frameConfigs[f];
    for (let i = 0; i < pointsPerFrame; i += 1) {
      const portalPos = samplePortalAnchor(cfg, i, pointsPerFrame);

      // Start as an intricate wide 3D spatial knowledge cloud
      const angle = rand() * Math.PI * 2;
      const spreadR = 1.1 + rand() * 3.8;
      const networkPos = new THREE.Vector3(
        Math.cos(angle) * spreadR,
        (rand() - 0.5) * 4.4,
        -9.5 + rand() * 12.2
      );

      // Assign restrained architectural accent role
      const isCobalt = rand() > 0.74;
      nodeData.push({
        networkPos,
        portalPos,
        curPos: networkPos.clone(),
        size: isCobalt ? 1.15 : 0.72 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
        delay: rand() * 0.18,
        isCobalt,
      });
    }
  }

  const nodeGeom = new THREE.OctahedronGeometry(0.032, 0);
  const neutralNodes = nodeData.filter((n) => !n.isCobalt);
  const cobaltNodes = nodeData.filter((n) => n.isCobalt);

  const neutralNodeMat = new THREE.MeshStandardMaterial({
    color: '#EAE6DC',
    metalness: 0.72,
    roughness: 0.26,
    transparent: true,
    opacity: 0,
  });
  const cobaltNodeMat = new THREE.MeshStandardMaterial({
    color: '#9C8BFF',
    metalness: 0.55,
    roughness: 0.28,
    transparent: true,
    opacity: 0,
  });

  const neutralMesh = new THREE.InstancedMesh(nodeGeom, neutralNodeMat, neutralNodes.length);
  const cobaltMesh = new THREE.InstancedMesh(nodeGeom, cobaltNodeMat, cobaltNodes.length);
  root.add(neutralMesh);
  root.add(cobaltMesh);

  // 5. Spatial Network Filaments connecting proximal knowledge nodes -> morphing into portal tension ribs
  const maxEdges = isMobile ? 165 : 310;
  const edgePairs = [];
  const distLimitSq = isMobile ? 6.8 : 5.4;

  // Spatial cloud connections
  for (let i = 0; i < nodeData.length && edgePairs.length < maxEdges * 0.65; i += 1) {
    let links = 0;
    for (let j = i + 1; j < nodeData.length && links < 2; j += 1) {
      if (nodeData[i].networkPos.distanceToSquared(nodeData[j].networkPos) < distLimitSq) {
        edgePairs.push([i, j]);
        links += 1;
      }
    }
  }

  // Sequential portal perimeter + cross-frame corridor links
  for (let f = 0; f < frameConfigs.length && edgePairs.length < maxEdges; f += 1) {
    const base = f * pointsPerFrame;
    for (let i = 0; i < pointsPerFrame - 1; i += 1) {
      if (edgePairs.length >= maxEdges) break;
      edgePairs.push([base + i, base + i + 1]);
    }
    if (f < frameConfigs.length - 1) {
      for (let i = 0; i < pointsPerFrame; i += 4) {
        if (edgePairs.length >= maxEdges) break;
        edgePairs.push([base + i, base + pointsPerFrame + i]);
      }
    }
  }

  const linePositions = new Float32Array(edgePairs.length * 6);
  const lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: '#CFCBC0',
    transparent: true,
    opacity: 0,
  });
  const networkLines = new THREE.LineSegments(lineGeom, lineMat);
  root.add(networkLines);

  const dummy = new THREE.Object3D();

  /**
   * Drives the full morphing state across normalized intro progress:
   * - pointReveal (0..1): Stage 1 fine points emerge
   * - edgeDraw (0..1):    Stage 2 network filaments connect
   * - morph (0..1):       Stage 3 spatial network transforms into portal
   * - portalBuild (0..1): Monumental beveled portal arches solidify
   * - horizonGlow (0..1): Soft threshold light leading into the target theme
   */
  const update = ({
    pointReveal,
    edgeDraw,
    morph,
    portalBuild,
    horizonGlow,
    targetTheme,
    elapsedSec,
  }) => {
    // Horizon color softly matches destination theme so reveal feels seamless
    horizonMat.color.set(targetTheme === 'light' ? '#ECE9E2' : '#17252A');
    horizonMat.opacity = horizonGlow * (targetTheme === 'light' ? 0.88 : 0.72);

    // Update node transforms (spatial cloud -> portal perimeter anchors)
    const nodeOpacity = pointReveal * (1 - Math.max(0, portalBuild - 0.6) * 0.55);
    neutralNodeMat.opacity = nodeOpacity * 0.92;
    cobaltNodeMat.opacity = nodeOpacity * 0.96;

    let nIdx = 0;
    let cIdx = 0;

    for (let i = 0; i < nodeData.length; i += 1) {
      const n = nodeData[i];
      const localMorph = THREE.MathUtils.clamp((morph - n.delay * 0.65) / (1 - n.delay * 0.65), 0, 1);
      const eased = localMorph < 0.5
        ? 4 * localMorph * localMorph * localMorph
        : 1 - Math.pow(-2 * localMorph + 2, 3) / 2;

      n.curPos.lerpVectors(n.networkPos, n.portalPos, eased);

      // Calm organic float fades as points anchor onto the architecture
      const drift = (1 - eased) * 0.14;
      const x = n.curPos.x + Math.sin(elapsedSec * 0.85 + n.phase) * drift;
      const y = n.curPos.y + Math.cos(elapsedSec * 0.75 + n.phase) * drift;
      const z = n.curPos.z;

      dummy.position.set(x, y, z);
      dummy.rotation.set(elapsedSec * 0.25 + n.phase, n.phase, 0);
      const s = n.size * (0.2 + 0.8 * pointReveal);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();

      if (n.isCobalt) {
        cobaltMesh.setMatrixAt(cIdx, dummy.matrix);
        cIdx += 1;
      } else {
        neutralMesh.setMatrixAt(nIdx, dummy.matrix);
        nIdx += 1;
      }
    }
    neutralMesh.instanceMatrix.needsUpdate = true;
    cobaltMesh.instanceMatrix.needsUpdate = true;

    // Update morphing filament vertex buffer & progressive draw range
    const posAttr = lineGeom.getAttribute('position');
    const arr = posAttr.array;
    for (let i = 0; i < edgePairs.length; i += 1) {
      const [aIdx, bIdx] = edgePairs[i];
      const a = nodeData[aIdx].curPos;
      const b = nodeData[bIdx].curPos;
      const offset = i * 6;
      arr[offset] = a.x;
      arr[offset + 1] = a.y;
      arr[offset + 2] = a.z;
      arr[offset + 3] = b.x;
      arr[offset + 4] = b.y;
      arr[offset + 5] = b.z;
    }
    posAttr.needsUpdate = true;
    const drawVertices = Math.floor(edgePairs.length * edgeDraw) * 2;
    lineGeom.setDrawRange(0, drawVertices);
    lineMat.opacity = edgeDraw * (0.34 - morph * 0.14);

    // Cascade solid architectural portal arches into existence as network locks
    portals.forEach((p) => {
      const local = THREE.MathUtils.clamp((portalBuild - p.cfg.delay) / 0.58, 0, 1);
      const eased = 1 - Math.pow(1 - local, 3);
      p.mat.opacity = eased;
      p.edgeMat.opacity = eased * 0.24;
      p.group.scale.setScalar(0.94 + 0.06 * eased);
      p.group.position.z = p.cfg.z - (1 - eased) * 0.45;
      p.group.visible = eased > 0.01;
    });

    floorMat.opacity = THREE.MathUtils.clamp((portalBuild - 0.08) / 0.6, 0, 1) * 0.92;
    railMat.opacity = THREE.MathUtils.clamp((portalBuild - 0.05) / 0.6, 0, 1) * 0.16;
  };

  const dispose = () => {
    portals.forEach((p) => {
      p.geom.dispose();
      p.edgesGeom.dispose();
      p.mat.dispose();
      p.edgeMat.dispose();
    });
    floorGeom.dispose();
    floorMat.dispose();
    railGeom.dispose();
    railMat.dispose();
    horizonGeom.dispose();
    horizonMat.dispose();
    nodeGeom.dispose();
    neutralNodeMat.dispose();
    cobaltNodeMat.dispose();
    lineGeom.dispose();
    lineMat.dispose();
    matPrimary.dispose();
    matSecondary.dispose();
    matCobalt.dispose();
    edgeMat.dispose();
    surfaceTex.dispose();
  };

  return {
    root,
    portalGroup,
    update,
    dispose,
  };
}
