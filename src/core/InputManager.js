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
    this._nearVehicle = false;
    this._enterBtnEl = null;
    this._weaponLabelEl = null;
    this._activeWeaponShort = 'SİLAH';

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
      document.body.classList.add('is-touch');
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

  setNearVehicle(near) {
    const next = !!near;
    if (this._nearVehicle === next) return;
    this._nearVehicle = next;
    if (this._enterBtnEl) {
      this._enterBtnEl.classList.toggle('ctx-hidden', !next);
    }
  }

  setMobileWeaponLabel(shortName) {
    if (!shortName || this._activeWeaponShort === shortName) return;
    this._activeWeaponShort = shortName;
    if (this._weaponLabelEl) {
      this._weaponLabelEl.textContent = shortName;
    }
  }

  _buildTouchButton(def) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `touch-btn-${def.id}`;
    btn.className = `touch-btn ${def.cls || ''}`.trim();
    btn.setAttribute('aria-label', def.label);
    btn.innerHTML = `${def.icon}<span class="touch-btn-label">${def.label}</span>`;

    if (def.id === 'weapon') {
      this._weaponLabelEl = btn.querySelector('.touch-btn-label');
      if (this._activeWeaponShort) {
        this._weaponLabelEl.textContent = this._activeWeaponShort;
      }
    }
    if (def.id === 'enter') {
      this._enterBtnEl = btn;
      btn.classList.toggle('ctx-hidden', !this._nearVehicle);
    }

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
      btn.addEventListener('touchcancel', release, { passive: false });
    } else if (def.tapCode) {
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.justPressed.add(def.tapCode);
        btn.classList.add('pressed');
      }, { passive: false });
      const releaseTap = () => btn.classList.remove('pressed');
      btn.addEventListener('touchend', releaseTap);
      btn.addEventListener('touchcancel', releaseTap);
    }
    return btn;
  }

  setTouchMode(mode) {
    if (this._currentTouchMode === mode) return;
    this._currentTouchMode = mode;

    // Reset held touch buttons on mode switch so gas/fire don't stick
    for (const k of Object.keys(this.touchButtons)) {
      this.touchButtons[k] = false;
    }

    const container = document.getElementById('touch-buttons');
    if (!container) return;
    container.innerHTML = '';
    container.dataset.mode = mode;
    this._enterBtnEl = null;
    this._weaponLabelEl = null;

    const icons = {
      fire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
      jump: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
      weapon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l6-6 4 4 6-8"/><path d="M15 7h5v5"/></svg>',
      enter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-5H7L5 12v5z"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/></svg>',
      gas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
      brake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
      nitro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
      drift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c4-9 12-9 16 0"/><path d="M16 6l4 3-3 4"/></svg>',
      exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
      horn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
      exhaust: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>'
    };

    if (mode === 'vehicle') {
      const utilRow = document.createElement('div');
      utilRow.className = 'touch-util-row';
      [
        { id: 'exhaust', label: 'EGZOZ', cls: 'touch-mini-pill', icon: icons.exhaust, tapCode: 'KeyG' },
        { id: 'horn', label: 'KORNA', cls: 'touch-mini-pill', icon: icons.horn, holdKey: 'horn' },
        { id: 'exit', label: 'İN', cls: 'touch-mini-pill accent', icon: icons.exit, tapCode: 'KeyF' }
      ].forEach((d) => utilRow.appendChild(this._buildTouchButton(d)));
      container.appendChild(utilRow);

      const driveGrid = document.createElement('div');
      driveGrid.className = 'touch-drive-grid';
      [
        { id: 'drift', label: 'DRİFT', cls: 'touch-sm', icon: icons.drift, holdKey: 'drift' },
        { id: 'nitro', label: 'NİTRO', cls: 'touch-sm accent', icon: icons.nitro, holdKey: 'nitro' },
        { id: 'brake', label: 'FREN', cls: 'touch-md danger', icon: icons.brake, holdKey: 'brake' },
        { id: 'gas', label: 'GAZ', cls: 'touch-lg emerald', icon: icons.gas, holdKey: 'gas' }
      ].forEach((d) => driveGrid.appendChild(this._buildTouchButton(d)));
      container.appendChild(driveGrid);
    } else {
      const footGrid = document.createElement('div');
      footGrid.className = 'touch-foot-grid';
      [
        { id: 'enter', label: 'BİN', cls: 'touch-ctx-pill accent', icon: icons.enter, tapCode: 'KeyF' },
        { id: 'jump', label: 'ZIPLA', cls: 'touch-sm', icon: icons.jump, holdKey: 'jump' },
        { id: 'weapon', label: 'SİLAH', cls: 'touch-sm accent', icon: icons.weapon, tapCode: 'KeyQ' },
        { id: 'fire', label: 'ATEŞ', cls: 'touch-lg danger', icon: icons.fire, holdKey: 'fire' }
      ].forEach((d) => footGrid.appendChild(this._buildTouchButton(d)));
      container.appendChild(footGrid);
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
