// flight.js — the AURORA POST flight model: throttle, pitch/roll/yaw,
// lift and stall, wind gusts, fuel burn, damage, graded landings and
// crash states. Arcade-honest rather than simulator-deep: every control
// does what a mail pilot expects, and the ground always has the last word.

import { clamp, forwardOf, lerp, wrapAngle } from './util.js';
import { heightAt, runwayDistance } from './terrain.js';

export const GEAR_HEIGHT = 2.4;

export class Flight {
  constructor(aircraft) {
    this.aircraft = aircraft;
    this.reset({ x: 0, y: 300, z: -900 }, 0, 60);
  }

  reset(pos, heading, speed) {
    this.pos = { ...pos };
    this.heading = heading;
    this.pitch = 0;
    this.roll = 0;
    this.speed = speed;
    this.throttle = 0.62;
    this.fuel = 1;
    this.damage = 0;
    this.gearDown = true;
    this.gearAnim = 1;
    this.onGround = false;
    this.crashed = false;
    this.splashed = false;
    this.stalled = false;
    this.verticalSpeed = 0;
    this.gForce = 1;
    this.propAngle = 0;
    this.touchdown = null; // last graded touchdown
    this.airborneTime = 0;
    this.distanceFlown = 0;
    this.shake = 0;
  }

  get altitude() {
    return this.pos.y;
  }

  get knots() {
    return this.speed * 1.944;
  }

  get feet() {
    return this.pos.y * 3.281;
  }

  get alive() {
    return !this.crashed && !this.splashed;
  }

