// Official product icons, downloaded once from each property's public App Store or Google Play
// listing (or the owner's own site) into /public/icons, with where each came from. Properties with
// no verified official listing get a monogram instead. The logos are their owners' trademarks and
// are shown only to identify each property.
import manifest from "./icon-manifest.json";

export interface IconSource {
  file: string;
  source: string;
  url: string;
  retrieved: string;
}

const ICONS: Readonly<Record<string, IconSource>> = manifest;

export const iconFor = (id: string): IconSource | undefined => ICONS[id];
export const iconCount = Object.keys(ICONS).length;
