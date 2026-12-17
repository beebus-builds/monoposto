// ============================================================
// Input — keyboard + gamepad + touch, unified into a control
// state. One-shot actions (pit, camera, reset…) are consumed
// by the game via input.consume().
// ============================================================

export class Input {
  constructor() {
    this.state = {
      throttle: 0, brake: 0, steer: 0, handbrake: false,
    };
    this._keys = { throttle: false, brake: false, left: false, right: false, handbrake: false, drs: false };
    this._steerSmooth = 0;
    this._actions = {};        // one-shot action flags
    this._touch = { left: false, right: false, brake: false, throttle: false };
    this._gamepadIndex = null;
    this.enabled = true;
  }

  attach() {
    const keyMap = {
      ArrowUp: 'throttle', KeyW: 'throttle',
      ArrowDown: 'brake', KeyS: 'brake',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      Space: 'handbrake',
      ShiftLeft: 'drs', ShiftRight: 'drs',
    };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (keyMap[e.code]) e.preventDefault();
        return;
      }
      const k = keyMap[e.code];
      if (k) { this._keys[k] = true; e.preventDefault(); }
      switch (e.code) {
        case 'KeyC': this._actions.camera = true; break;
        case 'KeyR': this._actions.reset = true; break;
        case 'KeyP': this._actions.pit = true; break;
        case 'Escape': this._actions.pause = true; break;
        case 'KeyM': this._actions.mute = true; break;
        case 'Digit1': this._actions.compound = 'soft'; break;
        case 'Digit2': this._actions.compound = 'medium'; break;
        case 'Digit3': this._actions.compound = 'hard'; break;
        case 'Digit4': this._actions.compound = 'wet'; break;
        case 'Enter': this._actions.confirm = true; break;
      }
    });
    window.addEventListener('keyup', (e) => {
      const k = keyMap[e.code];
      if (k) { this._keys[k] = false; e.preventDefault(); }
    });
    window.addEventListener('gamepadconnected', (e) => { this._gamepadIndex = e.gamepad.index; });
    window.addEventListener('gamepaddisconnected', () => { this._gamepadIndex = null; });

    // touch buttons (mobile) — elements carry data-key
    if ('ontouchstart' in window) {
      const touch = document.getElementById('touch');
      if (touch) {
        touch.classList.remove('hidden');
        for (const btn of touch.querySelectorAll('button')) {
          const k = btn.dataset.key;
          const on = (e) => { e.preventDefault(); if (k in this._touch) this._touch[k] = true; else this._actions[k] = true; };
          const off = (e) => { e.preventDefault(); if (k in this._touch) this._touch[k] = false; };
          btn.addEventListener('touchstart', on);
          btn.addEventListener('touchend', off);
          btn.addEventListener('touchcancel', off);
          btn.addEventListener('mousedown', on);
          btn.addEventListener('mouseup', off);
          btn.addEventListener('mouseleave', off);
        }
      }
    }
  }

  /** Poll devices → control state. Call once per frame. */
  update(dt) {
    if (!this.enabled) {
      this.state.throttle = this.state.brake = this.state.steer = 0;
      this.state.drs = false;
      return this.state;
    }
    // digital target
    let steerTarget = 0;
    if (this._keys.left || this._touch.left) steerTarget -= 1;
    if (this._keys.right || this._touch.right) steerTarget += 1;

    // gamepad
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    if (this._gamepadIndex != null) gp = gps[this._gamepadIndex];
    else for (const g of gps) if (g) { gp = g; break; }
    let gpThrottle = 0, gpBrake = 0, gpDrs = false;
    if (gp) {
      const ax = gp.axes[0] || 0;
      if (Math.abs(ax) > 0.12) steerTarget = Math.max(-1, Math.min(1, ax * 1.4));
      gpThrottle = gp.buttons[7]?.value || (gp.buttons[0]?.pressed ? 1 : 0);
      gpBrake = gp.buttons[6]?.value || (gp.buttons[1]?.pressed ? 1 : 0);
      gpDrs = !!gp.buttons[5]?.pressed;   // RB / R1
      const btn = (i) => gp.buttons[i]?.pressed;
      if (btn(2)) this._actions.camera = true;
      if (btn(3)) this._actions.pit = true;
      if (btn(11)) this._actions.pause = true;
    }

    // smooth steering (rate-limited toward target, faster return to centre)
    const rate = steerTarget === 0 ? 9 : 6.5;
    this._steerSmooth += (steerTarget - this._steerSmooth) * Math.min(1, dt * rate);

    this.state.steer = Math.max(-1, Math.min(1,
      this._steerSmooth + (steerTarget !== this._steerSmooth && Math.abs(steerTarget) > 0 ? 0 : 0)));
    this.state.throttle = Math.max(this._keys.throttle || this._touch.throttle ? 1 : 0, gpThrottle);
    this.state.brake = Math.max(this._keys.brake || this._touch.brake ? 1 : 0, gpBrake);
    this.state.handbrake = this._keys.handbrake;
    this.state.drs = !!(this._keys.drs || this._touch.drs || gpDrs);
    return this.state;
  }

  /** Consume a one-shot action (returns value or falsy). */
  consume(action) {
    const v = this._actions[action];
    this._actions[action] = false;
    return v;
  }

  peek(action) { return this._actions[action]; }
  clearActions() { this._actions = {}; }
}