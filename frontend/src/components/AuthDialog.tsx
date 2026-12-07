import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, errorMessage, session, UserError } from '../lib/api';
import { useApp } from '../lib/app-context';
import { ROLE_LABEL } from '../lib/format';
import { normalizePhone } from '../lib/phone';
import type { SenegalCity, User } from '../types';
import { Alert, Dialog, Field } from './ui';

type Step =
  | 'login' | 'sms-phone' | 'sms-code'
  | 'register' | 'register-code'
  | 'reset-phone' | 'reset-code'
  | 'profile';
type Purpose = 'login' | 'register' | 'reset';
type SelfRole = 'renter' | 'owner' | 'agency' | 'driver';
const CITIES: SenegalCity[] = ['Dakar', 'AIBD', 'Saly', 'Petite Côte', 'Thiès', 'Saint-Louis'];
const PHONE_ERROR = 'Numéro invalide. Exemple : 77 123 45 67 (ou +33 6… depuis l\'étranger).';

/** Même règle que le backend : 10 caractères minimum, au moins une lettre et un chiffre. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Le mot de passe doit contenir au moins 10 caractères.';
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  return null;
}

/**
 * Connexion par identifiant (téléphone ou e-mail) + mot de passe pour tous les profils, ou par code SMS ;
 * inscription libre (numéro confirmé par SMS) ; mot de passe oublié ; puis complétion du profil si nécessaire.
 */
export function AuthDialog() {
  const { authOpen } = useApp();
  // Monté à chaque ouverture : le formulaire repart toujours d'un état propre.
  return authOpen ? <AuthFlow /> : null;
}

