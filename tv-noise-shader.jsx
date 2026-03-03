"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// Fast PRNG (xorshift128)
let s0 = 123456789, s1 = 362436069, s2 = 521288629, s3 = 88675123;
function xr() {
  const t = s0 ^ (s0 << 13);
  s0 = s1; s1 = s2; s2 = s3;
  s3 = (s3 ^ (s3 >>> 19)) ^ (t ^ (t >>> 8));
  return (s3 >>> 0) / 4294967296;
}

const NT = 512;
const noiseTab = new Float32Array(NT * NT);
for (let i = 0; i < noiseTab.length; i++) noiseTab[i] = Math.random();
function tn(x, y) { return noiseTab[((y & (NT - 1)) * NT + (x & (NT - 1)))]; }

function smoothN(y, t, freq, speed) {
  const v = y * freq + t * speed;
  const i = Math.floor(v);
  const f = v - i;
  const sf = f * f * (3 - 2 * f);
  const a = Math.sin(i * 127.1 + t * 31.7) * 0.5 + 0.5;
  const b = Math.sin((i + 1) * 127.1 + t * 31.7) * 0.5 + 0.5;
  return a + (b - a) * sf;
}

function bandBright(y, t, intensity) {
  if (intensity < 0.01) return 0;
  return (
    ((smoothN(y, t, 0.004, 0.8) - 0.5) * 0.55 +
      (smoothN(y, t, 0.015, 1.5) - 0.5) * 0.3 +
      (smoothN(y, t, 0.06, 4.0) - 0.5) * 0.15 +
      (smoothN(y, t * 3, 0.2, 8.0) - 0.5) * 0.05) * intensity
  );
}

function rollingBar(y, t, intensity, H) {
  if (intensity < 0.01) return 0;
  const pos = ((t * (35 + intensity * 30)) % (H + 100)) - 50;
  const width = 25 + intensity * 35;
  const dist = Math.abs(y - pos);
  if (dist < width) { const f = 1 - dist / width; return f * f * 0.2 * intensity; }
  return 0;
}

const DEFAULTS = {
  grain: 0.8, particles: 0.5, particleSize: 0.3, bands: 0.45, color: 0.08,
  flicker: 0.35, hTear: 0.3, roll: 0.25, ghost: 0.2,
  speed: 0.5, audioOn: true, volume: 0.3,
};

function PanelHeader({ label, open, toggle }) {
  return (
    <div onClick={toggle} style={{
      padding: "9px 12px", cursor: "pointer",
      display: "flex", justifyContent: "space-between", alignItems: "center",
      background: "rgba(255,255,255,0.03)",
      borderBottom: "1px solid rgba(255,255,255,0.06)",
      fontWeight: 700, fontSize: 11, letterSpacing: 1.5, color: "#ccc",
    }}>
      <span>{label}</span>
      <span style={{ fontSize: 8, opacity: 0.4, transition: "transform 0.2s", transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}>▼</span>
    </div>
  );
}

function Folder({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <div onClick={() => setOpen(!open)} style={{
        padding: "5px 12px", cursor: "pointer",
        display: "flex", justifyContent: "space-between", alignItems: "center",
        background: "rgba(255,255,255,0.015)",
        borderBottom: "1px solid rgba(255,255,255,0.03)",
        fontSize: 9, letterSpacing: 2, color: "#666", textTransform: "uppercase",
      }}>
        <span>{title}</span>
        <span style={{ fontSize: 7, opacity: 0.4, transition: "transform 0.2s", transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}>▼</span>
      </div>
      <div style={{
        maxHeight: open ? 300 : 0, overflow: "hidden",
        transition: "max-height 0.25s ease",
      }}>
        <div style={{ padding: "2px 0" }}>{children}</div>
      </div>
    </div>
  );
}

function Slider({ label, value, onChange, min = 0, max = 1, step = 0.01 }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "68px 1fr 32px",
      alignItems: "center", padding: "3px 12px", gap: 6, height: 24,
    }}>
      <span style={{ color: "#555", fontSize: 10, whiteSpace: "nowrap" }}>{label}</span>
      <div style={{ position: "relative", height: 18, display: "flex", alignItems: "center" }}>
        <div style={{ position: "absolute", left: 0, right: 0, height: 2, background: "#1a1a1a", borderRadius: 1 }} />
        <div style={{ position: "absolute", left: 0, width: `${pct}%`, height: 2, background: "rgba(255,255,255,0.15)", borderRadius: 1 }} />
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "ew-resize", margin: 0 }}
        />
        <div style={{
          position: "absolute", left: `calc(${pct}% - 5px)`,
          width: 10, height: 10, borderRadius: "50%",
          background: "radial-gradient(circle at 35% 35%, #999, #555)",
          boxShadow: "0 1px 3px rgba(0,0,0,0.5)",
          pointerEvents: "none",
        }} />
      </div>
      <span style={{ color: "#444", fontSize: 9, textAlign: "right", fontFamily: "monospace" }}>
        {value.toFixed(2)}
      </span>
    </div>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "68px 1fr",
      alignItems: "center", padding: "4px 12px", gap: 6, height: 24,
    }}>
      <span style={{ color: "#555", fontSize: 10 }}>{label}</span>
      <div onClick={() => onChange(!value)} style={{
        width: 30, height: 14, borderRadius: 7, cursor: "pointer",
        background: value ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.05)",
        position: "relative", transition: "background 0.15s",
        border: `1px solid ${value ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)"}`,
      }}>
        <div style={{
          position: "absolute", top: 1.5, left: value ? 15 : 1.5,
          width: 9, height: 9, borderRadius: "50%",
          background: value ? "#bbb" : "#444",
          transition: "all 0.15s ease",
        }} />
      </div>
    </div>
  );
}

