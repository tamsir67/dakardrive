import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, errorMessage, session } from '../lib/api';
import { useApp } from '../lib/app-context';
import { ROLE_LABEL } from '../lib/format';
import { normalizePhone } from '../lib/phone';
import type { SenegalCity, User } from '../types';
import { Alert, Dialog, Field } from './ui';

type Step = 'phone' | 'code' | 'email' | 'profile';
const CITIES: SenegalCity[] = ['Dakar', 'AIBD', 'Saly', 'Petite Côte', 'Thiès', 'Saint-Louis'];

/** Connexion par SMS (OTP, usage standard au Sénégal) ou par e-mail, puis complétion du profil. */
export function AuthDialog() {
  const { authOpen } = useApp();
  // Monté à chaque ouverture : le formulaire repart toujours d'un état propre.
  return authOpen ? <AuthFlow /> : null;
}

function AuthFlow() {
  const { closeAuth, user, setUser, config, navigate } = useApp();
  const [step, setStep] = useState<Step>(() => (user && !user.profileComplete ? 'profile' : 'phone'));
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const afterLogin = async (accessToken: string) => {
    session.set(accessToken);
    const me = await api.get<User>('/me');
    setUser(me);
    if (me.profileComplete) closeAuth();
    else setStep('profile');
  };

  const requestCode = async (e?: FormEvent) => {
    e?.preventDefault();
    const normalized = normalizePhone(phone);
    if (!normalized) { setError('Numéro invalide. Exemple : 77 123 45 67 (ou +33 6… depuis l\'étranger).'); return; }
    setBusy(true); setError(null);
    try {
      const r = await api.post<{ devCode?: string }>('/auth/otp/request', { phone: normalized });
      setDevCode(r.devCode ?? null);
      setPhone(normalized);
      setStep('code');
      setCooldown(60);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  const verifyCode = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api.post<{ accessToken: string }>('/auth/otp/verify', { phone, code: code.trim() });
      await afterLogin(r.accessToken);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  const emailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api.post<{ accessToken: string }>('/auth/login', { email: email.trim(), password });
      await afterLogin(r.accessToken);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  const title = step === 'profile' ? 'Complétez votre profil' : 'Connexion à DakarDrive';

  return (
    <Dialog open onClose={closeAuth} title={title}
      description={step === 'profile' ? 'Ces informations permettent de vérifier votre identité avant votre première location.' : 'Pas de mot de passe à retenir : nous vous envoyons un code par SMS.'}>
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}

        {step === 'phone' && (
          <form onSubmit={requestCode} className="space-y-4" noValidate>
            <Field label="Numéro de téléphone" hint="Numéro sénégalais (77, 78, 76, 70, 75) ou international pour la diaspora." required>
              {(p) => <input {...p} type="tel" inputMode="tel" autoComplete="tel" className="input" placeholder="77 123 45 67" value={phone} onChange={(e) => setPhone(e.target.value)} />}
            </Field>
            <button type="submit" disabled={busy || !phone.trim()} className="btn-primary w-full">{busy ? 'Envoi…' : 'Recevoir mon code par SMS'}</button>
            <button type="button" onClick={() => { setStep('email'); setError(null); }} className="w-full text-center text-sm font-medium text-brand-700 underline underline-offset-2">
              Se connecter avec une adresse e-mail
            </button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={verifyCode} className="space-y-4" noValidate>
            <p className="text-sm text-slate-700">Code envoyé au <strong className="tabular">{phone}</strong>. Il expire dans 5 minutes.</p>
            {devCode && config?.features.otpDevMode && (
              <Alert tone="info" title="Mode démonstration">Aucun SMS n'est envoyé. Votre code : <strong className="tabular">{devCode}</strong></Alert>
            )}
            <Field label="Code à 6 chiffres" required>
              {(p) => <input {...p} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} className="input tracking-[0.4em] tabular text-center text-lg" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
            </Field>
            <button type="submit" disabled={busy || code.length !== 6} className="btn-primary w-full">{busy ? 'Vérification…' : 'Valider'}</button>
            <div className="flex items-center justify-between text-sm">
              <button type="button" onClick={() => { setStep('phone'); setCode(''); }} className="font-medium text-slate-700 underline underline-offset-2">Changer de numéro</button>
              <button type="button" disabled={cooldown > 0 || busy} onClick={() => void requestCode()} className="font-medium text-brand-700 underline underline-offset-2 disabled:text-slate-400 disabled:no-underline">
                {cooldown > 0 ? `Renvoyer (${cooldown} s)` : 'Renvoyer le code'}
              </button>
            </div>
          </form>
        )}

        {step === 'email' && (
          <form onSubmit={emailLogin} className="space-y-4" noValidate>
            <Field label="Adresse e-mail" required>
              {(p) => <input {...p} type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Field label="Mot de passe" required hint="Défini depuis « Mon espace › Profil » après une première connexion par SMS.">
              {(p) => <input {...p} type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <button type="submit" disabled={busy || !email || !password} className="btn-primary w-full">{busy ? 'Connexion…' : 'Se connecter'}</button>
            <button type="button" onClick={() => { setStep('phone'); setError(null); }} className="w-full text-center text-sm font-medium text-brand-700 underline underline-offset-2">
              Se connecter par SMS
            </button>
          </form>
        )}

        {step === 'profile' && user && (
          <ProfileForm user={user} onSaved={(u) => { setUser(u); closeAuth(); }} onPrivacy={() => { closeAuth(); navigate('legal', 'confidentialite'); }} />
        )}
      </div>
    </Dialog>
  );
}

export function ProfileForm({ user, onSaved, onPrivacy, compact }: { user: User; onSaved: (u: User) => void; onPrivacy?: () => void; compact?: boolean }) {
  const needsConsent = !user.profileComplete;
  const selfService = ['renter', 'owner', 'agency', 'driver'].includes(user.role);
  const [form, setForm] = useState({
    fullName: user.fullName ?? '',
    email: user.email ?? '',
    role: user.role,
    city: (CITIES as string[]).includes(user.city) ? user.city : 'Dakar',
    segment: user.segment ?? 'Résident',
    idDocumentNo: user.idDocumentNo ?? '',
    driverLicenseNo: user.driverLicenseNo ?? '',
  });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (needsConsent && !consent) { setError('Veuillez accepter la politique de confidentialité pour continuer.'); return; }
    setBusy(true); setError(null); setSaved(false);
    try {
      const body: Record<string, unknown> = {
        fullName: form.fullName.trim(),
        email: form.email.trim() ? form.email.trim() : null,
        city: form.city,
        segment: form.segment,
      };
      if (selfService) body.role = form.role;
      if (form.idDocumentNo.trim()) body.idDocumentNo = form.idDocumentNo.trim();
      if (form.driverLicenseNo.trim()) body.driverLicenseNo = form.driverLicenseNo.trim();
      if (needsConsent) body.acceptPrivacyPolicy = true;
      const u = await api.patch<User>('/me', body);
      setSaved(true);
      onSaved(u);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {saved && compact && <Alert tone="success">Profil enregistré.</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Prénom et nom" required>
          {(p) => <input {...p} className="input" autoComplete="name" value={form.fullName} onChange={(e) => set('fullName')(e.target.value)} />}
        </Field>
        <Field label="E-mail" hint="Facultatif, pour recevoir vos contrats et reçus.">
          {(p) => <input {...p} type="email" autoComplete="email" className="input" value={form.email} onChange={(e) => set('email')(e.target.value)} />}
        </Field>
        {selfService && (
          <Field label="Je souhaite">
            {(p) => (
              <select {...p} className="input" value={form.role} onChange={(e) => set('role')(e.target.value)}>
                <option value="renter">Louer des véhicules</option>
                <option value="owner">Mettre mon véhicule en location</option>
                <option value="agency">Gérer une agence de location</option>
                <option value="driver">Proposer mes services de chauffeur</option>
              </select>
            )}
          </Field>
        )}
        {!selfService && <p className="text-sm text-slate-600 sm:col-span-2">Profil : <strong>{ROLE_LABEL[user.role]}</strong> (attribué par DakarDrive)</p>}
        <Field label="Ville">
          {(p) => <select {...p} className="input" value={form.city} onChange={(e) => set('city')(e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>}
        </Field>
        <Field label="Vous êtes">
          {(p) => (
            <select {...p} className="input" value={form.segment} onChange={(e) => set('segment')(e.target.value)}>
              <option>Résident</option><option>Diaspora</option><option>Touriste</option><option>Entreprise</option>
            </select>
          )}
        </Field>
        <Field label="N° CNI ou passeport" hint="Vérifié par notre équipe avant la première location.">
          {(p) => <input {...p} className="input" autoComplete="off" value={form.idDocumentNo} onChange={(e) => set('idDocumentNo')(e.target.value)} />}
        </Field>
        <Field label="N° de permis de conduire" hint="Obligatoire pour louer sans chauffeur.">
          {(p) => <input {...p} className="input" autoComplete="off" value={form.driverLicenseNo} onChange={(e) => set('driverLicenseNo')(e.target.value)} />}
        </Field>
      </div>
      {needsConsent && (
        <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <input id="consent" type="checkbox" className="mt-1 h-5 w-5 accent-brand-700" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <label htmlFor="consent" className="text-sm text-slate-700">
            J'accepte que DakarDrive traite mes données personnelles pour gérer mes locations, conformément à la loi n° 2008-12 sur la protection des données à caractère personnel et à la{' '}
            {onPrivacy ? <button type="button" onClick={onPrivacy} className="font-medium text-brand-700 underline">politique de confidentialité</button> : 'politique de confidentialité'}.
          </label>
        </div>
      )}
      <p className="flex items-center gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4 text-brand-700" aria-hidden="true" /> Vos pièces ne sont visibles que par l'équipe de vérification DakarDrive.</p>
      <button type="submit" disabled={busy || form.fullName.trim().length < 2} className="btn-primary w-full sm:w-auto">{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  );
}
