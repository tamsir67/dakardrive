import { useState } from 'react';
import { APIProvider, AdvancedMarker, Map as GoogleMap, Pin } from '@vis.gl/react-google-maps';
import { AlertTriangle, Lock, LockOpen, RefreshCw } from 'lucide-react';
import { Alert, Badge, Dialog, EmptyState, Field, Spinner, useAsync } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/app-context';
import { formatDateTime } from '../lib/format';
import type { Border, GpsAlert, Vehicle, Zone } from '../types';

const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
// Correctif : `||` et non `??` : Docker transmet une chaîne vide quand la variable n'est pas définie (marqueurs invisibles).
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) || 'DEMO_MAP_ID';

const ALERT_LABEL: Record<GpsAlert['alertType'], string> = {
  BORDER_PROXIMITY: 'Approche d\'une frontière', ZONE_EXIT: 'Sortie de zone autorisée', GPS_DISCONNECT: 'Boîtier GPS déconnecté',
  OVERSPEED: 'Excès de vitesse', IMMOBILIZED: 'Véhicule immobilisé',
};

export default function GpsPage() {
  const { user, config } = useApp();
  const vehicles = useAsync(() => api.get<{ items: Vehicle[] }>('/gps/vehicles'), []);
  const alerts = useAsync(() => api.get<{ items: GpsAlert[] }>('/gps/alerts'), []);
  const geo = useAsync(() => api.get<{ zones: Zone[]; borders: Border[] }>('/geo/zones'), []);
  const [immobilize, setImmobilize] = useState<Vehicle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isAdmin = user?.role === 'admin';
  const demo = Boolean(config?.features.demoTools) && isAdmin;

  const reloadAll = () => { vehicles.reload(); alerts.reload(); };
  const resolve = async (a: GpsAlert) => {
    setError(null);
    try { await api.post(`/gps/alerts/${a.id}/resolve`); alerts.reload(); } catch (e) { setError(errorMessage(e)); }
  };
  const simulate = async (v: Vehicle, scenario: 'border' | 'zone_exit' | 'overspeed' | 'home') => {
    setError(null);
    try { await api.post('/admin/gps/simulate', { vehicleId: v.id, scenario }); reloadAll(); } catch (e) { setError(errorMessage(e)); }
  };

  const located = (vehicles.data?.items ?? []).filter((v) => v.lat != null && v.lng != null);
  const openAlerts = (alerts.data?.items ?? []).filter((a) => !a.resolved);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Suivi GPS de la flotte</h1>
          <p className="mt-1 text-sm text-slate-600">Positions en temps réel, zones autorisées et points frontaliers (Rosso, Karang, Kidira, Kalifourou). Visible uniquement par le propriétaire et DakarDrive.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={reloadAll}><RefreshCw className="h-4 w-4" aria-hidden="true" />Actualiser</button>
      </div>
      {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section aria-label="Carte" className="card overflow-hidden lg:col-span-2">
          {MAPS_KEY ? (
            <APIProvider apiKey={MAPS_KEY} language="fr" region="SN">
              <GoogleMap mapId={MAP_ID} defaultCenter={{ lat: 14.6, lng: -16.4 }} defaultZoom={7} gestureHandling="cooperative" className="h-[460px] w-full">
                {located.map((v) => (
                  <AdvancedMarker key={v.id} position={{ lat: v.lat!, lng: v.lng! }} title={`${v.brand} ${v.model}`} onClick={() => setSelectedId(v.id)}>
                    <Pin background={v.immobilized ? '#b91c1c' : '#047857'} borderColor="#022c22" glyphColor="#fff" />
                  </AdvancedMarker>
                ))}
                {(geo.data?.borders ?? []).map((b) => (
                  <AdvancedMarker key={b.id} position={{ lat: b.lat, lng: b.lng }} title={`Frontière : ${b.name}`}>
                    <Pin background="#f59e0b" borderColor="#78350f" glyphColor="#78350f" scale={0.8} />
                  </AdvancedMarker>
                ))}
              </GoogleMap>
            </APIProvider>
          ) : (
            <SchematicMap vehicles={located} zones={geo.data?.zones ?? []} borders={geo.data?.borders ?? []} selectedId={selectedId} onSelect={setSelectedId} />
          )}
        </section>

        <section aria-labelledby="alerts-title" className="space-y-3">
          <h2 id="alerts-title" className="flex items-center gap-2 text-lg font-bold">
            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />Alertes ouvertes <Badge tone={openAlerts.length ? 'danger' : 'success'}>{openAlerts.length}</Badge>
          </h2>
          {alerts.loading && !alerts.data && <Spinner />}
          {alerts.error && <Alert tone="error">{alerts.error}</Alert>}
          {alerts.data && openAlerts.length === 0 && <p className="text-sm text-slate-600">Aucune alerte en cours.</p>}
          <ul className="space-y-2">
            {openAlerts.map((a) => (
              <li key={a.id} className={`rounded-lg border p-3 text-sm ${a.severity === 'critical' ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
                <p className="font-semibold text-ink">{ALERT_LABEL[a.alertType]}{a.zoneName ? ` · ${a.zoneName}` : ''}</p>
                <p className="text-slate-700">{a.vehicleTitle} · {formatDateTime(a.createdAt)}</p>
                <button type="button" className="mt-2 text-sm font-medium text-slate-800 underline underline-offset-2" onClick={() => void resolve(a)}>Marquer comme traitée</button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="fleet-title" className="mt-8">
        <h2 id="fleet-title" className="text-lg font-bold">Véhicules équipés</h2>
        {vehicles.loading && !vehicles.data && <Spinner />}
        {vehicles.error && <Alert tone="error">{vehicles.error}</Alert>}
        {vehicles.data && vehicles.data.items.length === 0 && <EmptyState title="Aucun véhicule suivi">Les véhicules équipés d'un boîtier GPS apparaîtront ici.</EmptyState>}
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Liste des véhicules suivis par GPS</caption>
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
              <tr><th scope="col" className="px-4 py-3">Véhicule</th><th scope="col" className="px-4 py-3">Position</th><th scope="col" className="px-4 py-3">Vitesse</th><th scope="col" className="px-4 py-3">Dernier signal</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vehicles.data?.items.map((v) => (
                <tr key={v.id} className={selectedId === v.id ? 'bg-brand-50' : undefined}>
                  <th scope="row" className="px-4 py-3 font-medium">{v.brand} {v.model}<span className="block text-xs font-normal text-slate-500">{v.plateNumber}</span></th>
                  <td className="px-4 py-3 tabular">{v.lat != null ? `${v.lat.toFixed(4)}, ${v.lng?.toFixed(4)}` : '—'}</td>
                  <td className="px-4 py-3 tabular">{v.speedKmh ?? 0} km/h</td>
                  <td className="px-4 py-3">{formatDateTime(v.lastSeenAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      {demo && (
                        <select aria-label={`Simuler un événement pour ${v.brand} ${v.model}`} className="input max-w-44" defaultValue=""
                          onChange={(e) => { const s = e.target.value as 'border'; e.target.value = ''; if (s) void simulate(v, s); }}>
                          <option value="">Simuler (démo)…</option><option value="border">Approche frontière</option>
                          <option value="zone_exit">Sortie de zone</option><option value="overspeed">Excès de vitesse</option><option value="home">Retour à Dakar</option>
                        </select>
                      )}
                      <button type="button" className={v.immobilized ? 'btn-secondary' : 'btn-danger'} onClick={() => setImmobilize(v)}>
                        {v.immobilized ? <><LockOpen className="h-4 w-4" aria-hidden="true" />Débloquer</> : <><Lock className="h-4 w-4" aria-hidden="true" />Immobiliser</>}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {immobilize && <ImmobilizeDialog v={immobilize} onClose={() => setImmobilize(null)} onDone={() => { setImmobilize(null); reloadAll(); }} />}
    </div>
  );
}

function ImmobilizeDialog({ v, onClose, onDone }: { v: Vehicle; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const target = !v.immobilized;
  const submit = async () => {
    setBusy(true); setError(null);
    try { await api.post(`/vehicles/${v.id}/immobilization`, { immobilized: target, ...(reason.trim() ? { reason: reason.trim() } : {}) }); onDone(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={target ? 'Immobiliser le véhicule' : 'Débloquer le véhicule'} description={`${v.brand} ${v.model} · ${v.plateNumber}`}>
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {target && <Alert tone="warning">Pour la sécurité des occupants, la coupure moteur est refusée tant que le véhicule roule à plus de 5 km/h. Prévenez le locataire et, si nécessaire, la gendarmerie.</Alert>}
        <Field label="Motif" hint="Conservé dans le journal d'audit.">
          {(p) => <textarea {...p} rows={3} maxLength={300} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button type="button" className={target ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={() => void submit()}>{target ? 'Confirmer l\'immobilisation' : 'Débloquer'}</button>
        </div>
      </div>
    </Dialog>
  );
}

/** Carte schématique du Sénégal (sans clé Google Maps) : projection équirectangulaire simple. */
function SchematicMap({ vehicles, zones, borders, selectedId, onSelect }: {
  vehicles: Vehicle[]; zones: Zone[]; borders: Border[]; selectedId: string | null; onSelect: (id: string) => void;
}) {
  const box = { minLng: -17.6, maxLng: -11.3, minLat: 12.2, maxLat: 16.8 };
  const W = 640; const H = 470;
  const x = (lng: number) => ((lng - box.minLng) / (box.maxLng - box.minLng)) * W;
  const y = (lat: number) => ((box.maxLat - lat) / (box.maxLat - box.minLat)) * H;
  const kmToPx = (km: number) => (km / 111) * (W / (box.maxLng - box.minLng));
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[460px] w-full bg-sky-50" role="img" aria-label={`Carte schématique : ${vehicles.length} véhicule(s) localisé(s), ${zones.length} zones autorisées, ${borders.length} points frontaliers`}>
        <rect x={x(-17.2)} y={y(16.6)} width={x(-11.4) - x(-17.2)} height={y(12.3) - y(16.6)} rx="40" fill="#f1f5f9" stroke="#cbd5e1" />
        {zones.map((z) => (
          <g key={z.id}>
            <circle cx={x(z.lng)} cy={y(z.lat)} r={kmToPx(z.radiusKm)} fill={z.color} fillOpacity="0.15" stroke={z.color} strokeDasharray="4 3"><title>{z.name}</title></circle>
          </g>
        ))}
        {borders.map((b) => (
          <g key={b.id}>
            <rect x={x(b.lng) - 5} y={y(b.lat) - 5} width="10" height="10" fill="#f59e0b" stroke="#78350f" transform={`rotate(45 ${x(b.lng)} ${y(b.lat)})`} />
            <text x={x(b.lng) + 9} y={y(b.lat) + 4} fontSize="11" fill="#78350f">{b.name}</text>
          </g>
        ))}
        {vehicles.map((v) => (
          <g key={v.id} onClick={() => onSelect(v.id)} className="cursor-pointer">
            <circle cx={x(v.lng!)} cy={y(v.lat!)} r={selectedId === v.id ? 9 : 6} fill={v.immobilized ? '#b91c1c' : '#047857'} stroke="#fff" strokeWidth="2" />
            <title>{`${v.brand} ${v.model} (${v.plateNumber ?? ''})`}</title>
          </g>
        ))}
      </svg>
      <figcaption className="border-t border-slate-200 px-4 py-2 text-xs text-slate-600">
        <p>Carte simplifiée (renseignez VITE_GOOGLE_MAPS_API_KEY pour Google Maps). ● véhicule · ◆ poste frontière · cercles : zones autorisées.</p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {zones.map((z) => <li key={z.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: z.color }} aria-hidden="true" />{z.name} ({z.radiusKm} km)</li>)}
        </ul>
      </figcaption>
    </figure>
  );
}
