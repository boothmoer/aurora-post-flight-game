// input.js — keyboard + mouse for AURORA POST.
// Flight keys are level-triggered (held), UI keys are edge-triggered
// (pressed this frame). Mouse steering: hold the button and offset from
// the press point, or simply move with mouse-steer enabled in settings.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 640, y: 360, down: false, clicked: false, wheel: 0 };
    this.steer = { pitch: 0, roll: 0, active: false };
    this.anyKey = false;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
      this.anyKey = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.steer.active = false;
    });

    const toGame = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
      };
    };

    this.canvas.addEventListener('pointermove', (e) => {
      const p = toGame(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      const p = toGame(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
      this.mouse.down = true;
      this.mouse.clicked = true;
      this.canvas.setPointerCapture?.(e.pointerId);
    });
    this.canvas.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
    this.canvas.addEventListener('pointercancel', () => {
      this.mouse.down = false;
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  hit(...codes) {
    return codes.some((c) => this.pressed.has(c));
  }

  /**
   * Current stick deflection -1..1 for pitch and roll, merging keyboard
   * and mouse. invertY flips pitch (flight-sim convention).
   */
  stick(invertY, mouseSteer) {
    let pitch = 0;
    let roll = 0;
    if (this.down('ArrowUp', 'KeyW')) pitch -= 1;
    if (this.down('ArrowDown', 'KeyS')) pitch += 1;
    if (this.down('ArrowLeft', 'KeyA')) roll -= 1;
    if (this.down('ArrowRight', 'KeyD')) roll += 1;

    this.steer.active = false;
    if (mouseSteer && this.mouse.down) {
      const dx = (this.mouse.x - 640) / 320;
      const dy = (this.mouse.y - 360) / 240;
      if (Math.abs(dx) > 0.04 || Math.abs(dy) > 0.04) {
        roll += Math.max(-1, Math.min(1, dx));
        pitch += Math.max(-1, Math.min(1, dy));
        this.steer.active = true;
      }
    }
    if (invertY) pitch = -pitch;
    if (this.down('Space')) {
      pitch = 0;
      roll = 0;
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
    };
  }

  yaw() {
    let y = 0;
    if (this.down('KeyQ')) y -= 1;
    if (this.down('KeyE')) y += 1;
    return y;
  }

  throttleDelta() {
    let d = 0;
    if (this.down('ShiftLeft', 'ShiftRight', 'Equal', 'NumpadAdd')) d += 1;
    if (this.down('ControlLeft', 'ControlRight', 'Minus', 'NumpadSubtract')) d -= 1;
    return d;
  }

  brake() {
    return this.down('KeyB');
  }

  /** Call once at the end of each frame to clear edge triggers. */
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
    this.mouse.wheel = 0;
    this.anyKey = false;
  }
}