  /**
   * Advance one step. controls: {pitch, roll, yaw, throttleDelta, brake}
   * wind: {x, z} m/s. Returns an array of event strings for sound/HUD.
   */
  update(dt, controls, wind, time) {
    const events = [];
    if (!this.alive) {
      this.speed = Math.max(0, this.speed - dt * 18);
      this.propAngle += dt * this.speed * 0.4;
      return events;
    }
    const ac = this.aircraft;
    const prevY = this.pos.y;
    const prevPos = { ...this.pos };

    // ------------------------------------------------------------ throttle
    this.throttle = clamp(this.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
    const fuelBurn = (0.25 + this.throttle * 1.15) / (ac.fuel * 60);
    if (!this.onGround || this.throttle > 0.05) this.fuel = Math.max(0, this.fuel - fuelBurn * dt);
    const power = this.fuel > 0 ? this.throttle : 0;
    if (this.fuel <= 0 && !this._fuelWarned) {
      this._fuelWarned = true;
      events.push('fuel-empty');
    }

    // --------------------------------------------------------------- speed
    const maxSpeed = ac.speed * 1.28;
    const targetSpeed = this.onGround
      ? power * maxSpeed * 1.02
      : ac.stall * 0.72 + power * (maxSpeed - ac.stall * 0.72);
    const gravityAccel = this.onGround ? 0 : -Math.sin(this.pitch) * 9.2;
    const accel = (targetSpeed - this.speed) * (this.onGround ? 0.32 : 0.22) + gravityAccel;
    this.speed = clamp(this.speed + accel * dt, 0, maxSpeed * 1.22);
    if (this.onGround && controls.brake) {
      this.speed = Math.max(0, this.speed - dt * 16);
    }
    if (this.onGround && this.gearAnim < 0.5) {
      this.speed = Math.max(0, this.speed - dt * 9); // belly scrape
    }

    // ------------------------------------------------------------- attitude
    const authority = clamp(this.speed / (ac.stall * 1.7), 0.25, 1.15);
    if (!this.onGround) {
      this.pitch += controls.pitch * dt * 0.85 * authority;
      // Gentle pitch stability toward the trimmed attitude for this power.
      const trim = (power - 0.55) * 0.14;
      if (Math.abs(controls.pitch) < 0.05) this.pitch = lerp(this.pitch, trim, dt * 0.55);
      this.pitch = clamp(this.pitch, -0.95, 0.8);

      const targetRoll = controls.roll * 1.18;
      const rollRate = 2.4 * ac.turn * authority;
      this.roll += clamp(targetRoll - this.roll, -rollRate * dt, rollRate * dt);
      if (Math.abs(controls.roll) < 0.05) this.roll = lerp(this.roll, 0, dt * 0.7);

      // Coordinated turn from bank, plus rudder.
      const turnRate = (Math.tan(clamp(this.roll, -1.25, 1.25)) * 9.2) / Math.max(this.speed, 18);
      this.heading = wrapAngle(this.heading + turnRate * dt * clamp(ac.turn, 0.7, 1.35));
      this.heading = wrapAngle(this.heading + controls.yaw * dt * 0.32 * authority);
      this.roll += controls.yaw * dt * 0.18;
      this.gForce = 1 / Math.max(0.42, Math.cos(this.roll));
    } else {
      // Ground handling: nosewheel steering, wings level.
      this.roll = lerp(this.roll, 0, dt * 6);
      const steer = (controls.roll * 0.6 + controls.yaw) * clamp(this.speed / 22, 0, 1);
      this.heading = wrapAngle(this.heading + steer * dt * 0.55);
      const rotate = this.speed > ac.stall * 1.04 && controls.pitch > 0.25;
      this.pitch = lerp(this.pitch, rotate ? 0.16 : 0.015, dt * 3.2);
      this.gForce = 1;
    }

    // ---------------------------------------------------------------- stall
    const wasStalled = this.stalled;
    this.stalled = !this.onGround && this.speed < ac.stall;
    if (this.stalled) {
      this.pitch = lerp(this.pitch, -0.42, dt * 1.6); // nose drops
      this.roll += Math.sin(time * 7.3) * dt * 0.35; // wing rock
      this.shake = Math.max(this.shake, 0.35);
      if (!wasStalled) events.push('stall');
    }

    // -------------------------------------------------------------- motion
    const fwd = forwardOf(this.heading, this.onGround ? 0 : this.pitch);
    let vx = fwd.x * this.speed;
    let vz = fwd.z * this.speed;
    let vy = this.onGround ? 0 : fwd.y * this.speed;
    if (!this.onGround) {
      // Lift shortfall below flying speed becomes sink.
      const liftRatio = clamp(this.speed / (ac.stall * 1.12), 0, 1);
      vy -= (1 - liftRatio) * 13;
      // Climb performance cap from the aircraft card.
      vy = clamp(vy, -34, ac.climb * (0.35 + power));
      vx += wind.x;
      vz += wind.z;
    }
    this.pos.x += vx * dt;
    this.pos.y += vy * dt;
    this.pos.z += vz * dt;
    this.verticalSpeed = dt > 0 ? (this.pos.y - prevY) / dt : 0;
    this.distanceFlown += Math.hypot(this.pos.x - prevPos.x, this.pos.z - prevPos.z);
    if (!this.onGround) this.airborneTime += dt;
    this.propAngle += dt * (6 + power * 46) * (this.fuel > 0 ? 1 : 0.25);
    this.shake = Math.max(0, this.shake - dt * 1.4);
    this.gearAnim = clamp(this.gearAnim + (this.gearDown ? dt * 1.4 : -dt * 1.4), 0, 1);

    // --------------------------------------------------------- ground contact
    const groundH = heightAt(this.pos.x, this.pos.z);
    const floorY = Math.max(groundH, 0) + GEAR_HEIGHT * this.gearAnim + (this.gearAnim < 0.5 ? 0.4 : 0);
    if (this.onGround) {
      this.pos.y = floorY;
      const canFly = this.speed > ac.stall * 1.06 && controls.pitch > 0.2;
      const ranOff = groundH < 0.5;
      if (canFly && !ranOff) {
        this.onGround = false;
        this.pitch = Math.max(this.pitch, 0.12);
        events.push('takeoff');
      } else if (ranOff && this.speed > 8) {
        // Rolled off the island into the sea.
        this.onGround = false;
        events.push('ran-off');
      }
    } else if (this.pos.y <= floorY && this.verticalSpeed <= 2.5) {
      this.pos.y = floorY;
      events.push(...this._touchDown(groundH, wind));
    }

    // Soft world boundary: a gentle headwind wall of weather.
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 6400) {
      const push = (r - 6400) * dt * 0.6;
      this.pos.x -= (this.pos.x / r) * push;
      this.pos.z -= (this.pos.z / r) * push;
      if (!this._boundaryWarned || time - this._boundaryWarned > 12) {
        this._boundaryWarned = time;
        events.push('boundary');
      }
    }
    return events;
  }

