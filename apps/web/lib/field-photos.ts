export const MAX_PHOTOS = 3;
const MAX_SIDE = 1600;

/** Redraws the photo smaller on the device: its position, date and phone model are lost before it is saved. */
export async function reducePhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file).catch(() => { throw new Error('Cette image ne peut pas être lue sur cet appareil.'); });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.75);
}

export function photoForm(photo: string, cle: string, numero: number): FormData {
  const form = new FormData();
  form.set('cle', cle);
  form.set('numero', String(numero));
  form.set('file', new Blob([Uint8Array.from(atob(photo.split(',')[1]), (letter) => letter.charCodeAt(0))], { type: 'image/jpeg' }), 'photo.jpg');
  return form;
}
