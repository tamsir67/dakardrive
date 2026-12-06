import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Camera, Check, Eraser, MapPin } from 'lucide-react';
import { api, errorMessage, UserError } from '../lib/api';
import type { Booking } from '../types';
import { Alert, Dialog, Field } from './ui';

const ANGLES = ['Avant', 'Arrière', 'Côté gauche', 'Côté droit', 'Tableau de bord (km, carburant)', 'Intérieur'] as const;

/**
 * Réduit une photo avant l'envoi (1600 px maximum, JPEG qualité 0,8) : une photo de téléphone de 4 à 8 Mo
 * passe à environ 250 Ko. Correctif : les photos prises avec l'appareil dépassaient souvent la limite de 5 Mo
 * et l'envoi de six photos en 3G prenait plusieurs minutes.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 600_000 && file.type !== 'image/png') { bmp.close(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // format non décodable par le navigateur : envoyé tel quel, le serveur vérifie
  }
}

/** Téléverse une image (photo prise avec l'appareil du téléphone ou fichier), compressée au préalable. */
export async function uploadImage(file: File): Promise<string> {
  const data = await compressImage(file);
  if (data.size > 5 * 1024 * 1024) throw new UserError('Image trop lourde (5 Mo maximum)');
  const fd = new FormData();
  fd.append('file', data, data === file ? file.name : 'photo.jpg');
  const r = await api.post<{ url: string }>('/uploads', fd);
  return r.url;
}

/**
 * État des lieux contradictoire (départ ou retour) : 6 photos horodatées, kilométrage, carburant,
 * signature manuscrite et position GPS. C'est la preuve utilisée en cas de litige sur la caution.
 */
export function HandoverDialog({ booking, kind, onClose, onDone }: {
  booking: Booking; kind: 'check-in' | 'check-out'; onClose: () => void; onDone: (b: Booking, summary?: CheckoutSummary) => void;
}) {
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [mileage, setMileage] = useState('');
  const [fuel, setFuel] = useState(100);
  const [notes, setNotes] = useState('');
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [geoState, setGeoState] = useState<'idle' | 'ok' | 'denied'>(() => ('geolocation' in navigator ? 'idle' : 'denied'));
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  // Position demandée à l'ouverture (facultative) : la valeur est lue au moment de l'envoi, pas figée.
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (p) => { setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoState('ok'); },
      () => setGeoState('denied'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }, []);

  const onPhoto = async (angle: string, file: File | undefined) => {
    if (!file) return;
    setUploading(angle); setError(null);
    try {
      const url = await uploadImage(file);
      setPhotos((p) => ({ ...p, [angle]: url }));
    } catch (e) { setError(errorMessage(e)); } finally { setUploading(null); }
  };

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const { x, y } = point(e);
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#0f172a';
    ctx.beginPath(); ctx.moveTo(x, y);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = point(e);
    ctx.lineTo(x, y); ctx.stroke();
    setSigned(true);
  };
  const clear = () => {
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setSigned(false);
  };

  const count = Object.keys(photos).length;
  const km = Number(mileage);
  const ready = count >= 4 && Number.isInteger(km) && mileage !== '' && km >= 0 && signed;

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const body = {
        mileageKm: km, fuelLevelPct: fuel, photoUrls: Object.values(photos),
        signatureData: canvas.current!.toDataURL('image/png'),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(geo ? { geoLat: geo.lat, geoLng: geo.lng } : {}),
      };
      if (kind === 'check-in') onDone(await api.post<Booking>(`/bookings/${booking.id}/check-in`, body));
      else {
        const r = await api.post<{ booking: Booking; summary: CheckoutSummary }>(`/bookings/${booking.id}/check-out`, body);
        onDone(r.booking, r.summary);
      }
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} size="lg" title={kind === 'check-in' ? 'État des lieux de départ' : 'État des lieux de retour'}
      description={`${booking.vehicleTitle}${booking.plateNumber ? ` · ${booking.plateNumber}` : ''} · réservation ${booking.reference}. À remplir ensemble, locataire et loueur.`}>
      <div className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}
        <fieldset>
          <legend className="label">Photos du véhicule ({count}/6, au moins 4)</legend>
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {ANGLES.map((a) => (
              <li key={a}>
                <label className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 border-dashed text-center text-xs ${photos[a] ? 'border-brand-600' : 'border-slate-300 hover:border-slate-400'}`}>
                  {photos[a]
                    ? <img src={photos[a]} alt={a} className="h-full w-full object-cover" />
                    : <><Camera className="h-5 w-5 text-slate-500" aria-hidden="true" /><span className="px-1 text-slate-700">{uploading === a ? 'Envoi…' : a}</span></>}
                  <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label={`Photo : ${a}`}
                    disabled={uploading !== null} onChange={(e) => void onPhoto(a, e.target.files?.[0])} />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Kilométrage au compteur (km)" required>
            {(p) => <input {...p} type="number" inputMode="numeric" min={0} className="input tabular" value={mileage} onChange={(e) => setMileage(e.target.value)} />}
          </Field>
          <Field label={`Niveau de carburant : ${fuel} %`}>
            {(p) => <input {...p} type="range" min={0} max={100} step={5} className="mt-3 w-full accent-brand-700" value={fuel} onChange={(e) => setFuel(Number(e.target.value))} />}
          </Field>
        </div>
        <Field label="Remarques (rayures, accessoires manquants…)">
          {(p) => <textarea {...p} rows={2} maxLength={1000} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>

        <div>
          <div className="flex items-center justify-between">
            <p id="sig-label" className="text-sm font-medium text-slate-800">Signature du locataire <span className="text-red-700" aria-hidden="true">*</span></p>
            <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 underline" onClick={clear}><Eraser className="h-4 w-4" aria-hidden="true" />Effacer</button>
          </div>
          <canvas ref={canvas} width={600} height={160} aria-labelledby="sig-label"
            className="mt-1 h-32 w-full touch-none rounded-lg border border-slate-300 bg-white"
            onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
          <p className="mt-1 text-xs text-slate-500">Signez avec le doigt ou la souris.</p>
        </div>

        <p className="flex items-center gap-2 text-xs text-slate-600">
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {geoState === 'ok' ? 'Position enregistrée avec l\'état des lieux.' : geoState === 'denied' ? 'Position non disponible (facultative).' : 'Localisation en cours…'}
        </p>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button type="button" className="btn-primary" disabled={!ready || busy} onClick={() => void submit()}>
            <Check className="h-4 w-4" aria-hidden="true" />{busy ? 'Enregistrement…' : kind === 'check-in' ? 'Valider la remise des clés' : 'Valider le retour'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export interface CheckoutSummary { drivenKm: number | null; allowedKm: number; extraKm: number; fuelDifferencePct: number }