  _touchDown(groundH, wind) {
    const events = [];
    const sink = this.verticalSpeed;
    const onWater = groundH <= 0.5;

    if (onWater) {
      if (this.speed < 16 && sink > -3.5) {
        this.splashed = true;
        this.damage = Math.min(100, this.damage + 35 / this.aircraft.toughness);
        events.push('splash-soft');
      } else {
        this.splashed = true;
        this.crashed = true;
        this.damage = 100;
        events.push('splash');
      }
      this.shake = 1;
      return events;
    }

    // Find the strip we are over, if any, for alignment grading.
    let strip = null;
    // Imported lazily through terrain's registry to avoid a cycle in data.
    for (const rwy of this._runways || []) {
      const rd = runwayDistance(rwy, this.pos.x, this.pos.z);
      if (rd.dist < 420) {
        strip = { rwy, rd };
        break;
      }
    }
    const alignment = strip
      ? Math.abs(wrapAngle(this.heading - strip.rwy.heading)) < Math.PI / 2
        ? Math.abs(wrapAngle(this.heading - strip.rwy.heading))
        : Math.abs(wrapAngle(this.heading - strip.rwy.heading - Math.PI))
      : Math.PI / 2;

    const hard = sink < -6.5;
    const veryHard = sink < -10.5;
    const tooFast = this.speed > this.aircraft.stall * 2.35;
    const banked = Math.abs(this.roll) > 0.55;

    if (veryHard || (hard && banked) || (tooFast && sink < -4)) {
      this.crashed = true;
      this.damage = 100;
      this.shake = 1;
      events.push('crash');
      return events;
    }

    this.onGround = true;
    this.pitch = Math.min(this.pitch, 0.05);
    const grade = gradeLanding({
      sink,
      speed: this.speed,
      stall: this.aircraft.stall,
      alignment,
      centreOffset: strip ? Math.abs(strip.rd.across) : 999,
      onStrip: Boolean(strip && strip.rd.onStrip),
      gearDown: this.gearAnim > 0.6,
      crosswind: Math.abs(wind.x * Math.cos(this.heading) - wind.z * Math.sin(this.heading)),
    });
    this.touchdown = { ...grade, sink, speed: this.speed, at: performance.now() };
    let hurt = 0;
    if (sink < -4.5) hurt += (-sink - 4.5) * 7;
    if (!grade.onStrip) hurt += 9; // rough field
    if (this.gearAnim <= 0.6) hurt += 26; // belly landing
    if (banked) hurt += 12;
    hurt /= this.aircraft.toughness;
    this.damage = Math.min(100, this.damage + hurt);
    this.shake = clamp(0.25 + Math.max(0, -sink - 2) * 0.12, 0.25, 1);
    events.push(hurt > 14 ? 'touchdown-hard' : 'touchdown');
    if (this.damage >= 100) {
      this.crashed = true;
      events.push('crash');
    }
    return events;
  }

  attachRunways(runways) {
    this._runways = runways;
  }

  toggleGear() {
    if (this.onGround) return false;
    this.gearDown = !this.gearDown;
    return true;
  }

  repair(amount = 100) {
    this.damage = Math.max(0, this.damage - amount);
  }

  refuel() {
    this.fuel = 1;
    this._fuelWarned = false;
  }
}

/** Score a touchdown 0..100 with human-readable notes for the debrief. */
export function gradeLanding({ sink, speed, stall, alignment, centreOffset, onStrip, gearDown, crosswind = 0 }) {
  const notes = [];
  let score = 100;

  const sinkPenalty = clamp((-sink - 1.2) * 9, 0, 46);
  score -= sinkPenalty;
  notes.push(sink > -1.6 ? 'Feather-soft touchdown' : sink > -3.2 ? 'Firm arrival' : sink > -5.5 ? 'Heavy thump' : 'Arrived like a sack of coal');

  const ideal = stall * 1.28;
  const speedPenalty = clamp(Math.abs(speed - ideal) * 0.85, 0, 26);
  score -= speedPenalty;
  notes.push(speed < ideal - 4 ? 'Slow and mushing' : speed > ideal + 9 ? 'Hot over the fence' : 'On-speed over the fence');

  const alignDeg = (alignment * 180) / Math.PI;
  score -= clamp(alignDeg * 0.75, 0, 22);
  notes.push(alignDeg < 4 ? 'Straight down the strip' : alignDeg < 12 ? 'Slightly crooked' : 'Sideways — the tyres object');

  if (onStrip) {
    score -= clamp(centreOffset * 0.22, 0, 10);
    notes.push(centreOffset < 7 ? 'On the centreline' : 'Off the centreline');
  } else {
    score -= 16;
    notes.push('Not on a strip at all');
  }

  if (!gearDown) {
    score -= 30;
    notes.push('Gear up! The belly took the landing');
  }
  if (crosswind > 6) notes.push(`Crosswind ${crosswind.toFixed(0)} m/s, well held`);

  score = clamp(Math.round(score), 0, 100);
  const label = score >= 92 ? 'S — Postmaster'
    : score >= 80 ? 'A — First-class'
    : score >= 65 ? 'B — Air mail'
    : score >= 50 ? 'C — Second class'
    : score >= 35 ? 'D — Surface mail'
    : 'E — Returned to sender';
  return { score, label, notes, onStrip };
}
