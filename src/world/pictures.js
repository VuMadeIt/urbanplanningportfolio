// The station's pictures. They start downloading with the page, before the 3D code has arrived, and are
// unpacked away from the main thread, so handing one to the graphics card does not hold the page up.
export const MATERIALS = ['terrazzo', 'terrazzo-rough', 'steel', 'steel-rough', 'concrete', 'trackbed', 'trackbed-normal'];
const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent); // its bitmaps ignore the options below
const got = new Map();

function plain(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok({ image: i, flipped: false }); i.onerror = no; i.src = src; });
}
async function fetched(src) {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`${src}: ${r.status}`);
  const image = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return { image, flipped: true };
}
export function picture(src) {
  if (!got.has(src)) got.set(src, safari || !window.createImageBitmap ? plain(src) : fetched(src).catch(() => plain(src)));
  return got.get(src);
}
export const material = (name) => picture(`/world/${name}.webp`);
export function startPictures() { MATERIALS.forEach((n) => material(n).catch(() => {})); }

/** Let the page draw and answer clicks between two pieces of work */
export const breathe = () => new Promise((r) => (window.scheduler?.yield ? window.scheduler.yield().then(r) : setTimeout(r, 0)));