function AuthFlow() {
  const { closeAuth, user, setUser, config, navigate } = useApp();
  const [step, setStep] = useState<Step>(() => (user && !user.profileComplete ? 'profile' : 'login'));
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [reg, setReg] = useState({ fullName: '', email: '', role: 'renter' as SelfRole, city: 'Dakar' as SenegalCity });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const go = (s: Step) => { setStep(s); setError(null); setCode(''); };

  const afterLogin = async (accessToken: string) => {
    session.set(accessToken);
    const me = await api.get<User>('/me');
    setUser(me);
    if (me.profileComplete) closeAuth();
    else setStep('profile');
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  /** Envoie un code SMS pour l'usage donné et passe à l'étape de saisie du code. */
  const sendCode = (purpose: Purpose, next: Step) => run(async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) throw new UserError(PHONE_ERROR);
    const r = await api.post<{ devCode?: string }>('/auth/otp/request', { phone: normalized, purpose });
    setDevCode(r.devCode ?? null);
    setPhone(normalized);
    setCode('');
    setStep(next);
    setCooldown(60);
  });

  const passwordLogin = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await api.post<{ accessToken: string }>('/auth/login', { identifier: identifier.trim(), password });
    await afterLogin(r.accessToken);
  }); };

  const smsLogin = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await api.post<{ accessToken: string }>('/auth/otp/verify', { phone, code: code.trim() });
    await afterLogin(r.accessToken);
  }); };

  const startRegister = (e: FormEvent) => {
    e.preventDefault();
    if (reg.fullName.trim().length < 2) { setError('Indiquez votre prénom et votre nom.'); return; }
    const pwError = passwordProblem(password);
    if (pwError) { setError(pwError); return; }
    if (password !== password2) { setError('Les deux mots de passe ne correspondent pas.'); return; }
    if (!consent) { setError('Veuillez accepter la politique de confidentialité pour créer votre compte.'); return; }
    void sendCode('register', 'register-code');
  };

  const finishRegister = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await api.post<{ accessToken: string }>('/auth/register', {
      fullName: reg.fullName.trim(), phone, code: code.trim(), password, role: reg.role, city: reg.city,
      ...(reg.email.trim() ? { email: reg.email.trim() } : {}), acceptPrivacyPolicy: true,
    });
    await afterLogin(r.accessToken);
  }); };

  const finishReset = (e: FormEvent) => {
    e.preventDefault();
    const pwError = passwordProblem(password);
    if (pwError) { setError(pwError); return; }
    if (password !== password2) { setError('Les deux mots de passe ne correspondent pas.'); return; }
    void run(async () => {
      const r = await api.post<{ accessToken: string }>('/auth/password/reset', { phone, code: code.trim(), password });
      await afterLogin(r.accessToken);
    });
  };

  const isRegister = step === 'register' || step === 'register-code';
  const title = step === 'profile' ? 'Complétez votre profil'
    : isRegister ? 'Créer mon compte DakarDrive'
      : step.startsWith('reset') ? 'Mot de passe oublié' : 'Connexion à DakarDrive';
  const description = step === 'profile' ? 'Ces informations permettent de vérifier votre identité avant votre première location.'
    : isRegister ? 'Locataire, propriétaire, agence ou chauffeur : créez votre profil en une minute.'
      : 'Locataire, propriétaire, agence, mécanicien ou administrateur : connectez-vous avec votre identifiant.';

  const link = 'font-medium text-brand-700 underline underline-offset-2';

  const codeForm = (onSubmit: (e: FormEvent) => void, purpose: Purpose, back: Step, label: string, extra?: ReactNode) => (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-slate-700">Code envoyé par SMS au <strong className="tabular">{phone}</strong>. Il expire dans 5 minutes.</p>
      {devCode && config?.features.otpDevMode && (
        <Alert tone="info" title="Mode démonstration">Aucun SMS n'est envoyé. Votre code : <strong className="tabular">{devCode}</strong></Alert>
      )}
      <Field label="Code à 6 chiffres" required>
        {(p) => <input {...p} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} className="input tracking-[0.4em] tabular text-center text-lg" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
      </Field>
      {extra}
      <button type="submit" disabled={busy || code.length !== 6} className="btn-primary w-full">{busy ? 'Vérification…' : label}</button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={() => go(back)} className="font-medium text-slate-700 underline underline-offset-2">Retour</button>
        <button type="button" disabled={cooldown > 0 || busy} onClick={() => void sendCode(purpose, step)} className={`${link} disabled:text-slate-400 disabled:no-underline`}>
          {cooldown > 0 ? `Renvoyer (${cooldown} s)` : 'Renvoyer le code'}
        </button>
      </div>
    </form>
  );

  const passwordFields = (label: string) => (
    <>
      <Field label={label} required hint="10 caractères minimum, avec au moins une lettre et un chiffre.">
        {(p) => <input {...p} type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      <Field label="Confirmez le mot de passe" required>
        {(p) => <input {...p} type="password" autoComplete="new-password" className="input" value={password2} onChange={(e) => setPassword2(e.target.value)} />}
      </Field>
    </>
  );

  const phoneField = (
    <Field label="Numéro de téléphone" hint="Numéro sénégalais (77, 78, 76, 70, 75) ou international pour la diaspora." required>
      {(p) => <input {...p} type="tel" inputMode="tel" autoComplete="tel" className="input" placeholder="77 123 45 67" value={phone} onChange={(e) => setPhone(e.target.value)} />}
    </Field>
  );

  return (
    <Dialog open onClose={closeAuth} title={title} description={description}>
      <div className="space-y-4">
        {(step === 'login' || step === 'register') && (
          <div role="tablist" aria-label="Connexion ou inscription" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {([['login', 'Se connecter'], ['register', 'Créer un compte']] as const).map(([s, label]) => (
              <button key={s} type="button" role="tab" aria-selected={step === s} onClick={() => go(s)}
                className={`min-h-10 rounded-md text-sm font-semibold ${step === s ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600'}`}>
                {label}
              </button>
            ))}
          </div>
        )}

        {error && <Alert tone="error">{error}</Alert>}

        {step === 'login' && (
          <form onSubmit={passwordLogin} className="space-y-4" noValidate>
            <Field label="Téléphone ou e-mail" required>
              {(p) => <input {...p} type="text" autoComplete="username" className="input" placeholder="77 123 45 67" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />}
            </Field>
            <Field label="Mot de passe" required>
              {(p) => <input {...p} type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <button type="submit" disabled={busy || !identifier.trim() || !password} className="btn-primary w-full">{busy ? 'Connexion…' : 'Se connecter'}</button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button type="button" onClick={() => { setPassword(''); setPassword2(''); go('reset-phone'); }} className={link}>Mot de passe oublié ?</button>
              <button type="button" onClick={() => go('sms-phone')} className={link}>Recevoir un code par SMS</button>
            </div>
          </form>
        )}

        {step === 'sms-phone' && (
          <form onSubmit={(e) => { e.preventDefault(); void sendCode('login', 'sms-code'); }} className="space-y-4" noValidate>
            {phoneField}
            <button type="submit" disabled={busy || !phone.trim()} className="btn-primary w-full">{busy ? 'Envoi…' : 'Recevoir mon code par SMS'}</button>
            <button type="button" onClick={() => go('login')} className={`w-full text-center text-sm ${link}`}>Se connecter avec un mot de passe</button>
          </form>
        )}

        {step === 'sms-code' && codeForm(smsLogin, 'login', 'sms-phone', 'Valider')}

        {step === 'register' && (
          <form onSubmit={startRegister} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Prénom et nom" required>
                {(p) => <input {...p} className="input" autoComplete="name" value={reg.fullName} onChange={(e) => setReg({ ...reg, fullName: e.target.value })} />}
              </Field>
              {phoneField}
              <Field label="E-mail" hint="Facultatif : vous pourrez aussi vous connecter avec.">
                {(p) => <input {...p} type="email" autoComplete="email" className="input" value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} />}
              </Field>
              <Field label="Mon profil" required>
                {(p) => (
                  <select {...p} className="input" value={reg.role} onChange={(e) => setReg({ ...reg, role: e.target.value as SelfRole })}>
                    <option value="renter">Locataire : je loue des véhicules</option>
                    <option value="owner">Propriétaire : je mets mon véhicule en location</option>
                    <option value="agency">Agence de location</option>
                    <option value="driver">Chauffeur</option>
                  </select>
                )}
              </Field>
              <Field label="Ville">
                {(p) => <select {...p} className="input" value={reg.city} onChange={(e) => setReg({ ...reg, city: e.target.value as SenegalCity })}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>}
              </Field>
            </div>
            {passwordFields('Mot de passe')}
            <p className="text-xs text-slate-500">Les profils mécanicien agréé et administrateur sont créés par l'équipe DakarDrive.</p>
            <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <input id="reg-consent" type="checkbox" className="mt-1 h-5 w-5 accent-brand-700" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <label htmlFor="reg-consent" className="text-sm text-slate-700">
                J'accepte que DakarDrive traite mes données personnelles pour gérer mes locations, conformément à la loi n° 2008-12 et à la{' '}
                <button type="button" onClick={() => { closeAuth(); navigate('legal', 'confidentialite'); }} className="font-medium text-brand-700 underline">politique de confidentialité</button>.
              </label>
            </div>
            <button type="submit" disabled={busy || !phone.trim()} className="btn-primary w-full">{busy ? 'Envoi…' : 'Recevoir mon code de confirmation'}</button>
          </form>
        )}

        {step === 'register-code' && codeForm(finishRegister, 'register', 'register', 'Créer mon compte')}

        {step === 'reset-phone' && (
          <form onSubmit={(e) => { e.preventDefault(); void sendCode('reset', 'reset-code'); }} className="space-y-4" noValidate>
            <p className="text-sm text-slate-700">Indiquez le numéro de votre compte : nous vous envoyons un code pour choisir un nouveau mot de passe.</p>
            {phoneField}
            <button type="submit" disabled={busy || !phone.trim()} className="btn-primary w-full">{busy ? 'Envoi…' : 'Recevoir mon code'}</button>
            <button type="button" onClick={() => go('login')} className={`w-full text-center text-sm ${link}`}>Retour à la connexion</button>
          </form>
        )}

        {step === 'reset-code' && codeForm(finishReset, 'reset', 'reset-phone', 'Changer mon mot de passe', passwordFields('Nouveau mot de passe'))}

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
