import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { AppSettings } from '../../../core/services/app-settings';

/** One particle of a burst: a short streak that slows under drag, falls under
 *  gravity, and fades out. */
interface Particle {
  x: number;
  y: number;
  vx: number; // px per 60fps frame
  vy: number;
  hue: number;
  age: number; // ms
  life: number; // ms
}

/** A rising shell: launched from below the viewport's bottom edge, wobbling
 *  slightly as it climbs, exploding into a canopy at its target height. */
interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  hue: number;
  /** The recent positions the trail is drawn from (oldest first). */
  trail: Array<{ x: number; y: number }>;
}

/** The show: seven shells launched at these offsets (ms from the start), each
 *  rising ~0.8s and bursting — over in ~6s, after which the canvas empties
 *  and the loop stops. */
const LAUNCH_OFFSETS_MS = [0, 420, 900, 1400, 1950, 2550, 3300];

/** Burst hues (degrees on the HSL wheel) — the app's celebration green and
 *  gold lead, with three accents so a single show never looks one-note. */
const HUES = [120, 45, 205, 20, 315];

/** The show always ends by this elapsed time (ms), stragglers or not. */
const HARD_STOP_MS = 7000;

// Physics integrate per 60fps frame (`dt / (1000/60)` step units), so the
// motion reads the same on any refresh rate.
const GRAVITY = 0.055; // px per step² — pulls canopies down
const DRAG = 0.985; // velocity kept per step — shells and canopies slow
const TRAIL_LENGTH = 9;

/** The celebration's escalation: fireworks across the whole viewport, played
 *  when the solve view's `celebrating` binding turns on (the completion
 *  assessment says `solved`) and taken down with it — the same lifecycle as
 *  the board's wave, so clearing and refilling the last cell replays both.
 *  A fixed, pointer-transparent veil (see the SCSS): a moment, not an
 *  interface. The sound is a fanfare — a real recording (Pixabay: "Success
 *  Fanfare Trumpets", Pixabay Content License), played through an <audio>
 *  element when the message appears, and gated by the settings' sound-effects
 *  toggle (on by default). `prefers-reduced-motion` stills the show; the
 *  fanfare rides with the message, so it plays either way — the card and the
 *  stilled wave remain. */
