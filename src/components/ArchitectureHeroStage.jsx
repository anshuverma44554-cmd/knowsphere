import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useTheme } from '../hooks/useTheme.js';
import {
  buildKnowledgeArchitecture,
  createStudioEnvironment,
  createStudioLighting,
  getArchitecturePalette,
} from '../three/buildKnowledgeArchitecture.js';
import { prefersReducedMotion } from '../utils/intro.js';
import './ArchitectureHeroStage.css';

// Spatial beacon coordinates positioned gracefully over the right-side sculpture mass
const NODE_ANCHORS = [
  { x: 63, y: 27 },
  { x: 84, y: 31 },
  { x: 81, y: 63 },
  { x: 58, y: 68 },
  { x: 74, y: 19 },
  { x: 70, y: 78 },
];

function ArchitecturalFallback() {
  return (
    <svg
      className="world-stage__fallback"
      viewBox="0 0 1200 760"
      fill="none"
      role="img"
      aria-label="Architectural ribbon elevation representing interconnected human knowledge"
    >
      <path
        d="M520 560C570 250 860 120 1070 280C1180 365 1110 560 830 610"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.28"
      />
      <path
        d="M590 220C720 130 980 200 1040 420C1090 590 840 700 620 580"
        stroke="var(--accent-primary-text)"
        strokeWidth="1.6"
        opacity="0.65"
      />
      <path
        d="M680 650C610 380 730 170 980 140"
        stroke="var(--accent-ai-text)"
        strokeWidth="1"
        opacity="0.45"
      />
    </svg>
  );
}

