// The 3D map's axes. Each axis is one quality with two opposite ends (e.g. Simple ↔ Complex), read
// from AxiA's fixed tags: every tag of that kind has a place on the line, from -1 (the left end) to
// +1 (the right end). An image sits at the average place of its tags of that kind; an image with
// none of them sits in the middle (0). The team can reorder, add or remove tags here freely — a tag
// that isn't listed simply doesn't move the image on that axis.
//
// Two axes aren't read from tags: "Tags in common" (how many of the view's tags the image has) and
// "Newest" (when it was added).

export const AXES = [
  {
    key: "complexity", label: "Simple ↔ Complex", ends: ["Simple", "Complex"],
    at: {
      Minimal: -1, Whitespace: -0.9, Centered: -0.6, Symmetrical: -0.5, Symbol: -0.4, Geometric: -0.3, Grid: -0.2,
      Modular: 0, Offset: 0.1, Asymmetrical: 0.2, Abstract: 0.3, Organic: 0.3, Figurative: 0.4,
      Repetition: 0.5, Pattern: 0.6, Collage: 0.7, Layered: 0.7, Dense: 0.9, Maximal: 1,
    },
  },
  {
    key: "shape", label: "Geometric ↔ Organic", ends: ["Geometric", "Organic"],
    at: {
      Geometric: -1, Grid: -0.9, Modular: -0.8, Swiss: -0.7, Symmetrical: -0.6, Lowpoly: -0.6, Repetition: -0.4, Pattern: -0.3,
      Abstract: 0, Asymmetrical: 0.2, Figurative: 0.5, Character: 0.6, Liquid: 0.8, Squishy: 0.9, Organic: 1,
    },
  },
  {
    key: "surface", label: "Matte ↔ Glossy", ends: ["Matte", "Glossy"],
    at: {
      Matte: -1, Paper: -0.85, Fabric: -0.75, Clay: -0.7, Grain: -0.6, Noise: -0.5,
      Plastic: 0.1, Translucent: 0.4, Liquid: 0.5, Glass: 0.6, Glossy: 0.8, Metallic: 0.85, Chrome: 1, Iridescent: 1,
    },
  },
  {
    key: "light", label: "Dark ↔ Light", ends: ["Dark", "Light"],
    at: {
      Shadowy: -1, Dark: -0.9, Black: -0.7, Backlit: -0.4, Rimlit: -0.4, Neon: -0.3, Harsh: -0.1,
      Volumetric: 0, Studio: 0.2, Diffused: 0.5, Pastel: 0.6, White: 0.7, Airy: 1,
    },
  },
  {
    key: "colour", label: "Muted ↔ Vivid", ends: ["Muted", "Vivid"],
    at: { Grayscale: -1, Monochrome: -0.9, Muted: -0.6, Duotone: -0.3, Pastel: 0, Gradient: 0.4, Neon: 0.9, Vivid: 1 },
  },
  {
    key: "temperature", label: "Warm ↔ Cool", ends: ["Warm", "Cool"],
    at: {
      Warm: -1, Orange: -0.9, Red: -0.8, Yellow: -0.7, Gold: -0.6, Brown: -0.6, Beige: -0.5, Cream: -0.5, Pink: -0.4,
      Purple: 0.3, Green: 0.3, Silver: 0.6, Teal: 0.7, Blue: 0.8, Navy: 0.8, Cool: 1,
    },
  },
  {
    key: "mood", label: "Calm ↔ Energetic", ends: ["Calm", "Energetic"],
    at: {
      Calm: -1, Clinical: -0.7, Natural: -0.5, Luxurious: -0.3, Nostalgic: -0.2, Retro: 0.1, Industrial: 0.2,
      Futuristic: 0.4, Surreal: 0.5, Playful: 0.8, Kinetic: 0.9, Energetic: 1,
    },
  },
  {
    key: "made", label: "Handmade ↔ Digital", ends: ["Handmade", "Digital"],
    at: {
      Paper: -1, Collage: -0.9, Stopmotion: -0.9, Fabric: -0.8, Clay: -0.6, Grain: -0.5, Footage: -0.3, Book: -0.3,
      Photorealistic: 0.2, Render: 0.6, Simulation: 0.8, Procedural: 0.9, Generative: 1,
    },
  },
  { key: "match", label: "Tags in common", ends: ["Fewer tags in common", "More tags in common"], from: "match" },
  { key: "newest", label: "Newest", ends: ["Older", "Newer"], from: "time" },
];

export const AXES_DEFAULT = { x: "complexity", y: "light", z: "colour" };
export const axisOf = (key) => AXES.find((a) => a.key === key) ?? AXES[0];

// An image's place on one axis, -1 … +1 (tag axes), or null when none of its tags is on the line.
export function placeOn(axis, tags) {
  let sum = 0, n = 0;
  for (const t of tags ?? []) { const v = axis.at?.[t]; if (v != null) { sum += v; n++; } }
  return n ? sum / n : null;
}
