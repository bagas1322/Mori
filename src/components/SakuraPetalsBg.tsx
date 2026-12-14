"use client";

import React, { useEffect, useRef } from "react";
import { useSettingsStore } from "@/store/useSettingsStore";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  swayPhase: number;
  alpha: number;
}

export function SakuraPetalsBg() {
  const bgPattern = useSettingsStore((s) => s.bgPattern);
  const theme = useSettingsStore((s) => s.theme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isCanvasActive =
    bgPattern === "sakura-drift" || bgPattern === "geometric-dust";

  useEffect(() => {
    if (!isCanvasActive) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    const petalColor =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--petal-color")
        .trim() || "rgba(217, 119, 87, 0.3)";

    const count = bgPattern === "sakura-drift" ? 24 : 28;
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: bgPattern === "sakura-drift" ? 0.35 + Math.random() * 0.45 : (Math.random() - 0.5) * 0.25,
      vy: bgPattern === "sakura-drift" ? 0.55 + Math.random() * 0.65 : -0.18 - Math.random() * 0.25,
      size: bgPattern === "sakura-drift" ? 5 + Math.random() * 5 : 3 + Math.random() * 4,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.025,
      swayPhase: Math.random() * Math.PI * 2,
      alpha: 0.45 + Math.random() * 0.45,
    }));

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        if (!reducedMotion) {
          p.swayPhase += 0.015;
          p.x += p.vx + Math.sin(p.swayPhase) * 0.35;
          p.y += p.vy;
          p.angle += p.spin;

          if (bgPattern === "sakura-drift") {
            if (p.y > height + 20) {
              p.y = -20;
              p.x = Math.random() * width;
            }
            if (p.x > width + 20) p.x = -20;
          } else {
            if (p.y < -20) {
              p.y = height + 20;
              p.x = Math.random() * width;
            }
            if (p.x < -20) p.x = width + 20;
            if (p.x > width + 20) p.x = -20;
          }
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = petalColor;

        if (bgPattern === "sakura-drift") {
          // Soft tapered petal shape
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.bezierCurveTo(
            p.size * 0.9,
            -p.size * 0.4,
            p.size * 0.7,
            p.size * 0.8,
            0,
            p.size
          );
          ctx.bezierCurveTo(
            -p.size * 0.7,
            p.size * 0.8,
            -p.size * 0.9,
            -p.size * 0.4,
            0,
            -p.size
          );
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }

        ctx.restore();
      }

      if (!reducedMotion) {
        animId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animId) cancelAnimationFrame(animId);
    };
  }, [isCanvasActive, bgPattern, theme]);

  if (!isCanvasActive) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
}
