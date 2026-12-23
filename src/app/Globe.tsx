"use client";

import { useEffect, useRef } from "react";

// Ҳақиқий 3D: сферадаги нуқталар айлантирилиб, перспектива билан чизилади
export default function Globe({ fast }: { fast: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fastRef = useRef(fast);

  useEffect(() => {
    fastRef.current = fast;
  }, [fast]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const count = 900;
    const points = Array.from({ length: count }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const a = i * Math.PI * (3 - Math.sqrt(5));
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    const stars = Array.from({ length: 160 }, () => [Math.random(), Math.random(), Math.random()]);
    const mouse = { x: 0, y: 0 };
    let angle = 0;
    let tilt = 0.3;
    let frame = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2);
      width = innerWidth;
      height = innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (still) draw(0);
    };

    function draw(time: number) {
      ctx.clearRect(0, 0, width, height);
      for (const [x, y, s] of stars) {
        ctx.fillStyle = `rgba(255,255,255,${0.2 + 0.5 * Math.abs(Math.sin(time / 900 + s * 9))})`;
        ctx.fillRect(x * width, y * height, s * 2, s * 2);
      }

      angle += fastRef.current ? 0.025 : 0.004;
      tilt += (0.3 + mouse.y * 0.8 - tilt) * 0.05;
      const spin = angle + mouse.x * 1.5;
      const radius = Math.min(width, height) * 0.38;

      for (const [px, py, pz] of points) {
        const wave = 1 + 0.08 * Math.sin(time / 500 + py * 8);
        const x = (px * Math.cos(spin) - pz * Math.sin(spin)) * wave;
        const z0 = (px * Math.sin(spin) + pz * Math.cos(spin)) * wave;
        const y = py * wave * Math.cos(tilt) - z0 * Math.sin(tilt);
        const z = py * wave * Math.sin(tilt) + z0 * Math.cos(tilt);
        const scale = 2.6 / (2.6 - z);
        const depth = (z + 1) / 2;
        ctx.fillStyle = `hsla(${180 + (py + 1) * 70}, 100%, 65%, ${0.12 + depth * 0.75})`;
        ctx.beginPath();
        ctx.arc(width / 2 + x * radius * scale, height / 2 + y * radius * scale, 0.5 + depth * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const loop = (time: number) => {
      draw(time);
      frame = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      mouse.x = e.clientX / width - 0.5;
      mouse.y = e.clientY / height - 0.5;
    };

    resize();
    addEventListener("resize", resize);
    if (!still) {
      addEventListener("pointermove", move);
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", move);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
