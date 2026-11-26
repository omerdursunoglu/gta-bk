import { Engine } from './core/Engine.js';
import { Atmosphere } from './core/Atmosphere.js';
import { InputManager } from './core/InputManager.js';
import { AudioEngine } from './core/AudioEngine.js';
import { createProceduralTextureLibrary } from './graphics/ProceduralTextures.js';
import { WorldGrid } from './world/WorldGrid.js';
import { buildBakiLandmark } from './world/BakiLandmark.js';
import { buildOpenWorldCity } from './world/CityBuilder.js';
import { PlayerController } from './gameplay/PlayerController.js';
import { SpringArmCamera } from './gameplay/SpringArmCamera.js';
import { VehicleManager } from './gameplay/VehicleManager.js';
import { TrafficAI } from './gameplay/TrafficAI.js';
import { PedestrianAI } from './gameplay/PedestrianAI.js';
import { WantedSystem } from './gameplay/WantedSystem.js';
import { MissionSystem } from './gameplay/MissionSystem.js';
import { WeaponSystem } from './gameplay/WeaponSystem.js';
import { HUDManager } from './ui/HUDManager.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const loadingScreen = document.getElementById('loading-screen');
  const progressBar = document.getElementById('loading-progress');
  const statusEl = document.getElementById('loading-status');
  const enterBtn = document.getElementById('btn-enter-world');

  const setProgress = (pct, msg) => {
    if (progressBar) progressBar.style.width = `${pct}%`;
    if (statusEl) statusEl.textContent = msg;
  };

  const engine = new Engine(canvas);
  await engine.init(setProgress);

  setProgress(30, 'Prosedürel PBR dokular ve normal haritalar üretiliyor...');
  const textures = createProceduralTextureLibrary(engine);

  setProgress(44, 'Dinamik atmosfer, gökyüzü ve HDRI ışıklandırma kuruluyor...');
  const atmosphere = new Atmosphere(engine);

  setProgress(56, 'BAKİ BİNASI mimarisi ve açık dünya şehri inşa ediliyor...');
  const worldGrid = new WorldGrid();
  const landmark = buildBakiLandmark(engine, atmosphere, textures, worldGrid);
  engine.scene.add(landmark.group);

  const city = buildOpenWorldCity(engine, atmosphere, textures, worldGrid);
  engine.scene.add(city.group);

  setProgress(70, 'Karakter, araç fizikleri ve yapay zeka yükleniyor...');
  const input = new InputManager(canvas);
  const audio = new AudioEngine();
  const hud = new HUDManager(engine, atmosphere, audio, worldGrid);

  const player = new PlayerController(engine, worldGrid);
  const camRig = new SpringArmCamera(engine.camera, worldGrid);
  const vehicleManager = new VehicleManager(engine, atmosphere, worldGrid, audio);
  const trafficAI = new TrafficAI(vehicleManager, worldGrid, audio);
  const pedestrianAI = new PedestrianAI(engine, worldGrid);
  const wantedSystem = new WantedSystem(vehicleManager, worldGrid, hud);
  const missionSystem = new MissionSystem(engine, audio, hud);
  const weaponSystem = new WeaponSystem(engine, worldGrid, vehicleManager, pedestrianAI, wantedSystem, audio, camRig);
  weaponSystem.attachToPlayer(player);
  weaponSystem.onHitFeedback = (isKillOrExplode) => hud.triggerHitmarker(isKillOrExplode);
  vehicleManager.onExplodeCallback = (v) => {
    if (player.inVehicle === v) {
      player.exitVehicle(vehicleManager);
      input.setTouchMode('foot');
      hud.showToast('ARAÇ PATLADI! KENDİNİ DIŞARI ATTIN!');
    }
    weaponSystem.triggerExplosion(v.position, 11.5, v);
    hud.triggerHitmarker(true);
    if (v.isPolice) {
      wantedSystem.addCrime(1.8, 'POLİS ARACI İMHA EDİLDİ');
    } else {
      wantedSystem.addCrime(1.5, 'ARAÇ PATLATMA');
    }
  };
  hud.onWeaponSelect = (idx) => {
    weaponSystem.selectWeapon(idx);
    hud.showToast(`Silah: ${weaponSystem.getActiveWeapon().name}`);
  };
  hud.onEngineSelect = (profileId) => {
    audio.unlock();
    const profile = audio.setEngineProfile(profileId, true);
    if (profile) {
      hud.showToast(`Motor Sesi: ${profile.fullName}`);
    }
  };
  hud.onCameraCycle = () => {
    const modeName = camRig.cycleMode();
    hud.showToast(`Kamera: ${modeName}`);
  };
  hud.onReloadTap = () => {
    if (!player.inVehicle) {
      weaponSystem.reload();
    }
  };

  setProgress(86, 'HDRI yansımaları ve GPU shader ön derlemesi yapılıyor...');
  atmosphere.update(0.016, player.position);
  atmosphere.bakeEnvironmentNow();
  await engine.compileShaders();

  setProgress(100, 'Şehir hazır!');
  if (enterBtn) {
    enterBtn.style.display = 'block';
  }

  let started = false;
  const enterWorld = () => {
    if (started) return;
    started = true;
    audio.unlock();
    if (input.isTouchDevice) {
      hud.enterFullscreenSafe(true);
      hud.updateRadioStatus(audio.radioEnabled);
    }
    if (loadingScreen) loadingScreen.classList.add('hidden');
    hud.showToast('BAKİ BİNASI BÖLGESİNE HOŞ GELDİN');
  };

  if (enterBtn) {
    enterBtn.addEventListener('click', enterWorld);
  }
  window.addEventListener('keydown', (e) => {
    if (!started && (e.code === 'Enter' || e.code === 'Space')) {
      enterWorld();
    }
  });

  // Collision & Crime callback
  const handleVehicleCrash = (vA, vB, impactSpeed) => {
    const pCar = vehicleManager.playerVehicle;
    if (pCar && (vA === pCar || vB === pCar)) {
      audio.playCrash(Math.min(1, impactSpeed / 22));
      camRig.addShake(Math.min(0.45, impactSpeed * 0.015));
      pedestrianAI.triggerPanicNear(pCar.position, 18);

      const other = vA === pCar ? vB : vA;
      const hitPolice = !!(other && other.isPolice);
      if (hitPolice) {
        wantedSystem.addCrime(1.3, 'POLİS ARACINA ÇARPMA');
      } else if (other && impactSpeed > 11) {
        wantedSystem.addCrime(0.7, 'TRAFİK KAZASI');
      }
    }
  };

  let lastTime = performance.now();
  let totalTime = 0;
  let running = true;

  const frame = (now) => {
    if (!running) return;
    requestAnimationFrame(frame);

    const rawDt = (now - lastTime) * 0.001;
    lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    totalTime += dt;

    // Global action shortcuts
    if (input.consumeJustPressed('KeyC')) {
      const modeName = camRig.cycleMode();
      hud.showToast(`Kamera: ${modeName}`);
    }
    if (input.consumeJustPressed('KeyV')) {
      const p = atmosphere.cyclePreset();
      hud.showToast(`Atmosfer: ${p.name}`);
    }
    if (input.consumeJustPressed('KeyM')) {
      const on = audio.toggleRadio();
      hud.updateRadioStatus(on);
      hud.showToast(on ? 'Vice Synth FM Açıldı' : 'Radyo Kapatıldı');
    }
    if (input.consumeJustPressed('KeyN')) {
      missionSystem.startNextMission();
    }
    if (input.consumeJustPressed('KeyQ')) {
      weaponSystem.cycleWeapon(1);
      hud.showToast(`Silah: ${weaponSystem.getActiveWeapon().name}`);
    }
    if (player.inVehicle && input.consumeJustPressed('KeyG')) {
      audio.unlock();
      const profile = audio.cycleEngineProfile();
      if (profile) {
        hud.showToast(`Motor Sesi: ${profile.fullName}`);
      }
    }

    // Enter / Exit Vehicle [F]
    const nearestCar = !player.inVehicle ? vehicleManager.findNearestVehicle(player.position, 4.6) : null;
    input.setNearVehicle(!!nearestCar);
    if (!player.inVehicle) {
      input.setMobileWeaponLabel(weaponSystem.getActiveWeapon().shortName);
    }
    if (player.inVehicle) {
      hud.setPrompt(null);
      if (input.consumeJustPressed('KeyF')) {
        player.exitVehicle(vehicleManager);
        input.setTouchMode('foot');
      }
    } else if (nearestCar) {
      hud.setPrompt(input.isTouchDevice ? `${nearestCar.spec.name} — Araca Bin` : `[F] ${nearestCar.spec.name} — Araca Bin`);
      if (input.consumeJustPressed('KeyF')) {
        audio.unlock();
        const wasAI = nearestCar.isAI;
        player.enterVehicle(nearestCar);
        vehicleManager.setPlayerVehicle(nearestCar);
        audio.playEngineStart();
        input.setTouchMode('vehicle');

        if (nearestCar.isPolice) {
          wantedSystem.addCrime(2.0, 'POLİS ARACI ÇALMA');
        } else if (wasAI) {
          wantedSystem.addCrime(1.0, 'ARAÇ GASPI');
        }
      }
    } else {
      hud.setPrompt(null);
    }

    // Horn flag for pedestrian reaction & audio
    const hornPressed = !!(player.inVehicle && input.isHorn());
    player._hornPressed = hornPressed;

    // Update World & Gameplay Systems
    worldGrid.updateTrafficLights(dt);
    landmark.update(totalTime, player.position);
    city.update(totalTime);
    atmosphere.update(dt, player.position);

    player.update(dt, input, camRig.yaw, vehicleManager);
    weaponSystem.update(dt, input, player, camRig.yaw, camRig.pitch);
    vehicleManager.update(dt, totalTime, input, handleVehicleCrash);
    trafficAI.update(dt, player, handleVehicleCrash);
    pedestrianAI.update(dt, player, vehicleManager, () => {
      audio.playCrash(0.45);
      wantedSystem.addCrime(1.1, 'YAYAYA ÇARPMA');
    });
    wantedSystem.update(dt, player, handleVehicleCrash);
    const missionInfo = missionSystem.update(dt, totalTime, player);

    camRig.update(dt, input, player);

    // Update Web Audio API
    const pCar = player.inVehicle;
    if (pCar && pCar.isPolice) {
      pCar.sirenActive = hornPressed;
    }
    const effectivePoliceProximity = Math.max(
      wantedSystem.policeProximity,
      (pCar && pCar.isPolice && hornPressed) ? 0.85 : 0
    );
    audio.update(dt, {
      inVehicle: !!pCar,
      vehicleType: pCar ? pCar.type : null,
      speedRatio: pCar ? Math.abs(pCar.forwardSpeed) / pCar.spec.maxSpeed : 0,
      throttle: pCar ? Math.abs(input.getAxis().y) > 0.1 : false,
      nitro: pCar ? pCar.nitroActive : false,
      driftSlip: pCar ? pCar.driftSlip : 0,
      horn: hornPressed && !(pCar && pCar.isPolice),
      footSpeed: player.footSpeed,
      sprinting: player.sprinting,
      grounded: player.grounded,
      rainIntensity: atmosphere.rainIntensity,
      policeProximity: effectivePoliceProximity
    });

    // Update HUD & Minimap
    hud.update(dt, totalTime, {
      cash: missionSystem.cash,
      stars: wantedSystem.stars,
      policeProximity: wantedSystem.policeProximity,
      missionInfo,
      player,
      weaponSystem,
      roomName: !player.inVehicle ? landmark.getInteriorRoomName(player.position) : null,
      vehicles: vehicleManager.vehicles,
      waypoint: missionSystem.getWaypointForMinimap(),
      cameraYaw: camRig.yaw,
      engineProfile: audio.activeEngineProfile
    });

    engine.updatePerformance(rawDt);
    engine.render();
    input.endFrame();
  };

  requestAnimationFrame(frame);

  // Clean disposal against memory leaks
  window.addEventListener('beforeunload', () => {
    running = false;
    input.dispose();
    audio.dispose();
    engine.dispose();
  });
}

bootstrap().catch((err) => {
  console.error('GTA Baki Engine startup error:', err);
  const statusEl = document.getElementById('loading-status');
  if (statusEl) {
    statusEl.textContent = `Başlatma hatası: ${err.message || err}`;
    statusEl.style.color = '#ff6b81';
  }
});