export default function TVNoiseShader() {
  const canvasRef = useRef(null);
  const paramsRef = useRef({ ...DEFAULTS });
  const audioRef = useRef({ ctx: null, gain: null, started: false });
  const animRef = useRef(0);
  const [, bump] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);

  const p = paramsRef.current;

  const set = useCallback((key, val) => {
    paramsRef.current[key] = val;
    bump(n => n + 1);
    const a = audioRef.current;
    if (a.gain) a.gain.gain.value = paramsRef.current.audioOn ? paramsRef.current.volume * 0.08 : 0;
  }, []);

  const reset = useCallback(() => {
    Object.assign(paramsRef.current, DEFAULTS);
    bump(n => n + 1);
    const a = audioRef.current;
    if (a.gain) a.gain.gain.value = DEFAULTS.audioOn ? DEFAULTS.volume * 0.08 : 0;
  }, []);

  const initAudio = useCallback(() => {
    const a = audioRef.current;
    if (a.started) return;
    try {
      a.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = a.ctx.createBuffer(1, 2 * a.ctx.sampleRate, a.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      const src = a.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const bp = a.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 4000; bp.Q.value = 0.5;
      const hp = a.ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 800;
      a.gain = a.ctx.createGain();
      a.gain.gain.value = paramsRef.current.audioOn ? paramsRef.current.volume * 0.08 : 0;
      src.connect(bp); bp.connect(hp); hp.connect(a.gain); a.gain.connect(a.ctx.destination);
      src.start(); a.started = true;
      bump(n => n + 1);
    } catch (e) { console.warn(e); }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const imageData = ctx.createImageData(W, H);
    const px = imageData.data;
    const prev = new Float32Array(W * H);
    const prev2 = new Float32Array(W * H);
    let glitches = [], nextG = 0, time = 0, fc = 0, lt = 0;

    function tick(ts) {
      const dt = Math.min((ts - lt) / 1000, 0.05); lt = ts;
      const speedMult = 0.1 + paramsRef.current.speed * 3.8;
      time += dt * speedMult;
      fc++;
      s0 = (ts * 9301 + 49297) | 0; s1 = (ts * 2137 + 15485) | 0;
      s2 = (fc * 7919 + 31337) | 0; s3 = (ts * 3571 + 99991) | 0;
      const p = paramsRef.current;

      nextG -= dt;
      if (nextG <= 0 && p.hTear > 0.01) {
        nextG = 0.1 + xr() * (2 / Math.max(0.1, p.hTear));
        for (let i = 0; i < 1 + Math.floor(xr() * 3 * p.hTear); i++)
          glitches.push({ y: (xr() * H) | 0, h: 1 + (xr() * (6 + p.hTear * 30)) | 0, o: (xr() - 0.5) * (20 + p.hTear * 80), l: 0.02 + xr() * 0.08 });
      }
      glitches = glitches.filter(g => { g.l -= dt; return g.l > 0; });

      const pMap = new Uint8Array(W * H);
      const pc = (p.particles * p.particles * 18000) | 0;
      const pSize = 1 + Math.round(p.particleSize * 6);
      for (let i = 0; i < pc; i++) {
        const ppx = (xr() * W) | 0, ppy = (xr() * H) | 0;
        if (ppx < W && ppy < H) {
          const br = xr() < 0.65 ? 180 + (xr() * 75) | 0 : (xr() * 50) | 0;
          for (let dy = 0; dy < pSize; dy++) {
            for (let dx = 0; dx < pSize; dx++) {
              const fx = ppx + dx, fy = ppy + dy;
              if (fx < W && fy < H) {
                const falloff = 1 - (Math.abs(dx - pSize * 0.5) + Math.abs(dy - pSize * 0.5)) / pSize;
                const val = (br * Math.max(0.2, falloff)) | 0;
                const mi = fy * W + fx;
                if (val > pMap[mi]) pMap[mi] = val;
              }
            }
          }
        }
      }

      const fBase = 1 - xr() * p.flicker * 0.12;
      const fDeep = xr() < 0.04 * p.flicker ? 0.7 + xr() * 0.2 : 1;
      const fM = fBase * fDeep;

      const rOff = new Float32Array(H);
      for (const g of glitches) for (let y = g.y; y < Math.min(H, g.y + g.h); y++) rOff[y] += g.o;

      for (let y = 0; y < H; y++) {
        const band = bandBright(y, time, p.bands);
        const bar = rollingBar(y, time, p.roll, H);
        const dr = (Math.sin(y * 0.008 + time * 2.3) * 5 + Math.sin(y * 0.04 + time * 5.7) * 1.5 + Math.sin(y * 0.15 + time * 11) * 0.5) * p.hTear;
        const sl = y & 1 ? 0.86 : 1;
        const td = dr + rOff[y];

        for (let x = 0; x < W; x++) {
          const sx = ((x + Math.round(td)) % W + W) % W;
          const idx = (y * W + x) * 4, fi = y * W + x;
          const fine = xr();
          const med = tn((sx >> 1) + fc * 37, (y >> 1) + fc * 53);
          const coarse = tn((sx >> 2) + fc * 71, (y >> 2) + fc * 97);
          const vc = tn((sx >> 3) + fc * 13, (y >> 3) + fc * 29);

          let lum = 0.32 + (fine * (0.25 + p.grain * 0.5) + med * 0.3 + coarse * (0.2 - p.grain * 0.05) + vc * 0.08) * 0.4;
          lum += band + bar;
          lum *= sl * fM;

          const pv = pMap[fi];
          if (pv > 0) lum = lum * 0.25 + (pv / 255) * 0.75;
          lum = lum < 0 ? 0 : lum > 1 ? 1 : lum;

          const gh = lum * (1 - p.ghost * 0.5) + prev[fi] * p.ghost * 0.35 + prev2[fi] * p.ghost * 0.15;
          const g8 = (gh * 255) | 0;

          let r, g, b;
          if (p.color > 0.01) {
            r = Math.max(0, Math.min(255, g8 + 3 + ((xr() - 0.5) * p.color * 55) | 0));
            g = Math.max(0, Math.min(255, g8 + ((xr() - 0.5) * p.color * 55) | 0));
            b = Math.max(0, Math.min(255, g8 - 4 + ((xr() - 0.5) * p.color * 55) | 0));
          } else { r = Math.min(255, g8 + 3); g = g8; b = Math.max(0, g8 - 4); }

          px[idx] = r; px[idx + 1] = g; px[idx + 2] = b; px[idx + 3] = 255;
          prev2[fi] = prev[fi]; prev[fi] = gh;
        }
      }

      if (xr() < 0.06 * p.hTear) {
        const ly = (xr() * H) | 0, lb = 160 + (xr() * 90) | 0, li = ly * W * 4;
        for (let x = 0; x < W; x++) { const i = li + x * 4; px[i] = Math.min(255, px[i] + lb); px[i + 1] = Math.min(255, px[i + 1] + lb); px[i + 2] = Math.min(255, px[i + 2] + lb); }
      }

      ctx.putImageData(imageData, 0, 0);

      if (p.hTear > 0.05) {
        for (let t = 0; t < (xr() * 4 * p.hTear) | 0; t++) {
          const ty = (xr() * H) | 0, th = 1 + (xr() * (3 + p.hTear * 8)) | 0, ts = ((xr() - 0.5) * p.hTear * 50) | 0;
          if (th > 0 && ty + th <= H) { const s = ctx.getImageData(0, ty, W, th); ctx.putImageData(s, ts, ty); }
        }
      }

      if (xr() < 0.002 * p.flicker) {
        ctx.fillStyle = `rgba(255,255,255,${(0.03 + xr() * 0.06).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }

      animRef.current = requestAnimationFrame(tick);
    }
    animRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animRef.current);
  }, []);

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", background: "#000", overflow: "hidden", cursor: "crosshair" }}
      onClick={initAudio}>
      <canvas ref={canvasRef} width={740} height={480}
        style={{ width: "100vw", height: "100vh", objectFit: "cover", display: "block" }} />

      <div style={{
        position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1,
        background: "repeating-linear-gradient(0deg,transparent 0px,transparent 1px,rgba(0,0,0,0.1) 1px,rgba(0,0,0,0.1) 3px),radial-gradient(ellipse at 50% 50%,transparent 50%,rgba(0,0,0,0.5) 100%)",
      }} />

      <div style={{
        position: "absolute", top: "-10%", left: "-10%", width: "60%", height: "50%",
        background: "radial-gradient(ellipse,rgba(255,255,255,0.025) 0%,transparent 65%)",
        pointerEvents: "none", zIndex: 2, transform: "rotate(-5deg)",
      }} />

      <div style={{
        position: "absolute", top: 12, right: 12, zIndex: 10, width: 236,
        background: "rgba(18,18,18,0.88)",
        backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
        borderRadius: 8, border: "1px solid rgba(255,255,255,0.07)",
        fontFamily: "'Courier New', monospace", fontSize: 11,
        color: "#999", userSelect: "none", overflow: "hidden",
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      }}>
        <PanelHeader label="TV Static" open={panelOpen} toggle={() => setPanelOpen(!panelOpen)} />
        {panelOpen && (
          <>
            <Folder title="Noise">
              <Slider label="Grain" value={p.grain} onChange={v => set("grain", v)} />
              <Slider label="Particles" value={p.particles} onChange={v => set("particles", v)} />
              <Slider label="Size" value={p.particleSize} onChange={v => set("particleSize", v)} />
              <Slider label="Bands" value={p.bands} onChange={v => set("bands", v)} />
              <Slider label="Color" value={p.color} onChange={v => set("color", v)} />
            </Folder>
            <Folder title="Distortion">
              <Slider label="Speed" value={p.speed} onChange={v => set("speed", v)} />
              <Slider label="Flicker" value={p.flicker} onChange={v => set("flicker", v)} />
              <Slider label="H-Tear" value={p.hTear} onChange={v => set("hTear", v)} />
              <Slider label="Roll Bar" value={p.roll} onChange={v => set("roll", v)} />
              <Slider label="Ghosting" value={p.ghost} onChange={v => set("ghost", v)} />
            </Folder>
            <Folder title="Audio">
              <Toggle label="Enabled" value={p.audioOn} onChange={v => set("audioOn", v)} />
              <Slider label="Volume" value={p.volume} onChange={v => set("volume", v)} />
            </Folder>
            <div style={{ padding: "6px 12px 8px" }}>
              <button onClick={e => { e.stopPropagation(); reset(); }} style={{
                width: "100%", padding: "5px 0",
                border: "1px solid rgba(255,255,255,0.08)", borderRadius: 4,
                background: "rgba(255,255,255,0.04)", color: "#666",
                fontSize: 9, letterSpacing: 2, textTransform: "uppercase",
                cursor: "pointer", fontFamily: "inherit",
              }}
                onMouseEnter={e => e.target.style.background = "rgba(255,255,255,0.08)"}
                onMouseLeave={e => e.target.style.background = "rgba(255,255,255,0.04)"}
              >Reset Defaults</button>
            </div>
          </>
        )}
      </div>

      {!audioRef.current.started && (
        <div style={{
          position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
          color: "rgba(255,255,255,0.12)", fontSize: 10, fontFamily: "monospace",
          letterSpacing: 3, textTransform: "uppercase", pointerEvents: "none", zIndex: 3,
        }}>click anywhere to enable audio</div>
      )}
    </div>
  );
}