@Component({
  selector: 'app-fireworks',
  templateUrl: './fireworks.html',
  styleUrl: './fireworks.scss',
})
export class FireworksComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') private readonly canvasRef?: ElementRef<HTMLCanvasElement>;

  private readonly settings = inject(AppSettings);

  private ctx: CanvasRenderingContext2D | null = null;
  private rafId = 0;
  private particles: Particle[] = [];
  private rockets: Rocket[] = [];
  private nextLaunch = 0;
  private startTime = 0;
  private lastTime = 0;
  private width = 0;
  private height = 0;

  /** The fanfare recording, alive for the duration of the show — paused and
   *  dropped on destroy, so a dismissed celebration never leaves brass
   *  playing in the room. */
  private fanfare: HTMLAudioElement | null = null;

  ngAfterViewInit(): void {
    // The message's own sound: the fanfare rides with the message, not the
    // motion — it plays even when prefers-reduced-motion stills the show —
    // but only when the player has sound effects on (a settings toggle, on
    // by default). Read here, at mount: the component lives one show.
    if (this.settings.settings().soundEffects) {
      this.playFanfare();
    }
    // A request for stillness is a request for stillness: no visual show.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return; // no 2d context (jsdom, a locked-down browser): nothing to draw
    }
    // Size in device pixels for crispness on high-DPI screens, then scale the
    // context so every draw stays in CSS pixels. The show is short, so a
    // resize mid-flight is ignored — the next show sizes fresh.
    const dpr = window.devicePixelRatio || 1;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    canvas.width = Math.round(this.width * dpr);
    canvas.height = Math.round(this.height * dpr);
    ctx.scale(dpr, dpr);
    this.ctx = ctx;
    this.startTime = this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.rafId);
    // The show is over (or was taken down): the fanfare goes with it — a
    // dismissed celebration goes silent with the card, and a replay gets a
    // fresh element from the top.
    const fanfare = this.fanfare;
    this.fanfare = null;
    fanfare?.pause();
  }

  /** One animation frame: launch what is due, fly the shells and particles,
   *  draw, and stop when the sky empties (or the hard stop hits). */
  private tick = (now: number): void => {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    const dt = Math.min(now - this.lastTime, 50); // clamp tab-switch spikes
    this.lastTime = now;
    const step = dt / (1000 / 60);
    const elapsed = now - this.startTime;

    // Launch the shells whose offset has come due.
    while (
      this.nextLaunch < LAUNCH_OFFSETS_MS.length &&
      elapsed >= LAUNCH_OFFSETS_MS[this.nextLaunch]
    ) {
      this.launchRocket();
      this.nextLaunch++;
    }

    // Shells: wobble upward, leave a trail, burst on reaching their target.
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rocket = this.rockets[i];
      rocket.x += rocket.vx * step;
      rocket.y += rocket.vy * step;
      rocket.trail.push({ x: rocket.x, y: rocket.y });
      if (rocket.trail.length > TRAIL_LENGTH) {
        rocket.trail.shift();
      }
      if (rocket.y <= rocket.targetY) {
        this.burst(rocket);
        this.rockets.splice(i, 1);
      }
    }

    // Particles: drag, gravity, fade; cull the dead and the off-screen.
    const drag = Math.pow(DRAG, step);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life || p.y > this.height + 40) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= drag;
      p.vy = p.vy * drag + GRAVITY * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
    }

    this.draw();

    // The show is over when every shell has launched and the sky is empty —
    // or when the hard stop says enough.
    const over =
      elapsed > HARD_STOP_MS ||
      (this.nextLaunch >= LAUNCH_OFFSETS_MS.length &&
        this.rockets.length === 0 &&
        this.particles.length === 0);
    if (over) {
      this.particles = [];
      this.rockets = [];
      ctx.clearRect(0, 0, this.width, this.height);
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  };

  /** A shell from below the bottom edge, aimed at a random point in the upper
   *  half of the screen. */
  private launchRocket(): void {
    this.rockets.push({
      x: this.width * (0.12 + Math.random() * 0.76),
      y: this.height + 8,
      vx: (Math.random() - 0.5) * 0.5,
      vy: -(8 + Math.random() * 3.5),
      targetY: this.height * (0.1 + Math.random() * 0.38),
      hue: HUES[Math.floor(Math.random() * HUES.length)],
      trail: [],
    });
  }

  /** A shell becomes a canopy: most particles ride a ring shell (near-equal
   *  speeds — the round burst), the rest fill it in. */
  private burst(rocket: Rocket): void {
    const count = 90 + Math.floor(Math.random() * 60);
    const base = 2.4 + Math.random() * 3.6;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const ring = Math.random() < 0.65;
      const speed = base * (ring ? 0.85 + Math.random() * 0.15 : 0.25 + Math.random() * 0.45);
      this.particles.push({
        x: rocket.x,
        y: rocket.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        hue: rocket.hue + (Math.random() - 0.5) * 24,
        age: 0,
        life: 1100 + Math.random() * 800,
      });
    }
  }

  /** Draws the current state: the shells' trails and heads, then the canopies
   *  as short velocity-aligned streaks fading out — each streak drawn twice,
   *  a wide faint halo under the bright core, so the bursts glow against the
   *  light page. */
  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, this.width, this.height);

    for (const rocket of this.rockets) {
      // The trail: the recent path, faint.
      if (rocket.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(rocket.trail[0].x, rocket.trail[0].y);
        for (const point of rocket.trail) {
          ctx.lineTo(point.x, point.y);
        }
        ctx.strokeStyle = `hsla(${rocket.hue}, 100%, 60%, 0.45)`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // The head: a bright point.
      ctx.beginPath();
      ctx.arc(rocket.x, rocket.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${rocket.hue}, 100%, 82%, 0.95)`;
      ctx.fill();
    }

    ctx.lineCap = 'round';
    // The halo pass: a wide, soft glow along every streak.
    ctx.lineWidth = 6;
    for (const p of this.particles) {
      ctx.strokeStyle = `hsla(${p.hue}, 100%, 62%, ${(1 - (p.age / p.life) ** 2) * 0.22})`;
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * 3, p.y - p.vy * 3);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    // The core pass: the bright line itself. The fade is quadratic — the
    // streaks stay bright for most of their life, then go quickly.
    ctx.lineWidth = 2.5;
    for (const p of this.particles) {
      ctx.strokeStyle = `hsla(${p.hue}, 100%, 56%, ${1 - (p.age / p.life) ** 2})`;
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * 3, p.y - p.vy * 3);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }

  /** The celebration's voice: the fanfare recording, played once when the
   *  message appears. The last digit's tap is the document's user activation
   *  — enough for the browser to allow the sound. Anything that stops it (a
   *  blocked autoplay, a missing file, no media engine at all) leaves the
   *  celebration silent — the visuals carry it alone. */
  private playFanfare(): void {
    try {
      const fanfare = new Audio(new URL('sounds/fanfare.mp3', document.baseURI).href);
      fanfare.volume = 0.9;
      this.fanfare = fanfare;
      // jsdom's play() returns undefined (and logs "Not implemented") — only
      // a real promise gets a catch.
      const playing = fanfare.play();
      if (playing) {
        playing.catch(() => undefined);
      }
    } catch {
      this.fanfare = null;
    }
  }
}