import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useTheme } from '../hooks/useTheme.js';
import {
  createStudioEnvironment,
  createStudioLighting,
  getArchitecturePalette,
} from '../three/buildKnowledgeArchitecture.js';
import { buildKnowledgePortal } from '../three/buildKnowledgePortal.js';
import {
  INTRO_DURATIONS,
  clamp01,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  markIntroSeen,
  segmentProgress,
} from '../utils/intro.js';
import './CinematicIntro.css';

export function CinematicIntro({ variant = 'first', onBeginReveal, onComplete }) {
  const { resolvedTheme } = useTheme();
  const containerRef = useRef(null);
  const identityRef = useRef(null);
  const ruleRef = useRef(null);
  const subtitleRef = useRef(null);
  const progressBarRef = useRef(null);
  const beginRevealSentRef = useRef(false);
  const finishedRef = useRef(false);

  const [isExiting, setIsExiting] = useState(false);

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    markIntroSeen();
    if (!beginRevealSentRef.current) {
      beginRevealSentRef.current = true;
      onBeginReveal?.();
    }
    onComplete?.();
  }, [onBeginReveal, onComplete]);

  const handleSkip = useCallback(() => {
    setIsExiting(true);
    finishIntro();
  }, [finishIntro]);

  // Immediate Escape key exit so navigation is never blocked.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleSkip();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSkip]);

  // Reduced-motion manual replay: dignified static crossfade only.
  useEffect(() => {
    if (variant !== 'reduced') return undefined;

    const revealTimer = window.setTimeout(() => {
      if (!beginRevealSentRef.current) {
        beginRevealSentRef.current = true;
        setIsExiting(true);
        onBeginReveal?.();
      }
    }, 360);

    const doneTimer = window.setTimeout(() => {
      finishIntro();
    }, INTRO_DURATIONS.reduced);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(doneTimer);
    };
  }, [variant, onBeginReveal, finishIntro]);

  // Three.js Knowledge Network -> Monumental Architectural Portal -> Forward Camera Pass.
  useEffect(() => {
    if (variant === 'reduced') return undefined;

    const mount = containerRef.current;
    if (!mount) return undefined;

    const isMobile = window.innerWidth < 768;
    const isRepeat = variant === 'repeat';
    const duration = INTRO_DURATIONS[variant] || INTRO_DURATIONS.first;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      finishIntro();
      return undefined;
    }

    const palette = getArchitecturePalette('dark');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = palette.exposure + 0.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'intro-overlay__canvas';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E161A');
    scene.fog = new THREE.FogExp2('#0E161A', 0.072);

    const envRT = createStudioEnvironment(renderer, 'dark');
    scene.environment = envRT.texture;

    const aspect = window.innerWidth / window.innerHeight;
    const camera = new THREE.PerspectiveCamera(
      aspect < 0.85 ? 58 : isMobile ? 50 : 44,
      aspect,
      0.1,
      42
    );

    const lighting = createStudioLighting(scene, 'dark');
    lighting.keyLight.position.set(4.2, 6.4, 4.5);
    if (!isMobile) {
      lighting.keyLight.shadow.mapSize.set(2048, 2048);
      lighting.keyLight.shadow.normalBias = 0.025;
      lighting.keyLight.shadow.radius = 3;
      lighting.keyLight.shadow.camera.left = -6;
      lighting.keyLight.shadow.camera.right = 6;
      lighting.keyLight.shadow.camera.top = 6;
      lighting.keyLight.shadow.camera.bottom = -6;
      lighting.keyLight.shadow.camera.far = 26;
      lighting.keyLight.shadow.camera.updateProjectionMatrix();
    }
    lighting.rimLight.position.set(0, 3.2, -13.5);
    lighting.rimLight.intensity = 2.05;

    const portal = buildKnowledgePortal({ isMobile });
    scene.add(portal.root);

    // Subtle pointer parallax offset
    const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
    const handlePointerMove = (event) => {
      if (event.pointerType === 'touch') return;
      ptr.tx = (event.clientX / window.innerWidth - 0.5) * 2;
      ptr.ty = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const nextAspect = w / h;
      camera.aspect = nextAspect;
      camera.fov = nextAspect < 0.85 ? 58 : w < 768 ? 50 : 44;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Forward architectural dolly spline curving subtly into alignment through the colonnade
    const camCurve = new THREE.CatmullRomCurve3(
      isRepeat
        ? [
            new THREE.Vector3(0.75, 0.35, 5.4),
            new THREE.Vector3(0.18, 0.22, 0.2),
            new THREE.Vector3(-0.08, 0.16, -6.4),
            new THREE.Vector3(0, 0.18, -11.4),
          ]
        : [
            new THREE.Vector3(-1.35, 0.65, 7.6),
            new THREE.Vector3(-0.35, 0.42, 6.2),
            new THREE.Vector3(0.28, 0.28, 2.2),
            new THREE.Vector3(0.06, 0.2, -3.4),
            new THREE.Vector3(0, 0.18, -8.8),
            new THREE.Vector3(0, 0.18, -11.6),
          ],
      false,
      'centripetal',
      0.5
    );

    const camPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3(0, 0.18, -14);

    const startTime = performance.now();
    let rafId = 0;

    const animate = (now) => {
      if (finishedRef.current) return;

      const elapsed = now - startTime;
      const elapsedSec = elapsed * 0.001;
      const t = clamp01(elapsed / duration);

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${t.toFixed(4)})`;
      }

      // Smooth pointer parallax damping
      ptr.x += (ptr.tx - ptr.x) * 0.04;
      ptr.y += (ptr.ty - ptr.y) * 0.04;

      // Stage 1: Fine knowledge points emerge
      const pointReveal = isRepeat
        ? 0.72 + 0.28 * easeOutCubic(segmentProgress(t, 0, 0.2))
        : easeOutCubic(segmentProgress(t, 0.02, 0.2));

      // Stage 2: Intricate spatial network filaments connect
      const edgeDraw = isRepeat
        ? 0.7 + 0.3 * easeOutCubic(segmentProgress(t, 0, 0.28))
        : easeInOutCubic(segmentProgress(t, 0.1, 0.34));

      // Stage 3: Network transforms smoothly into monumental architectural portal
      const morph = isRepeat
        ? 0.65 + 0.35 * easeInOutCubic(segmentProgress(t, 0.02, 0.42))
        : easeInOutCubic(segmentProgress(t, 0.26, 0.56));

      const portalBuild = isRepeat
        ? 0.55 + 0.45 * easeOutCubic(segmentProgress(t, 0, 0.44))
        : easeInOutCubic(segmentProgress(t, 0.3, 0.64));

      // Subtle atmospheric light build as architecture forms
      const lightLift = isRepeat
        ? 0.88 + 0.12 * easeOutCubic(segmentProgress(t, 0, 0.25))
        : 0.42 + 0.58 * easeOutCubic(segmentProgress(t, 0.16, 0.55));
      lighting.keyLight.intensity = palette.keyLight.intensity * lightLift;
      lighting.rimLight.intensity = 2.05 * lightLift;

      // Horizon illumination eases toward destination theme right as camera exits portal
      const horizonGlow = easeInCubic(segmentProgress(t, isRepeat ? 0.64 : 0.74, 0.98));

      portal.update({
        pointReveal,
        edgeDraw,
        morph,
        portalBuild,
        horizonGlow,
        targetTheme: resolvedTheme,
        elapsedSec,
      });

      // Stage 4: Smooth cinematic forward camera travel through the portal corridor
      const camProgress = isRepeat
        ? easeInOutCubic(segmentProgress(t, 0, 0.98))
        : 0.22 * easeOutCubic(segmentProgress(t, 0, 0.44)) +
          0.78 * easeInOutCubic(segmentProgress(t, 0.38, 0.98));
      camCurve.getPointAt(clamp01(camProgress), camPos);

      camPos.x += ptr.x * 0.22;
      camPos.y += ptr.y * 0.14;
      camera.position.copy(camPos);
      lookTarget.set(ptr.x * 0.28, 0.18 - ptr.y * 0.18, camPos.z - 10);
      camera.lookAt(lookTarget);

      // Stage 5: KNOWSPHERE + tagline emerge cleanly inside the portal threshold
      const idIn = easeOutCubic(
        segmentProgress(t, isRepeat ? 0.14 : 0.54, isRepeat ? 0.42 : 0.72)
      );
      const idOut = easeInCubic(
        segmentProgress(t, isRepeat ? 0.72 : 0.84, 0.98)
      );
      const idOpacity = idIn * (1 - idOut);

      if (identityRef.current) {
        identityRef.current.style.opacity = idOpacity.toFixed(3);
        identityRef.current.style.transform = `translate3d(0, ${((1 - idIn) * 12 - idOut * 14).toFixed(2)}px, 0)`;
      }
      if (ruleRef.current) {
        ruleRef.current.style.transform = `scaleX(${idIn.toFixed(4)})`;
      }
      if (subtitleRef.current) {
        const subIn = easeOutCubic(
          segmentProgress(t, isRepeat ? 0.22 : 0.6, isRepeat ? 0.48 : 0.78)
        );
        subtitleRef.current.style.opacity = (subIn * (1 - idOut)).toFixed(3);
      }

      // Stage 6: Reveal the actual website smoothly as the portal completes
      const exitStart = isRepeat ? 0.72 : 0.83;
      if (t >= exitStart && !beginRevealSentRef.current) {
        beginRevealSentRef.current = true;
        setIsExiting(true);
        onBeginReveal?.();
      }

      renderer.render(scene, camera);

      if (t >= 1) {
        finishIntro();
        return;
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      portal.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [variant, resolvedTheme, onBeginReveal, finishIntro]);

  return (
    <div
      className={`intro-overlay${isExiting ? ' is-exiting' : ''}${variant === 'repeat' ? ' is-repeat' : ''}${variant === 'reduced' ? ' is-reduced' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label="KNOWSPHERE architectural portal introduction"
    >
      <div ref={containerRef} className="intro-overlay__stage" aria-hidden="true" />

      {/* Minimal atmospheric drafting frame */}
      <div className="intro-overlay__chrome" aria-hidden="true">
        <span className="intro-overlay__coord font-mono">KS // PORTAL</span>
        <span className="intro-overlay__coord font-mono">
          {variant === 'repeat' ? 'Return Threshold' : 'Spatial Threshold'}
        </span>
      </div>

      {/* Centered identity & requested tagline */}
      <div className="intro-overlay__center">
        <div
          ref={identityRef}
          className={`intro-overlay__identity${variant === 'reduced' ? ' is-static' : ''}`}
        >
          <h2 className="intro-overlay__title">KNOWSPHERE</h2>
          <span ref={ruleRef} className="intro-overlay__rule" aria-hidden="true" />
          <p ref={subtitleRef} className="intro-overlay__subtitle">
            Human Experience, Made Searchable and Traceable.
          </p>
        </div>
      </div>

      {/* Minimal hairline progress & non-blocking skip */}
      <div className="intro-overlay__footer">
        <div className="intro-overlay__progress" aria-hidden="true">
          <span ref={progressBarRef} className="intro-overlay__progress-fill" />
        </div>
        <button
          type="button"
          className="intro-overlay__skip font-mono"
          onClick={handleSkip}
        >
          Skip intro <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}
