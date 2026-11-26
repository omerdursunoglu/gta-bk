/**
 * Unified input system for PC (Keyboard + Pointer Lock / Mouse Drag)
 * and Mobile/Tablet (auto-detected virtual joystick + right-side swipe + dynamic action buttons).
 */
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.pointerLocked = false;
    this._mouseDragging = false;
    this._mouseDown = false;
    this._weaponWheel = 0;
    this._lastMouseX = 0;
    this._lastMouseY = 0;

    // Touch state
    this.isTouchDevice =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchButtons = {
      sprint: false,
      jump: false,
      fire: false,
      gas: false,
      brake: false,
      drift: false,
      nitro: false,
      horn: false
    };

    this._joyTouchId = null;
    this._camTouchId = null;
    this._camLastX = 0;
    this._camLastY = 0;
    this._currentTouchMode = null;

    this._boundEvents = [];
    this._initKeyboardAndMouse();
    this._initTouch();
  }

  _listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    this._boundEvents.push({ target, event, handler, options });
  }

  _initKeyboardAndMouse() {
    this._listen(window, 'keydown', (e) => {
      const code = e.code;
      if (!this.keys.has(code)) {
        this.justPressed.add(code);
      }
      this.keys.add(code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
    });

    this._listen(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });

    this._listen(window, 'blur', () => {
      this.keys.clear();
      this._mouseDragging = false;
      this._mouseDown = false;
    });

    this._listen(this.canvas, 'mousedown', (e) => {
      if (this.isTouchDevice) return;
      if (e.button === 0) this._mouseDown = true;
      this._mouseDragging = true;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      if (!this.pointerLocked && this.canvas.requestPointerLock) {
        try {
          const p = this.canvas.requestPointerLock();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
      }
    });

    this._listen(window, 'mouseup', (e) => {
      if (e.button === 0) this._mouseDown = false;
      this._mouseDragging = false;
    });

    this._listen(window, 'wheel', (e) => {
      if (Math.abs(e.deltaY) > 4) {
        this._weaponWheel += e.deltaY > 0 ? 1 : -1;
      }
    }, { passive: true });

    this._listen(document, 'pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    this._listen(window, 'mousemove', (e) => {
      if (this.pointerLocked) {
        this.lookDeltaX += e.movementX;
        this.lookDeltaY += e.movementY;
      } else if (this._mouseDragging) {
        const dx = e.clientX - this._lastMouseX;
        const dy = e.clientY - this._lastMouseY;
        this._lastMouseX = e.clientX;
        this._lastMouseY = e.clientY;
        this.lookDeltaX += dx * 1.4;
        this.lookDeltaY += dy * 1.4;
      }
    });
  }

  _initTouch() {
    const touchOverlay = document.getElementById('touch-controls');
    const joyZone = document.getElementById('touch-joystick');
    const joyKnob = document.getElementById('joystick-knob');
    const camZone = document.getElementById('touch-camera');

    const activateTouchUI = () => {
      this.isTouchDevice = true;
      if (touchOverlay) touchOverlay.classList.add('active');
    };

    if (this.isTouchDevice) activateTouchUI();
    this._listen(window, 'touchstart', activateTouchUI, { passive: true, once: true });

    if (joyZone && joyKnob) {
      const updateJoy = (clientX, clientY) => {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const maxR = rect.width * 0.4;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.touchMoveX = dx / maxR;
        this.touchMoveY = -dy / maxR;
      };

      const resetJoy = () => {
        this._joyTouchId = null;
        this.touchMoveX = 0;
        this.touchMoveY = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      };

      this._listen(joyZone, 'touchstart', (e) => {
        e.preventDefault();
        if (this._joyTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this._joyTouchId = t.identifier;
          updateJoy(t.clientX, t.clientY);
        }
      }, { passive: false });

      this._listen(joyZone, 'touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === this._joyTouchId) updateJoy(t.clientX, t.clientY);
        }
      }, { passive: false });

      this._listen(joyZone, 'touchend', (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this._joyTouchId) resetJoy();
        }
      });
      this._listen(joyZone, 'touchcancel', resetJoy);
    }

    if (camZone) {
      this._listen(camZone, 'touchstart', (e) => {
        e.preventDefault();
        if (this._camTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this._camTouchId = t.identifier;
          this._camLastX = t.clientX;
          this._camLastY = t.clientY;
        }
      }, { passive: false });

      this._listen(camZone, 'touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === this._camTouchId) {
            this.lookDeltaX += (t.clientX - this._camLastX) * 1.9;
            this.lookDeltaY += (t.clientY - this._camLastY) * 1.6;
            this._camLastX = t.clientX;
            this._camLastY = t.clientY;
          }
        }
      }, { passive: false });

      const endCam = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this._camTouchId) this._camTouchId = null;
        }
      };
      this._listen(camZone, 'touchend', endCam);
      this._listen(camZone, 'touchcancel', endCam);
    }

    this.setTouchMode('foot');
  }

  setTouchMode(mode) {
    if (this._currentTouchMode === mode) return;
    this._currentTouchMode = mode;

    const container = document.getElementById('touch-buttons');
    if (!container) return;
    container.innerHTML = '';

    const defs = mode === 'vehicle'
      ? [
          { id: 'nitro', label: 'NİTRO', cls: 'accent', holdKey: 'nitro' },
          { id: 'gas', label: 'GAZ', cls: 'accent', holdKey: 'gas' },
          { id: 'drift', label: 'DRİFT', cls: '', holdKey: 'drift' },
          { id: 'brake', label: 'FREN', cls: 'danger', holdKey: 'brake' },
          { id: 'exhaust', label: 'EGZOZ', cls: '', tapCode: 'KeyG' },
          { id: 'horn', label: 'KORNA', cls: '', holdKey: 'horn' },
          { id: 'exit', label: 'İN [F]', cls: '', tapCode: 'KeyF' }
        ]
      : [
          { id: 'fire', label: 'ATEŞ', cls: 'danger', holdKey: 'fire' },
          { id: 'weapon', label: 'SİLAH', cls: 'accent', tapCode: 'KeyQ' },
          { id: 'sprint', label: 'KOŞ', cls: 'accent', holdKey: 'sprint' },
          { id: 'jump', label: 'ZIPLA', cls: '', holdKey: 'jump' },
          { id: 'cam', label: 'KAMERA', cls: '', tapCode: 'KeyC' },
          { id: 'enter', label: 'BİN [F]', cls: 'accent', tapCode: 'KeyF' }
        ];

    for (const def of defs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `touch-btn ${def.cls}`;
      btn.textContent = def.label;

      if (def.holdKey) {
        btn.addEventListener('touchstart', (e) => {
          e.preventDefault();
          this.touchButtons[def.holdKey] = true;
          btn.classList.add('pressed');
        }, { passive: false });
        const release = (e) => {
          e.preventDefault();
          this.touchButtons[def.holdKey] = false;
          btn.classList.remove('pressed');
        };
        btn.addEventListener('touchend', release, { passive: false });
        btn.addEventListener('touchcancel', release);
      } else if (def.tapCode) {
        btn.addEventListener('touchstart', (e) => {
          e.preventDefault();
          this.justPressed.add(def.tapCode);
          btn.classList.add('pressed');
        }, { passive: false });
        btn.addEventListener('touchend', () => btn.classList.remove('pressed'));
      }

      container.appendChild(btn);
    }
  }

  consumeJustPressed(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  consumeLookDelta() {
    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  consumeWeaponWheel() {
    const w = this._weaponWheel;
    this._weaponWheel = 0;
    return w;
  }

  isFiring() {
    return this._mouseDown || this.keys.has('KeyE') || this.touchButtons.fire;
  }

  getAxis() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;

    if (Math.abs(this.touchMoveX) > 0.08) x = this.touchMoveX;
    if (Math.abs(this.touchMoveY) > 0.08) y = this.touchMoveY;
    if (this.touchButtons.gas) y = 1;
    if (this.touchButtons.brake) y = -1;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  isSprintOrNitro() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ||
      this.touchButtons.sprint || this.touchButtons.nitro ||
      Math.hypot(this.touchMoveX, this.touchMoveY) > 0.92;
  }

  isJumpOrHandbrake() {
    return this.keys.has('Space') || this.touchButtons.jump || this.touchButtons.drift;
  }

  isHorn() {
    return this.keys.has('KeyH') || this.touchButtons.horn;
  }

  endFrame() {
    this.justPressed.clear();
  }

  dispose() {
    for (const item of this._boundEvents) {
      item.target.removeEventListener(item.event, item.handler, item.options);
    }
    this._boundEvents.length = 0;
  }
}