export function ArchitectureHeroStage({ entries = [], onSelectEntry }) {
  const { resolvedTheme } = useTheme();
  const wrapperRef = useRef(null);
  const mountRef = useRef(null);
  const themeControllerRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredId, setHoveredId] = useState(null);

  // Strictly real fetched entries only — zero invented nodes
  const interactiveNodes = useMemo(
    () =>
      entries.slice(0, NODE_ANCHORS.length).map((entry, idx) => ({
        entry,
        ...NODE_ANCHORS[idx],
      })),
    [entries]
  );

  useEffect(() => {
    const mount = mountRef.current;
    const wrapper = wrapperRef.current;
    if (!mount || !wrapper) return undefined;

    const isMobile = window.innerWidth < 768;
    const reduceMotion = prefersReducedMotion();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const initialPalette = getArchitecturePalette(resolvedTheme);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initialPalette.exposure + 0.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'world-stage__canvas';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(initialPalette.fogColor, initialPalette.fogDensity * 0.58);

    let envRT = createStudioEnvironment(renderer, resolvedTheme);
    scene.environment = envRT.texture;

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 42);

    const lighting = createStudioLighting(scene, resolvedTheme);
    const arch = buildKnowledgeArchitecture({ isMobile, theme: resolvedTheme });
    arch.setAssemblyProgress(1, 0);
    scene.add(arch.root);

    // Position sculpture asymmetrically to the right on wide viewports for commanding composition
    const applyLayout = (w, h) => {
      const mobile = w < 900;
      const offsetX = mobile ? 0 : 1.75;
      const offsetY = mobile ? -0.35 : -0.05;
      const scale = mobile ? 0.86 : 1.18;
      const dist = mobile ? 8.6 : 7.35;

      arch.root.position.set(offsetX, offsetY, 0);
      arch.root.scale.setScalar(scale);
      camera.aspect = w / h;
      camera.fov = mobile ? 48 : 39;
      camera.position.set(0.35, 0.95, dist);
      camera.lookAt(offsetX * (mobile ? 0 : 0.38), 0, 0);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
    };

    applyLayout(width, height);
    arch.structureGroup.rotation.set(0.14, 0.38, 0.04);

    themeControllerRef.current = (nextTheme) => {
      const next = arch.applyTheme(nextTheme);
      lighting.applyTheme(nextTheme);
      scene.fog.color.set(next.fogColor);
      scene.fog.density = next.fogDensity * 0.58;
      renderer.toneMappingExposure = next.exposure + 0.04;

      const prevEnv = envRT;
      envRT = createStudioEnvironment(renderer, nextTheme);
      scene.environment = envRT.texture;
      prevEnv.dispose();

      renderer.render(scene, camera);
    };

    const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
    const handlePointerMove = (event) => {
      if (reduceMotion || event.pointerType === 'touch') return;
      ptr.tx = (event.clientX / window.innerWidth - 0.5) * 2;
      ptr.ty = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let scrollProgress = 0;
    const handleScroll = () => {
      scrollProgress = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.95)));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });

    const handleResize = () => {
      applyLayout(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
      renderer.render(scene, camera);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    let isVisible = true;
    const visibilityObserver = new IntersectionObserver(
      (obs) => {
        isVisible = obs[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 }
    );
    visibilityObserver.observe(wrapper);

    let tabVisible = document.visibilityState !== 'hidden';
    const handleVisibilityChange = () => {
      tabVisible = document.visibilityState !== 'hidden';
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    renderer.render(scene, camera);

    let rafId = 0;
    const startTime = performance.now();

    if (!reduceMotion) {
      const tick = (now) => {
        rafId = window.requestAnimationFrame(tick);
        if (!isVisible || !tabVisible) return;

        const sec = (now - startTime) * 0.001;
        const w = mount.clientWidth || window.innerWidth;
        const mobile = w < 900;
        const baseDist = mobile ? 8.6 : 7.35;
        const targetX = mobile ? 0 : 0.66;

        ptr.x += (ptr.tx - ptr.x) * 0.038;
        ptr.y += (ptr.ty - ptr.y) * 0.038;

        // Scroll choreography: gentle rotation + pull into the architectural layers
        arch.structureGroup.rotation.y =
          0.38 + sec * 0.12 + ptr.x * 0.28 + scrollProgress * 0.68;
        arch.structureGroup.rotation.x =
          0.14 + Math.sin(sec * 0.42) * 0.04 + ptr.y * 0.16 + scrollProgress * 0.24;
        arch.updateFragments(1, sec);

        camera.position.x = 0.35 + Math.sin(sec * 0.25) * 0.28 + ptr.x * 0.55;
        camera.position.y = 0.95 + Math.cos(sec * 0.2) * 0.18 - ptr.y * 0.32 - scrollProgress * 0.55;
        camera.position.z = baseDist - scrollProgress * 1.35;
        camera.lookAt(targetX, -scrollProgress * 0.15, 0);

        renderer.render(scene, camera);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      themeControllerRef.current = null;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', handleScroll);
      arch.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    themeControllerRef.current?.(resolvedTheme);
  }, [resolvedTheme]);

  return (
    <div
      className="world-stage"
      ref={wrapperRef}
      aria-label="Full-bleed interactive 3D knowledge network world"
    >
      {webglFailed ? (
        <ArchitecturalFallback />
      ) : (
        <div ref={mountRef} className="world-stage__viewport" />
      )}

      {/* Soft directional scrim ensures sharp typography contrast over the left side */}
      <div className="world-stage__scrim" aria-hidden="true" />

      {/* Live interactive entry beacons mapped strictly to stored records (desktop/tablet) */}
      {interactiveNodes.length > 0 && (
        <div className="world-stage__nodes" role="group" aria-label="Live knowledge beacons">
          {interactiveNodes.map(({ entry, x, y }) => {
            const isHovered = hoveredId === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                className={`world-beacon${isHovered ? ' is-hovered' : ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                aria-label={`Inspect ${entry.title} (${entry.category})`}
                onMouseEnter={() => setHoveredId(entry.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(entry.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => onSelectEntry?.(entry)}
              >
                <span className="world-beacon__pulse" aria-hidden="true" />
                <span className="world-beacon__core" aria-hidden="true" />
                {isHovered && (
                  <span className="world-beacon__tip" role="tooltip">
                    <span className="world-beacon__tip-cat font-mono">
                      {entry.category}
                    </span>
                    <span className="world-beacon__tip-title">{entry.title}</span>
                    <span className="world-beacon__tip-hint font-mono">
                      Click to inspect →
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
