// Every colour of the city, by day and by night. `mix` blends between the two.
import { Color } from "three";

const both = (day: string, night: string) => ({ day: new Color(day), night: new Color(night) });

export const THEME = {
  skyTop: both("#6fb1cf", "#071323"),
  skyLow: both("#d9eaea", "#1b3350"),
  water: both("#5fa8bd", "#0a2136"),
  shallow: both("#a5d3d4", "#143a52"),
  grass: both("#a9c48f", "#2c5551"),
  street: both("#7d888c", "#33465c"),
  marking: both("#eef2ee", "#7f95ad"),
  pavement: both("#e7e8df", "#54708f"),
  plaster: both("#f7f6ef", "#7d95b4"),
  glass: both("#3f5d6b", "#1b2f45"),
  tree: both("#5f9560", "#2d6158"),
  sun: both("#fff3dc", "#a9c4f2"),
  ambientUp: both("#dcecf2", "#6f8fbd"),
  ambientDown: both("#b9b59d", "#2a3a52"),
};

/** The one accent in the scene: a lit window, the chosen building, the route of a tour. */
export const LAMP = new Color("#ffb224");

export const ROAD_COLORS = { import: both("#14515f", "#8fe3ea"), link: both("#7a3fa0", "#cf9bff"), media: both("#b8456f", "#ff9dbd"), tour: both("#e08a00", "#ffb224") };

export function mix(pair: { day: Color; night: Color }, night: number, out = new Color()): Color {
  return out.copy(pair.day).lerp(pair.night, night);
}
