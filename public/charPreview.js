/**
 * Snack Attack! — lobby character preview.
 *
 * A tiny three.js "turntable" that shows the currently selected cutie in 3D on
 * the right-hand side of the lobby. It reuses buildFighter() from arena3d.js, so
 * what you pick here is exactly the model you play as in the match.
 *
 * It stays lightweight on purpose: no shadows, no fog, one key light, a shared
 * renderer per page, capped pixel ratio, and it pauses when the tab is hidden or
 * the lobby is closed (mobile browsers kill background WebGL contexts).
 */
import * as THREE from 'three';
import { buildFighter } from './arena3d.js';

export class CharacterPreview {
  constructor(container) {
    this.container = container;
    this.model = null;
    this.visible = true;
    this.spin = 0;

    const canvas = document.createElement('canvas');
    canvas.id = 'charPreviewCanvas';
    canvas.setAttribute('aria-label', 'Preview of your selected character');
    container.appendChild(canvas);
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearAlpha(0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
    this.camera.position.set(0, 1.15, 3.1);
    this.camera.lookAt(0, 0.55, 0);

    // Warm cartoon lighting, no shadow map: a preview must never cost a frame.
    this.scene.add(new THREE.HemisphereLight(0xfff2f6, 0xffd6a5, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(2.5, 4, 3.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.1);
    rim.position.set(-3, 2, -2);
    this.scene.add(rim);

    // Soft pedestal so the critter doesn't float in a void.
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.15, 0.12, 40),
      new THREE.MeshStandardMaterial({ color: 0xffe3ec, roughness: 1 }),
    );
    disc.position.y = -0.09;
    this.scene.add(disc);
    this.pedestal = disc;

    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this._onVisibility = () => { this.visible = !document.hidden; };
    document.addEventListener('visibilitychange', this._onVisibility);

    this.resize();
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(container);
    window.addEventListener('resize', () => this.resize());

    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Swap in a character definition from the CHARACTERS list. */
  setCharacter({ emoji, color, food }) {
    if (this.model) {
      this.scene.remove(this.model);
      this.model.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    // buildFighter now renders a geometric face (emoji textures turn black on
    // systems without an emoji font). The chosen character still reads via the
    // body colour plus the emoji/name caption in the lobby HTML.
    const model = buildFighter({ emoji, color, food, name: null, isBot: false, isMe: false });
    model.userData.setDecorations(false);
    model.position.y = 0.06;
    model.userData.faceGroup.children.forEach(() => {});
    this.scene.add(model);
    this.model = model;

    // Little "pop" every time you pick a new cutie.
    this.popT = 0;
    this.popAmp = 1;
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 46 : 38; // tall/narrow boxes need a wider lens
    this.camera.updateProjectionMatrix();
  }

  frame() {
    this.timer.update();
    const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.05);
    // Render only while the lobby is on screen and the tab is visible.
    if (!this.visible || document.hidden || !this.model) return;

    this.spin += dt * 0.7;
    this.model.rotation.y = this.spin;
    // Gentle idle bob so it feels alive.
    this.model.position.y = 0.06 + Math.sin(this.spin * 2.2) * 0.03;

    // Selection pop: quick squash then settle (game-feel).
    if (this.popAmp > 0) {
      this.popT += dt;
      const k = Math.max(0, 1 - this.popT / 0.35);
      const s = 1 + Math.sin(k * Math.PI) * 0.16 * this.popAmp;
      this.model.scale.set(s, 1 + (1 - s) * 0.5, s);
      if (k <= 0) { this.popAmp = 0; this.model.scale.set(1, 1, 1); }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.timer.dispose();
    this.renderer.dispose();
  }
}
