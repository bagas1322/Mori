import { NextResponse } from "next/server";

export interface PresetItem {
  id: string;
  title: string;
  type: "5MB" | "XML";
  category: string;
  author: string;
  url: string;
  notes: string;
}

const CURATED_PRESETS: PresetItem[] = [
  {
    id: "am-01",
    title: "Warm Film Shake & Soft Grain",
    type: "5MB",
    category: "Velocity",
    author: "@mori.edits",
    url: "https://alight.link/example-warm-film-5mb",
    notes: "Smooth 60fps curve with subtle exposure dip.",
  },
  {
    id: "am-02",
    title: "Editorial Typography Slide",
    type: "XML",
    category: "Typography",
    author: "@kuro.motion",
    url: "https://drive.google.com/file/d/example-editorial-xml/view",
    notes: "Clean kinetic text reveal compatible with AM 4.x+.",
  },
  {
    id: "am-03",
    title: "Tight Beat Zoom & Whip Pan",
    type: "5MB",
    category: "Transitions",
    author: "@riki.am",
    url: "https://alight.link/example-whip-pan-5mb",
    notes: "Designed for 9:16 TikTok & Reels velocity edits.",
  },
  {
    id: "am-04",
    title: "Paper Cutout Frame Pack",
    type: "XML",
    category: "Overlay",
    author: "@sana.cuts",
    url: "https://www.mediafire.com/file/example-paper-cutout.xml/file",
    notes: "Includes 4 modular frame layers with shadow offset.",
  },
  {
    id: "am-05",
    title: "Minimal Mono Color Grade",
    type: "5MB",
    category: "Coloring",
    author: "@mori.edits",
    url: "https://alight.link/example-mono-grade-5mb",
    notes: "High-contrast desaturated LUT curve.",
  },
  {
    id: "am-06",
    title: "3D Null Camera Orbit",
    type: "XML",
    category: "Camera",
    author: "@daisuke.fx",
    url: "https://drive.google.com/file/d/example-camera-orbit-xml/view",
    notes: "Parented null rig for smooth multi-layer depth.",
  },
];

export async function GET() {
  return NextResponse.json({ presets: CURATED_PRESETS });
}
