import * as THREE from 'three/webgpu';

const CHECKPOINT_RACE = [
  new THREE.Vector3(-42, 0.2, 44),
  new THREE.Vector3(-60, 0.2, 110),
  new THREE.Vector3(0, 0.2, 130),
  new THREE.Vector3(60, 0.2, 95),
  new THREE.Vector3(60, 0.2, 44),
  new THREE.Vector3(0, 0.2, 24)
];

const DELIVERY_STOPS = [
  new THREE.Vector3(0, 0.2, 22),
  new THREE.Vector3(96, 0.2, 130),
  new THREE.Vector3(-92, 0.2, 44),
  new THREE.Vector3(0, 0.2, 24)
];

/**
 * Free-roam mini missions for earning cash ($):
 * 1. Baki Bulvarı Zaman Yarışı (Checkpoint Time Trial)
 * 2. VIP Ekspres Teslimat (Courier Run)
 * 3. Vice Drift Gösterisi (Stunt Drift Score Challenge)
 */
export class MissionSystem {
  constructor(engine, audioEngine, hud) {
    this.engine = engine;
    this.audio = audioEngine;
    this.hud = hud;

    this.cash = 2500;
    this.activeMission = null;
    this.beaconPos = new THREE.Vector3(0, 0.2, 37); // Right in front of Baki Binasi plaza
    this._nextMissionIndex = 0;

    this._createBeaconMesh();
  }

  _createBeaconMesh() {
    const track = (r) => this.engine.trackDisposable(r);
    this.beaconGroup = new THREE.Group();

    const ringGeo = track(new THREE.TorusGeometry(2.6, 0.14, 10, 32));
    ringGeo.rotateX(Math.PI / 2);
    this.ringMat = track(new THREE.MeshStandardMaterial({
      color: 0xffbe3b,
      emissive: new THREE.Color(0xffbe3b),
      emissiveIntensity: 3.0,
      roughness: 0.25
    }));
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.position.y = 0.25;

    const beamGeo = track(new THREE.CylinderGeometry(2.2, 2.2, 14, 24, 1, true));
    this.beamMat = track(new THREE.MeshBasicMaterial({
      color: 0xffbe3b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    }));
    this.beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamMesh.position.y = 7.0;

    this.beaconGroup.add(this.ringMesh, this.beamMesh);
    this.beaconGroup.position.copy(this.beaconPos);
    this.engine.scene.add(this.beaconGroup);
  }

  startNextMission() {
    const kind = this._nextMissionIndex % 3;
    this._nextMissionIndex++;

    if (kind === 0) {
      this.activeMission = {
        type: 'race',
        title: 'BAKİ ZAMAN YARIŞI',
        desc: 'Tüm kontrol noktalarından süre bitmeden geç!',
        waypoints: CHECKPOINT_RACE,
        step: 0,
        timer: 65,
        reward: 1500
      };
      this.beaconPos.copy(CHECKPOINT_RACE[0]);
      this._setBeaconColor(0x24e8ff);
    } else if (kind === 1) {
      this.activeMission = {
        type: 'delivery',
        title: 'VIP EKSPRES TESLİMAT',
        desc: 'Paketi teslim noktalarına ulaştır ve Baki Binasına dön!',
        waypoints: DELIVERY_STOPS,
        step: 0,
        timer: 75,
        reward: 1350
      };
      this.beaconPos.copy(DELIVERY_STOPS[0]);
      this._setBeaconColor(0xff4fd8);
    } else {
      this.activeMission = {
        type: 'drift',
        title: 'VICE DRİFT GÖSTERİSİ',
        desc: 'Space (El Freni) ile lastik yakarak 1800 drift puanı topla!',
        score: 0,
        targetScore: 1800,
        timer: 45,
        reward: 1400
      };
      this.beaconGroup.visible = false;
    }

    this.hud.showToast(`GÖREV BAŞLADI: ${this.activeMission.title}`);
  }

  _setBeaconColor(hex) {
    this.ringMat.color.setHex(hex);
    this.ringMat.emissive.setHex(hex);
    this.beamMat.color.setHex(hex);
    this.beaconGroup.visible = true;
  }

  getWaypointForMinimap() {
    if (this.activeMission && this.activeMission.type === 'drift') return null;
    return this.beaconPos;
  }

  update(dt, time, player) {
    this.beaconGroup.position.copy(this.beaconPos);
    this.ringMesh.scale.setScalar(1 + Math.sin(time * 4.5) * 0.08);
    this.beamMesh.rotation.y = time * 1.2;

    const pPos = player.position;

    if (!this.activeMission) {
      const dist = Math.hypot(pPos.x - this.beaconPos.x, pPos.z - this.beaconPos.z);
      if (dist < 3.4) {
        this.startNextMission();
      }
      return {
        title: 'SERBEST GÖREV HAZIR',
        desc: 'Baki Binası önündeki altın halkaya gir veya [N] tuşuna bas.',
        meta: `Mesafe: ${Math.round(dist)} m • Ödül: $1,350+`
      };
    }

    const m = this.activeMission;
    m.timer -= dt;
    if (m.timer <= 0) {
      this.hud.showToast('SÜRE DOLDU! GÖREV BAŞARISIZ');
      this.activeMission = null;
      this.beaconPos.set(0, 0.2, 37);
      this._setBeaconColor(0xffbe3b);
      return {
        title: 'GÖREV BAŞARISIZ',
        desc: 'Tekrar denemek için Baki Binası önündeki halkaya dön veya [N] bas.',
        meta: 'Hazır'
      };
    }

    if (m.type === 'drift') {
      const car = player.inVehicle;
      if (car && car.driftSlip > 0.48 && Math.abs(car.forwardSpeed) > 7) {
        m.score += Math.round(car.driftSlip * Math.abs(car.forwardSpeed) * dt * 16);
      }
      if (m.score >= m.targetScore) {
        this._completeMission(m);
      }
      return {
        title: m.title,
        desc: m.desc,
        meta: `Drift: ${Math.min(m.targetScore, m.score)} / ${m.targetScore} • ${Math.ceil(m.timer)} sn`
      };
    }

    // Waypoint missions (Race & Delivery)
    const target = m.waypoints[m.step];
    this.beaconPos.copy(target);
    const dist = Math.hypot(pPos.x - target.x, pPos.z - target.z);
    if (dist < 4.5) {
      m.step++;
      this.audio.playCashChime();
      if (m.step >= m.waypoints.length) {
        this._completeMission(m);
      } else {
        this.hud.showToast(`KONTROL NOKTASI ${m.step}/${m.waypoints.length}`);
      }
    }

    return {
      title: m.title,
      desc: `${m.desc} (${m.step + 1}/${m.waypoints.length})`,
      meta: `Mesafe: ${Math.round(dist)} m • Süre: ${Math.ceil(m.timer)} sn`
    };
  }

  _completeMission(m) {
    this.cash += m.reward;
    this.audio.playCashChime();
    this.hud.showToast(`GÖREV TAMAMLANDI! +$${m.reward.toLocaleString('en-US')}`);
    this.activeMission = null;
    this.beaconPos.set(0, 0.2, 37);
    this._setBeaconColor(0xffbe3b);
  }
}
