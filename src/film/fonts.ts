/** Every typeface ships with the repo: a film renders the same with no internet. */
import archivo from "@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2";
import archivoExt from "@fontsource-variable/archivo/files/archivo-latin-ext-standard-normal.woff2";
import bricolage from "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2";
import dela from "@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2";
import delaExt from "@fontsource/dela-gothic-one/files/dela-gothic-one-latin-ext-400-normal.woff2";
import pinyon from "@fontsource/pinyon-script/files/pinyon-script-latin-400-normal.woff2";
import playfair from "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2";
import playfairExt from "@fontsource-variable/playfair-display/files/playfair-display-latin-ext-wght-normal.woff2";

const EXT = "U+0100-02BA,U+1E00-1E9F,U+20A0-20C0";
const faces: [string, string, FontFaceDescriptors][] = [
  ["SB Archivo", archivo, { weight: "100 900", stretch: "62% 125%" }],
  ["SB Archivo", archivoExt, { weight: "100 900", stretch: "62% 125%", unicodeRange: EXT }],
  ["SB Bricolage", bricolage, { weight: "200 800", stretch: "75% 100%" }],
  ["SB Dela", dela, { weight: "400" }],
  ["SB Dela", delaExt, { weight: "400", unicodeRange: EXT }],
  ["SB Playfair", playfair, { weight: "400 900" }],
  ["SB Playfair", playfairExt, { weight: "400 900", unicodeRange: EXT }],
  ["SB Pinyon", pinyon, { weight: "400" }],
];

let loading: Promise<void> | undefined;
export const loadFonts = (): Promise<void> => {
  loading ??= Promise.all(
    faces.map(async ([family, url, d]) => {
      const f = new FontFace(family, `url(${url}) format("woff2")`, d);
      document.fonts.add(await f.load());
    }),
  ).then(() => undefined);
  return loading;
};
